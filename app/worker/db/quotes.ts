import { deleteStorageObject, putStorageObject } from "../services/storage.ts";
import { z } from "zod";
import type { OwnerBakeryRecord } from "../../shared/bakery.ts";
import { normalizeSlug } from "../../shared/bakery.ts";
import { MAX_IMAGE_BYTES } from "../../shared/catalog.ts";
import {
  isValidServiceDate,
  type FulfillmentMode,
  type PaymentMethod,
  type ServiceSlot,
} from "../../shared/orders.ts";
import { getPlanLimits, type PlanId } from "../../shared/plans.ts";
import {
  CreateCustomRequestSchema,
  CreateQuoteSchema,
  RequestDecisionSchema,
  type OwnerCustomRequestRecord,
  type PrivateRequestDetail,
  type QuoteStatus,
  type RequestDecisionResult,
  type RequestStatus,
} from "../../shared/quotes.ts";
import type { WorkerBindings } from "../auth/index.ts";
import { inspectImageSignature, MediaValidationError } from "../services/media.ts";
import { BakeryConflictError, BakeryForbiddenError } from "./bakeries.ts";
import { CatalogNotFoundError, CatalogValidationError } from "./catalog.ts";
import { insertMediaRow } from "./media.ts";

type CreateCustomRequestInput = z.infer<typeof CreateCustomRequestSchema>;
type CreateQuoteInput = z.infer<typeof CreateQuoteSchema>;
type RequestDecisionInput = z.infer<typeof RequestDecisionSchema>;

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return toHex(digest);
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return toHex(sig);
}

function generateOrderReference(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let suffix = "";
  for (const b of bytes) {
    suffix += chars[b % chars.length];
  }
  return `BF-${suffix}`;
}

/** Guest submits a custom cake brief (and optional private photo) on a Pro/Premium store. */
export async function createCustomRequest(
  env: WorkerBindings,
  rawSlug: string,
  input: CreateCustomRequestInput,
  photoFile?: File | null
): Promise<{ requestUrl: string; occasion: string }> {
  const slug = normalizeSlug(rawSlug);
  const bakery = slug
    ? await env.DB.prepare(
        `SELECT id, slug, name, plan
         FROM bakeries
         WHERE slug = ? AND status = 'approved' AND published = 1
         LIMIT 1`
      )
        .bind(slug)
        .first<{ id: string; slug: string; name: string; plan: PlanId }>()
    : null;

  if (!bakery) {
    throw new CatalogNotFoundError("Store not found or not currently published.");
  }

  if (!getPlanLimits(bakery.plan).customRequestsEnabled) {
    throw new BakeryForbiddenError(
      "PLAN_UPGRADE_REQUIRED",
      "Custom cake requests are available on Pro and Premium plans only."
    );
  }

  if (!isValidServiceDate(input.serviceDate)) {
    throw new CatalogValidationError(
      "Service date must be tomorrow or later in Asia/Karachi.",
      { serviceDate: "Choose tomorrow or a future date." }
    );
  }

  if (input.mode === "delivery") {
    const areaRow = await env.DB.prepare(
      "SELECT id FROM areas WHERE id = ? AND bakery_id = ? AND active = 1 LIMIT 1"
    )
      .bind(input.areaId!, bakery.id)
      .first<{ id: string }>();

    if (!areaRow) {
      throw new CatalogValidationError(
        "Selected delivery area is not supported by this bakery.",
        { areaId: "Choose a supported delivery area or switch to pickup." }
      );
    }
  }

  let uploadedMediaId: string | null = null;
  let uploadedObjectKey: string | null = null;

  if (photoFile && photoFile.size > 0) {
    if (photoFile.size > MAX_IMAGE_BYTES) {
      throw new MediaValidationError(
        413,
        "FILE_TOO_LARGE",
        "Reference photo exceeds 3 MiB."
      );
    }
    const bytes = new Uint8Array(await photoFile.arrayBuffer());
    const { mime, ext } = inspectImageSignature(bytes, photoFile.type);
    const mediaId = `med_${crypto.randomUUID().replace(/-/g, "")}`;
    const objectKey = `bakeries/${bakery.id}/custom_request/${mediaId}.${ext}`;
    await putStorageObject(env, objectKey, bytes, mime);
    try {
      await insertMediaRow(env.DB, {
        id: mediaId,
        bakeryId: bakery.id,
        kind: "custom_request",
        objectKey,
        mime,
        bytes: bytes.byteLength,
        caption: "Custom cake reference",
        createdAt: new Date().toISOString(),
      });
      uploadedMediaId = mediaId;
      uploadedObjectKey = objectKey;
    } catch (err) {
      await deleteStorageObject(env, objectKey).catch(() => {});
      throw err;
    }
  }

  const requestId = `req_${crypto.randomUUID().replace(/-/g, "")}`;
  const rawToken = toHex(crypto.getRandomValues(new Uint8Array(32)).buffer);
  const tokenHash = await sha256Hex(rawToken);
  const now = new Date().toISOString();

  try {
    await env.DB.prepare(
      `INSERT INTO requests (
        id, bakery_id, token_hash, guest_name, guest_email, phone, occasion, weight, flavor,
        shape, frosting, message, budget, notes, media_id, service_date, slot,
        mode, address, area_id, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`
    )
      .bind(
        requestId,
        bakery.id,
        tokenHash,
        input.guestName,
        input.guestEmail.trim().toLowerCase(),
        input.phone,
        input.occasion,
        input.weight,
        input.flavor,
        input.shape,
        input.frosting,
        input.message ?? "",
        input.budget,
        input.notes ?? "",
        uploadedMediaId,
        input.serviceDate,
        input.slot,
        input.mode,
        input.mode === "delivery" ? input.address! : null,
        input.mode === "delivery" ? input.areaId! : null,
        now
      )
      .run();
  } catch (err) {
    if (uploadedObjectKey) {
      await deleteStorageObject(env, uploadedObjectKey).catch(() => {});
    }
    throw err;
  }

  return {
    requestUrl: `/request#${rawToken}`,
    occasion: input.occasion,
  };
}

