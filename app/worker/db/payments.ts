import { deleteStorageObject, putStorageObject } from "../services/storage.ts";
import type { OwnerBakeryRecord } from "../../shared/bakery.ts";
import { MAX_IMAGE_BYTES } from "../../shared/catalog.ts";
import type { PaymentEntryStatus, PaymentProofMethod, PaymentRecord } from "../../shared/payments.ts";
import type { WorkerBindings } from "../auth/index.ts";
import { inspectImageSignature, MediaValidationError } from "../services/media.ts";
import { BakeryConflictError, BakeryForbiddenError } from "./bakeries.ts";
import { CatalogNotFoundError, CatalogValidationError } from "./catalog.ts";
import { insertMediaRow } from "./media.ts";

interface PaymentRow {
  id: string;
  bakery_id: string;
  order_id: string;
  method: string;
  amount: number;
  proof_id: string | null;
  status: PaymentEntryStatus;
  reviewed_at: string | null;
  created_at: string;
  order_reference?: string;
}

function mapPayment(row: PaymentRow): PaymentRecord {
  return {
    id: row.id,
    bakeryId: row.bakery_id,
    orderId: row.order_id,
    ...(row.order_reference ? { orderReference: row.order_reference } : {}),
    method: row.method,
    amount: Number(row.amount),
    proofId: row.proof_id,
    status: row.status,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
  };
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Return total verified payments and all payment rows for one scoped order. */
export async function getOrderPaymentsSummary(
  db: D1Database,
  bakeryId: string,
  orderId: string
): Promise<{ verifiedPaid: number; payments: PaymentRecord[] }> {
  const res = await db
    .prepare(
      `SELECT id, bakery_id, order_id, method, amount, proof_id, status, reviewed_at, created_at
       FROM payments
       WHERE bakery_id = ? AND order_id = ?
       ORDER BY created_at DESC`
    )
    .bind(bakeryId, orderId)
    .all<PaymentRow>();

  const payments = (res.results ?? []).map(mapPayment);
  const verifiedPaid = payments
    .filter((p) => p.status === "verified")
    .reduce((sum, p) => sum + p.amount, 0);

  return { verifiedPaid, payments };
}

/** Guest uploads a manual transfer proof image + amount using order bearer token. */
export async function submitGuestPaymentProof(
  env: WorkerBindings,
  rawToken: string,
  idempotencyKey: string,
  input: { method: PaymentProofMethod; amount: number; file: File }
): Promise<PaymentRecord | null> {
  const token = rawToken.trim();
  if (!/^[0-9a-f]{64}$/i.test(token)) {
    return null;
  }

  const tokenHash = await sha256Hex(token);
  const order = await env.DB.prepare(
    `SELECT id, bakery_id, total, status
     FROM orders
     WHERE token_hash = ?
     LIMIT 1`
  )
    .bind(tokenHash)
    .first<{ id: string; bakery_id: string; total: number; status: string }>();

  if (!order) return null;

  if (order.status === "rejected" || order.status === "cancelled") {
    throw new BakeryConflictError(
      "INVALID_STATE",
      `Cannot upload payment proof for a ${order.status} order.`
    );
  }

  const retryHash = await sha256Hex(`${order.id}:proof:${idempotencyKey}`);
  const existingRetry = await env.DB.prepare(
    `SELECT id, bakery_id, order_id, method, amount, proof_id, status, reviewed_at, created_at
     FROM payments
     WHERE retry_hash = ?
     LIMIT 1`
  )
    .bind(retryHash)
    .first<PaymentRow>();

  if (existingRetry) {
    return mapPayment(existingRetry);
  }

  const { verifiedPaid } = await getOrderPaymentsSummary(
    env.DB,
    order.bakery_id,
    order.id
  );
  const remaining = Math.max(0, Number(order.total) - verifiedPaid);
  if (input.amount > remaining) {
    throw new CatalogValidationError(
      `Amount exceeds remaining balance of PKR ${remaining}.`,
      { amount: `Maximum payable balance is PKR ${remaining}.` }
    );
  }

  if (input.file.size > MAX_IMAGE_BYTES) {
    throw new MediaValidationError(413, "FILE_TOO_LARGE", "Proof exceeds 3 MiB.");
  }

  const bytes = new Uint8Array(await input.file.arrayBuffer());
  const { mime, ext } = inspectImageSignature(bytes, input.file.type);
  const mediaId = `med_${crypto.randomUUID().replace(/-/g, "")}`;
  const objectKey = `bakeries/${order.bakery_id}/payment_proof/${mediaId}.${ext}`;
  const now = new Date().toISOString();

  await putStorageObject(env, objectKey, bytes, mime);
  try {
    await insertMediaRow(env.DB, {
      id: mediaId,
      bakeryId: order.bakery_id,
      kind: "payment_proof",
      objectKey,
      mime,
      bytes: bytes.byteLength,
      caption: "Payment proof",
      createdAt: now,
    });

    const paymentId = `pay_${crypto.randomUUID().replace(/-/g, "")}`;
    await env.DB.prepare(
      `INSERT INTO payments (
        id, bakery_id, order_id, method, amount, proof_id, status, retry_hash, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    )
      .bind(
        paymentId,
        order.bakery_id,
        order.id,
        input.method,
        input.amount,
        mediaId,
        retryHash,
        now
      )
      .run();

    return {
      id: paymentId,
      bakeryId: order.bakery_id,
      orderId: order.id,
      method: input.method,
      amount: input.amount,
      proofId: mediaId,
      status: "pending",
      reviewedAt: null,
      createdAt: now,
    };
  } catch (err) {
    await deleteStorageObject(env, objectKey).catch(() => {});
    throw err;
  }
}

/** List payment entries scoped to the signed-in owner's bakery. */
export async function listOwnerPayments(
  db: D1Database,
  bakeryId: string,
  statusFilter?: string
): Promise<PaymentRecord[]> {
  const hasFilter =
    statusFilter === "pending" ||
    statusFilter === "verified" ||
    statusFilter === "rejected";

  const res = hasFilter
    ? await db
        .prepare(
          `SELECT p.id, p.bakery_id, p.order_id, p.method, p.amount, p.proof_id,
                  p.status, p.reviewed_at, p.created_at, o.reference AS order_reference
           FROM payments p
           INNER JOIN orders o ON o.bakery_id = p.bakery_id AND o.id = p.order_id
           WHERE p.bakery_id = ? AND p.status = ?
           ORDER BY p.created_at DESC`
        )
        .bind(bakeryId, statusFilter)
        .all<PaymentRow>()
    : await db
        .prepare(
          `SELECT p.id, p.bakery_id, p.order_id, p.method, p.amount, p.proof_id,
                  p.status, p.reviewed_at, p.created_at, o.reference AS order_reference
           FROM payments p
           INNER JOIN orders o ON o.bakery_id = p.bakery_id AND o.id = p.order_id
           WHERE p.bakery_id = ?
           ORDER BY p.created_at DESC`
        )
        .bind(bakeryId)
        .all<PaymentRow>();

  return (res.results ?? []).map(mapPayment);
}

/** Owner verifies or rejects a pending payment proof once, checking remaining balance. */
export async function reviewOwnerPayment(
  db: D1Database,
  bakery: OwnerBakeryRecord,
  paymentId: string,
  action: "verify" | "reject"
): Promise<PaymentRecord | null> {
  if (bakery.status === "suspended") {
    throw new BakeryForbiddenError(
      "STORE_SUSPENDED",
      "Suspended stores cannot review payments until reinstated."
    );
  }

  const existing = await db
    .prepare(
      `SELECT id, bakery_id, order_id, method, amount, proof_id, status, reviewed_at, created_at
       FROM payments
       WHERE id = ? AND bakery_id = ?
       LIMIT 1`
    )
    .bind(paymentId, bakery.id)
    .first<PaymentRow>();

  if (!existing) return null;

  if (existing.status !== "pending") {
    throw new BakeryConflictError(
      "INVALID_STATE",
      `Payment is already "${existing.status}" and cannot be reviewed again.`
    );
  }

  const now = new Date().toISOString();

  if (action === "reject") {
    await db
      .prepare(
        `UPDATE payments
         SET status = 'rejected', reviewed_at = ?
         WHERE id = ? AND bakery_id = ? AND status = 'pending'`
      )
      .bind(now, existing.id, bakery.id)
      .run();

    return mapPayment({ ...existing, status: "rejected", reviewed_at: now });
  }

  // Conditional write: verify only if still pending AND verifiedPaid + amount <= order.total
  const updateRes = await db
    .prepare(
      `UPDATE payments
       SET status = 'verified', reviewed_at = ?
       WHERE id = ?
         AND bakery_id = ?
         AND status = 'pending'
         AND (
           SELECT o.total - COALESCE(SUM(CASE WHEN p2.status = 'verified' THEN p2.amount ELSE 0 END), 0)
           FROM orders o
           LEFT JOIN payments p2 ON p2.bakery_id = o.bakery_id AND p2.order_id = o.id
           WHERE o.id = payments.order_id AND o.bakery_id = payments.bakery_id
         ) >= payments.amount`
    )
    .bind(now, existing.id, bakery.id)
    .run();

  if ((updateRes.meta?.changes ?? 0) === 0) {
    throw new BakeryConflictError(
      "INVALID_STATE",
      "Payment cannot be verified because it exceeds the remaining order balance."
    );
  }

  return mapPayment({ ...existing, status: "verified", reviewed_at: now });
}

/** Owner records cash collected for COD or remaining balance; enters verified immediately. */
export async function recordOwnerCashPayment(
  db: D1Database,
  bakery: OwnerBakeryRecord,
  orderId: string,
  amount: number
): Promise<PaymentRecord> {
  if (bakery.status === "suspended") {
    throw new BakeryForbiddenError(
      "STORE_SUSPENDED",
      "Suspended stores cannot record cash payments until reinstated."
    );
  }

  const order = await db
    .prepare(
      `SELECT id, total, status
       FROM orders
       WHERE id = ? AND bakery_id = ?
       LIMIT 1`
    )
    .bind(orderId, bakery.id)
    .first<{ id: string; total: number; status: string }>();

  if (!order) {
    throw new CatalogNotFoundError("Order not found.");
  }

  if (order.status === "rejected" || order.status === "cancelled") {
    throw new BakeryConflictError(
      "INVALID_STATE",
      `Cannot record cash for a ${order.status} order.`
    );
  }

  const { verifiedPaid } = await getOrderPaymentsSummary(db, bakery.id, order.id);
  const remaining = Math.max(0, Number(order.total) - verifiedPaid);
  if (amount > remaining) {
    throw new BakeryConflictError(
      "INVALID_STATE",
      `Cash amount (PKR ${amount}) exceeds remaining balance (PKR ${remaining}).`
    );
  }

  const paymentId = `pay_${crypto.randomUUID().replace(/-/g, "")}`;
  const now = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO payments (
        id, bakery_id, order_id, method, amount, proof_id, status, reviewed_at, created_at
      ) VALUES (?, ?, ?, 'cash', ?, NULL, 'verified', ?, ?)`
    )
    .bind(paymentId, bakery.id, order.id, amount, now, now)
    .run();

  return {
    id: paymentId,
    bakeryId: bakery.id,
    orderId: order.id,
    method: "cash",
    amount,
    proofId: null,
    status: "verified",
    reviewedAt: now,
    createdAt: now,
  };
}
