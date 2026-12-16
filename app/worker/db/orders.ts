import {
  calculateOrderTotals,
  isValidServiceDate,
  type CheckoutRequestInput,
  type CheckoutResponseData,
  type ResolvedVariantLine,
} from "../../shared/orders.ts";
import { normalizeSlug } from "../../shared/bakery.ts";
import type { WorkerBindings } from "../auth/index.ts";
import { BakeryConflictError } from "./bakeries.ts";
import { CatalogValidationError } from "./catalog.ts";

export class CheckoutNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CheckoutNotFoundError";
  }
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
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

function buildCanonicalPayload(slug: string, input: CheckoutRequestInput): string {
  const normalizedItems = [...input.items]
    .map((i) => ({ variantId: i.variantId, quantity: i.quantity }))
    .sort((a, b) => a.variantId.localeCompare(b.variantId));

  return JSON.stringify({
    slug,
    guestName: input.guestName.trim(),
    phone: input.phone.trim(),
    items: normalizedItems,
    mode: input.mode,
    areaId: input.areaId ?? null,
    address: input.address?.trim() ?? null,
    serviceDate: input.serviceDate,
    slot: input.slot,
    method: input.method,
  });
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

/** Execute retry-safe, server-recomputed atomic checkout for a published bakery. */
export async function createGuestOrder(
  env: WorkerBindings,
  rawSlug: string,
  idempotencyKey: string,
  input: CheckoutRequestInput
): Promise<{ result: CheckoutResponseData; replayed: boolean }> {
  const slug = normalizeSlug(rawSlug);
  const bakery = slug
    ? await env.DB.prepare(
        `SELECT id, slug, name
         FROM bakeries
         WHERE slug = ? AND status = 'approved' AND published = 1
         LIMIT 1`
      )
        .bind(slug)
        .first<{ id: string; slug: string; name: string }>()
    : null;

  if (!bakery) {
    throw new CheckoutNotFoundError("Store not found or not currently published.");
  }

  const signingSecret = env.TRACKING_SECRET?.trim() || env.BETTER_AUTH_SECRET;
  const retryHash = await sha256Hex(`${bakery.id}:order:${idempotencyKey}`);
  const payloadHash = await sha256Hex(buildCanonicalPayload(bakery.slug, input));
  const trackingSecret = await hmacSha256Hex(
    signingSecret,
    `order:${bakery.id}:${idempotencyKey}`
  );
  const tokenHash = await sha256Hex(trackingSecret);

  const existingOrder = await env.DB.prepare(
    `SELECT reference, total, delivery_fee, payload_hash
     FROM orders
     WHERE retry_hash = ?
     LIMIT 1`
  )
    .bind(retryHash)
    .first<{
      reference: string;
      total: number;
      delivery_fee: number;
      payload_hash: string;
    }>();

  if (existingOrder) {
    if (existingOrder.payload_hash !== payloadHash) {
      throw new BakeryConflictError(
        "INVALID_STATE",
        "This checkout retry key was already used with different order details."
      );
    }

    return {
      replayed: true,
      result: {
        reference: existingOrder.reference,
        subtotal: Number(existingOrder.total) - Number(existingOrder.delivery_fee),
        deliveryFee: Number(existingOrder.delivery_fee),
        total: Number(existingOrder.total),
        status: "pending",
        trackingUrl: `/track#${trackingSecret}`,
      },
    };
  }

  if (!isValidServiceDate(input.serviceDate)) {
    throw new CatalogValidationError(
      "Service date must be tomorrow or later in Asia/Karachi.",
      { serviceDate: "Choose tomorrow or a future date." }
    );
  }

  // Merge duplicate variant IDs before resolving from D1
  const requestedQuantities = new Map<string, number>();
  for (const item of input.items) {
    const nextQty = (requestedQuantities.get(item.variantId) ?? 0) + item.quantity;
    if (nextQty < 1 || nextQty > 10) {
      throw new CatalogValidationError("Quantity per variant must be between 1 and 10.", {
        items: "Quantity per variant must be 1–10.",
      });
    }
    requestedQuantities.set(item.variantId, nextQty);
  }

  const resolvedLines: ResolvedVariantLine[] = [];
  for (const [variantId, qty] of requestedQuantities.entries()) {
    const row = await env.DB.prepare(
      `SELECT v.id, v.label, v.price, p.name AS product_name
       FROM variants v
       INNER JOIN products p ON p.bakery_id = v.bakery_id AND p.id = v.product_id
       INNER JOIN categories c ON c.bakery_id = p.bakery_id AND c.id = p.category_id
       WHERE v.id = ? AND v.bakery_id = ? AND v.active = 1 AND p.active = 1 AND c.active = 1
       LIMIT 1`
    )
      .bind(variantId, bakery.id)
      .first<{ id: string; label: string; price: number; product_name: string }>();

    if (!row) {
      throw new CatalogValidationError(
        "One or more selected items are no longer available in this bakery.",
        { items: "Remove unavailable items and try again." }
      );
    }

    resolvedLines.push({
      variantId: row.id,
      label: `${row.product_name} (${row.label})`,
      unitPrice: Number(row.price),
      qty,
    });
  }

  let areaName: string | null = null;
  let areaFee = 0;

  if (input.mode === "delivery") {
    const areaRow = await env.DB.prepare(
      `SELECT id, name, fee
       FROM areas
       WHERE id = ? AND bakery_id = ? AND active = 1
       LIMIT 1`
    )
      .bind(input.areaId!, bakery.id)
      .first<{ id: string; name: string; fee: number }>();

    if (!areaRow) {
      throw new CatalogValidationError(
        "Selected delivery area is not supported by this bakery.",
        { areaId: "Choose a supported delivery area or switch to pickup." }
      );
    }

    areaName = areaRow.name;
    areaFee = Number(areaRow.fee);
  }

  const calc = calculateOrderTotals(resolvedLines, input.mode, areaFee);

  if (input.expectedTotal !== undefined && input.expectedTotal !== calc.total) {
    throw new BakeryConflictError(
      "INVALID_STATE",
      `Menu or delivery prices changed. Updated total is PKR ${calc.total}. Please confirm and submit again.`
    );
  }

  const orderId = `ord_${crypto.randomUUID().replace(/-/g, "")}`;
  const reference = generateOrderReference();
  const now = new Date().toISOString();

  const statements: D1PreparedStatement[] = [
    env.DB.prepare(
      `INSERT INTO orders (
        id, bakery_id, reference, guest_name, phone, mode, area_name, address,
        service_date, slot, total, delivery_fee, advance, method, status,
        token_hash, retry_hash, payload_hash, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'pending', ?, ?, ?, ?)`
    ).bind(
      orderId,
      bakery.id,
      reference,
      input.guestName.trim(),
      input.phone.trim(),
      input.mode,
      areaName,
      input.mode === "delivery" ? input.address!.trim() : null,
      input.serviceDate,
      input.slot,
      calc.total,
      calc.deliveryFee,
      input.method,
      tokenHash,
      retryHash,
      payloadHash,
      now
    ),
  ];

  for (const line of calc.lines) {
    const itemId = `itm_${crypto.randomUUID().replace(/-/g, "")}`;
    statements.push(
      env.DB.prepare(
        `INSERT INTO items (id, bakery_id, order_id, variant_id, label, unit_price, qty, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        itemId,
        bakery.id,
        orderId,
        line.variantId,
        line.label,
        line.unitPrice,
        line.qty,
        now
      )
    );
  }

  const eventId = `evt_${crypto.randomUUID().replace(/-/g, "")}`;
  statements.push(
    env.DB.prepare(
      `INSERT INTO events (id, bakery_id, order_id, status, actor, occurred_at, created_at)
       VALUES (?, ?, ?, 'pending', 'guest', ?, ?)`
    ).bind(eventId, bakery.id, orderId, now, now)
  );

  await env.DB.batch(statements);

  return {
    replayed: false,
    result: {
      reference,
      subtotal: calc.subtotal,
      deliveryFee: calc.deliveryFee,
      total: calc.total,
      status: "pending",
      trackingUrl: `/track#${trackingSecret}`,
    },
  };
}