/** List custom cake requests scoped strictly to the signed-in owner's bakery. */
export async function listOwnerRequests(
  db: D1Database,
  bakeryId: string
): Promise<OwnerCustomRequestRecord[]> {
  const res = await db
    .prepare(
      `SELECT r.id, r.guest_name, r.phone, r.occasion, r.weight, r.flavor, r.shape,
              r.frosting, r.message, r.budget, r.notes, r.media_id, r.service_date,
              r.slot, r.mode, r.area_id, r.address, r.status, r.created_at,
              q.id AS quote_id, q.total AS quote_total, q.advance AS quote_advance,
              q.status AS quote_status, q.expires_at AS quote_expires_at,
              q.created_at AS quote_created_at,
              o.reference AS order_reference
       FROM requests r
       LEFT JOIN quotes q ON q.bakery_id = r.bakery_id AND q.request_id = r.id
       LEFT JOIN order_quotes oq ON oq.bakery_id = q.bakery_id AND oq.quote_id = q.id
       LEFT JOIN orders o ON o.bakery_id = oq.bakery_id AND o.id = oq.order_id
       WHERE r.bakery_id = ?
       ORDER BY r.created_at DESC`
    )
    .bind(bakeryId)
    .all<{
      id: string;
      guest_name: string;
      phone: string;
      occasion: string;
      weight: string;
      flavor: string;
      shape: string;
      frosting: string;
      message: string;
      budget: number;
      notes: string;
      media_id: string | null;
      service_date: string;
      slot: ServiceSlot;
      mode: FulfillmentMode;
      area_id: string | null;
      address: string | null;
      status: RequestStatus;
      created_at: string;
      quote_id: string | null;
      quote_total: number | null;
      quote_advance: number | null;
      quote_status: QuoteStatus | null;
      quote_expires_at: string | null;
      quote_created_at: string | null;
      order_reference: string | null;
    }>();

  return (res.results ?? []).map((row) => ({
    id: row.id,
    guestName: row.guest_name,
    phone: row.phone,
    occasion: row.occasion,
    weight: row.weight,
    flavor: row.flavor,
    shape: row.shape,
    frosting: row.frosting,
    message: row.message,
    budget: Number(row.budget),
    notes: row.notes,
    mediaId: row.media_id,
    serviceDate: row.service_date,
    slot: row.slot,
    mode: row.mode,
    areaId: row.area_id,
    address: row.address,
    status: row.status,
    createdAt: row.created_at,
    quote: row.quote_id
      ? {
          id: row.quote_id,
          total: Number(row.quote_total),
          advance: Number(row.quote_advance),
          status: row.quote_status!,
          expiresAt: row.quote_expires_at!,
          createdAt: row.quote_created_at!,
        }
      : null,
    convertedOrderReference: row.order_reference,
  }));
}

/** Owner issues one inclusive quote for an open custom request. */
export async function quoteOwnerRequest(
  db: D1Database,
  bakery: OwnerBakeryRecord,
  requestId: string,
  input: CreateQuoteInput
): Promise<OwnerCustomRequestRecord | null> {
  if (bakery.status === "suspended") {
    throw new BakeryForbiddenError(
      "STORE_SUSPENDED",
      "Suspended stores cannot issue quotes until reinstated."
    );
  }

  const reqRow = await db
    .prepare("SELECT id, status FROM requests WHERE id = ? AND bakery_id = ? LIMIT 1")
    .bind(requestId, bakery.id)
    .first<{ id: string; status: RequestStatus }>();

  if (!reqRow) return null;
  if (reqRow.status !== "open") {
    throw new BakeryConflictError(
      "INVALID_STATE",
      `Request is already "${reqRow.status}" and cannot be quoted again.`
    );
  }

  if (Date.parse(input.expiresAt) <= Date.now()) {
    throw new CatalogValidationError("Quote expiry must be in the future.", {
      expiresAt: "Choose a future expiry date/time.",
    });
  }

  const quoteId = `quo_${crypto.randomUUID().replace(/-/g, "")}`;
  const now = new Date().toISOString();

  await db.batch([
    db
      .prepare(
        `INSERT INTO quotes (id, bakery_id, request_id, total, advance, status, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, 'open', ?, ?)`
      )
      .bind(quoteId, bakery.id, reqRow.id, input.total, input.advance, input.expiresAt, now),
    db
      .prepare(
        `UPDATE requests SET status = 'quoted'
         WHERE id = ? AND bakery_id = ? AND status = 'open'`
      )
      .bind(reqRow.id, bakery.id),
  ]);

  const list = await listOwnerRequests(db, bakery.id);
  return list.find((r) => r.id === reqRow.id) ?? null;
}

/** Owner rejects an open custom request. */
export async function rejectOwnerRequest(
  db: D1Database,
  bakery: OwnerBakeryRecord,
  requestId: string
): Promise<OwnerCustomRequestRecord | null> {
  if (bakery.status === "suspended") {
    throw new BakeryForbiddenError(
      "STORE_SUSPENDED",
      "Suspended stores cannot reject requests until reinstated."
    );
  }

  const reqRow = await db
    .prepare("SELECT id, status FROM requests WHERE id = ? AND bakery_id = ? LIMIT 1")
    .bind(requestId, bakery.id)
    .first<{ id: string; status: RequestStatus }>();

  if (!reqRow) return null;
  if (reqRow.status !== "open") {
    throw new BakeryConflictError(
      "INVALID_STATE",
      `Request is already "${reqRow.status}".`
    );
  }

  await db
    .prepare(
      "UPDATE requests SET status = 'rejected' WHERE id = ? AND bakery_id = ? AND status = 'open'"
    )
    .bind(reqRow.id, bakery.id)
    .run();

  const list = await listOwnerRequests(db, bakery.id);
  return list.find((r) => r.id === reqRow.id) ?? null;
}

/** Load redacted private request + quote details from bearer credential. */
export async function getPrivateRequestDetail(
  env: WorkerBindings,
  rawToken: string
): Promise<PrivateRequestDetail | null> {
  const token = rawToken.trim();
  if (!/^[0-9a-f]{64}$/i.test(token)) {
    return null;
  }
  const tokenHash = await sha256Hex(token);

  const row = await env.DB.prepare(
    `SELECT r.id, r.bakery_id, r.occasion, r.weight, r.flavor, r.shape, r.frosting,
            r.message, r.budget, r.notes, r.media_id, r.service_date, r.slot, r.mode,
            r.status, b.name AS bakery_name, b.slug AS bakery_slug, b.phone AS bakery_phone,
            q.id AS quote_id, q.total AS quote_total, q.advance AS quote_advance,
            q.status AS quote_status, q.expires_at AS quote_expires_at,
            q.created_at AS quote_created_at,
            o.reference AS order_reference
     FROM requests r
     INNER JOIN bakeries b ON b.id = r.bakery_id
     LEFT JOIN quotes q ON q.bakery_id = r.bakery_id AND q.request_id = r.id
     LEFT JOIN order_quotes oq ON oq.bakery_id = q.bakery_id AND oq.quote_id = q.id
     LEFT JOIN orders o ON o.bakery_id = oq.bakery_id AND o.id = oq.order_id
     WHERE r.token_hash = ?
     LIMIT 1`
  )
    .bind(tokenHash)
    .first<{
      id: string;
      bakery_id: string;
      occasion: string;
      weight: string;
      flavor: string;
      shape: string;
      frosting: string;
      message: string;
      budget: number;
      notes: string;
      media_id: string | null;
      service_date: string;
      slot: ServiceSlot;
      mode: FulfillmentMode;
      status: RequestStatus;
      bakery_name: string;
      bakery_slug: string;
      bakery_phone: string;
      quote_id: string | null;
      quote_total: number | null;
      quote_advance: number | null;
      quote_status: QuoteStatus | null;
      quote_expires_at: string | null;
      quote_created_at: string | null;
      order_reference: string | null;
    }>();

  if (!row) return null;

  const signingSecret = env.TRACKING_SECRET?.trim() || env.BETTER_AUTH_SECRET;
  let orderTrackingUrl: string | null = null;
  if (row.quote_id && row.order_reference) {
    const orderSecret = await hmacSha256Hex(
      signingSecret,
      `quote-order:${row.bakery_id}:${row.quote_id}`
    );
    orderTrackingUrl = `/track#${orderSecret}`;
  }

  return {
    bakeryName: row.bakery_name,
    bakerySlug: row.bakery_slug,
    bakeryPhone: row.bakery_phone,
    occasion: row.occasion,
    weight: row.weight,
    flavor: row.flavor,
    shape: row.shape,
    frosting: row.frosting,
    message: row.message,
    budget: Number(row.budget),
    notes: row.notes,
    hasPhoto: Boolean(row.media_id),
    serviceDate: row.service_date,
    slot: row.slot,
    mode: row.mode,
    status: row.status,
    quote: row.quote_id
      ? {
          id: row.quote_id,
          total: Number(row.quote_total),
          advance: Number(row.quote_advance),
          status: row.quote_status!,
          expiresAt: row.quote_expires_at!,
          createdAt: row.quote_created_at!,
        }
      : null,
    orderReference: row.order_reference,
    orderTrackingUrl,
  };
}

/** Guest accepts or declines an open quote; acceptance converts atomically at most once. */
export async function decidePrivateRequest(
  env: WorkerBindings,
  rawToken: string,
  input: RequestDecisionInput
): Promise<RequestDecisionResult | null> {
  const token = rawToken.trim();
  if (!/^[0-9a-f]{64}$/i.test(token)) {
    return null;
  }
  const tokenHash = await sha256Hex(token);

  const row = await env.DB.prepare(
    `SELECT r.id AS request_id, r.bakery_id, r.guest_name, r.phone, r.occasion,
            r.weight, r.flavor, r.service_date, r.slot, r.mode, r.address, r.area_id,
            q.id AS quote_id, q.total AS quote_total, q.advance AS quote_advance,
            q.status AS quote_status, q.expires_at AS quote_expires_at
     FROM requests r
     INNER JOIN quotes q ON q.bakery_id = r.bakery_id AND q.request_id = r.id
     WHERE r.token_hash = ?
     LIMIT 1`
  )
    .bind(tokenHash)
    .first<{
      request_id: string;
      bakery_id: string;
      guest_name: string;
      phone: string;
      occasion: string;
      weight: string;
      flavor: string;
      service_date: string;
      slot: ServiceSlot;
      mode: FulfillmentMode;
      address: string | null;
      area_id: string | null;
      quote_id: string;
      quote_total: number;
      quote_advance: number;
      quote_status: QuoteStatus;
      quote_expires_at: string;
    }>();

  if (!row) return null;

  const signingSecret = env.TRACKING_SECRET?.trim() || env.BETTER_AUTH_SECRET;
  const orderSecret = await hmacSha256Hex(
    signingSecret,
    `quote-order:${row.bakery_id}:${row.quote_id}`
  );

  if (row.quote_status === "accepted") {
    if (input.decision === "accept") {
      const existingOrder = await env.DB.prepare(
        `SELECT o.reference
         FROM order_quotes oq
         INNER JOIN orders o ON o.bakery_id = oq.bakery_id AND o.id = oq.order_id
         WHERE oq.quote_id = ?
         LIMIT 1`
      )
        .bind(row.quote_id)
        .first<{ reference: string }>();

      if (existingOrder) {
        return {
          status: "accepted",
          orderReference: existingOrder.reference,
          orderTrackingUrl: `/track#${orderSecret}`,
        };
      }
    }
    throw new BakeryConflictError("INVALID_STATE", "This quote has already been accepted.");
  }

  if (row.quote_status !== "open") {
    throw new BakeryConflictError(
      "INVALID_STATE",
      `This quote is "${row.quote_status}" and cannot be changed.`
    );
  }

  if (Date.parse(row.quote_expires_at) <= Date.now()) {
    await env.DB.prepare(
      "UPDATE quotes SET status = 'expired' WHERE id = ? AND status = 'open'"
    )
      .bind(row.quote_id)
      .run();
    throw new BakeryConflictError("INVALID_STATE", "This quote has expired.");
  }

  if (input.decision === "decline") {
    await env.DB.prepare(
      "UPDATE quotes SET status = 'declined' WHERE id = ? AND status = 'open'"
    )
      .bind(row.quote_id)
      .run();
    return { status: "declined" };
  }

  if (!isValidServiceDate(row.service_date)) {
    throw new CatalogValidationError(
      "The requested service date is no longer valid in Asia/Karachi.",
      { serviceDate: "Requested date has passed." }
    );
  }

  const advance = Number(row.quote_advance);
  const total = Number(row.quote_total);
  const method: PaymentMethod = input.method!;
  if (advance > 0 && method !== "transfer") {
    throw new CatalogValidationError(
      "Quotes requiring an advance deposit must use Manual Bank / Wallet Transfer.",
      { method: "Select transfer when an advance deposit is required." }
    );
  }

  let areaName: string | null = null;
  if (row.mode === "delivery" && row.area_id) {
    const areaRow = await env.DB.prepare(
      "SELECT name FROM areas WHERE id = ? AND bakery_id = ? LIMIT 1"
    )
      .bind(row.area_id, row.bakery_id)
      .first<{ name: string }>();
    areaName = areaRow?.name ?? null;
  }

  const orderId = `ord_${crypto.randomUUID().replace(/-/g, "")}`;
  const reference = generateOrderReference();
  const itemId = `itm_${crypto.randomUUID().replace(/-/g, "")}`;
  const eventId = `evt_${crypto.randomUUID().replace(/-/g, "")}`;
  const linkId = `oq_${crypto.randomUUID().replace(/-/g, "")}`;
  const now = new Date().toISOString();

  const orderTokenHash = await sha256Hex(orderSecret);
  const retryHash = await sha256Hex(`quote-retry:${row.bakery_id}:${row.quote_id}`);
  const payloadHash = await sha256Hex(`quote:${row.quote_id}`);

  try {
    await env.DB.batch([
      env.DB.prepare(
        "UPDATE quotes SET status = 'accepted' WHERE id = ? AND status = 'open'"
      ).bind(row.quote_id),
      env.DB.prepare(
        `INSERT INTO orders (
          id, bakery_id, reference, guest_name, phone, mode, area_name, address,
          service_date, slot, total, delivery_fee, advance, method, status,
          token_hash, retry_hash, payload_hash, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'pending', ?, ?, ?, ?)`
      ).bind(
        orderId,
        row.bakery_id,
        reference,
        row.guest_name,
        row.phone,
        row.mode,
        areaName,
        row.address,
        row.service_date,
        row.slot,
        total,
        advance,
        method,
        orderTokenHash,
        retryHash,
        payloadHash,
        now
      ),
      env.DB.prepare(
        `INSERT INTO items (id, bakery_id, order_id, variant_id, label, unit_price, qty, created_at)
         VALUES (?, ?, ?, NULL, ?, ?, 1, ?)`
      ).bind(
        itemId,
        row.bakery_id,
        orderId,
        `Custom ${row.occasion} (${row.weight}, ${row.flavor})`,
        total,
        now
      ),
      env.DB.prepare(
        `INSERT INTO events (id, bakery_id, order_id, status, actor, occurred_at, created_at)
         VALUES (?, ?, ?, 'pending', 'guest', ?, ?)`
      ).bind(eventId, row.bakery_id, orderId, now, now),
      env.DB.prepare(
        `INSERT INTO order_quotes (id, bakery_id, order_id, quote_id, created_at)
         VALUES (?, ?, ?, ?, ?)`
      ).bind(linkId, row.bakery_id, orderId, row.quote_id, now),
    ]);
  } catch (err) {
    // Parallel acceptance race: return existing linked order if already converted.
    const existingOrder = await env.DB.prepare(
      `SELECT o.reference
       FROM order_quotes oq
       INNER JOIN orders o ON o.bakery_id = oq.bakery_id AND o.id = oq.order_id
       WHERE oq.quote_id = ?
       LIMIT 1`
    )
      .bind(row.quote_id)
      .first<{ reference: string }>();

    if (existingOrder) {
      return {
        status: "accepted",
        orderReference: existingOrder.reference,
        orderTrackingUrl: `/track#${orderSecret}`,
      };
    }
    throw err;
  }

  return {
    status: "accepted",
    orderReference: reference,
    orderTrackingUrl: `/track#${orderSecret}`,
    method,
  };
}
