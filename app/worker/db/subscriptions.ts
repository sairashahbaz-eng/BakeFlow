import type { PlanId } from "../../shared/plans.ts";

export interface SubscriptionPaymentRecord {
  id: string;
  bakeryId: string;
  plan: Exclude<PlanId, "free">;
  amount: number;
  currency: string;
  status: "pending" | "successful" | "failed" | "cancelled" | "refunded";
  adminStatus: "pending" | "approved" | "rejected";
  adminId: string | null;
  adminReason: string | null;
  reviewedAt: string | null;
  gateway: string;
  basketId: string;
  transactionId: string | null;
  proofMediaId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminSubscriptionPaymentItem extends SubscriptionPaymentRecord {
  bakeryName: string;
  bakerySlug: string;
  ownerName: string;
  ownerEmail: string;
}

export async function createDemoSubscriptionPayment(
  db: D1Database,
  input: {
    id: string;
    bakeryId: string;
    plan: Exclude<PlanId, "free">;
    amount: number;
    basketId: string;
    transactionId: string;
    status: "successful" | "failed";
  }
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO subscription_payments (id, bakery_id, plan, amount, currency, status, admin_status, gateway, basket_id, transaction_id)
       VALUES (?, ?, ?, ?, 'PKR', ?, 'pending', 'demo', ?, ?)`
    )
    .bind(
      input.id,
      input.bakeryId,
      input.plan,
      input.amount,
      input.status,
      input.basketId,
      input.transactionId
    )
    .run();
}

export async function createSubscriptionPayment(
  db: D1Database,
  input: {
    id: string;
    bakeryId: string;
    plan: Exclude<PlanId, "free">;
    amount: number;
    basketId: string;
  }
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO subscription_payments (id, bakery_id, plan, amount, currency, status, admin_status, gateway, basket_id)
       VALUES (?, ?, ?, ?, 'PKR', 'pending', 'pending', 'payfast', ?)`
    )
    .bind(input.id, input.bakeryId, input.plan, input.amount, input.basketId)
    .run();
}

export async function listBakerySubscriptionPayments(
  db: D1Database,
  bakeryId: string
): Promise<SubscriptionPaymentRecord[]> {
  const res = await db
    .prepare(
      `SELECT id, bakery_id, plan, amount, currency, status, admin_status, admin_id, admin_reason, reviewed_at, gateway, basket_id, transaction_id, proof_media_id, created_at, updated_at
       FROM subscription_payments
       WHERE bakery_id = ?
       ORDER BY created_at DESC
       LIMIT 20`
    )
    .bind(bakeryId)
    .all<{
      id: string;
      bakery_id: string;
      plan: Exclude<PlanId, "free">;
      amount: number;
      currency: string;
      status: SubscriptionPaymentRecord["status"];
      admin_status: SubscriptionPaymentRecord["adminStatus"];
      admin_id: string | null;
      admin_reason: string | null;
      reviewed_at: string | null;
      gateway: string;
      basket_id: string;
      transaction_id: string | null;
      proof_media_id: string | null;
      created_at: string;
      updated_at: string;
    }>();

  return (res.results ?? []).map((r) => ({
    id: r.id,
    bakeryId: r.bakery_id,
    plan: r.plan,
    amount: r.amount,
    currency: r.currency,
    status: r.status,
    adminStatus: r.admin_status,
    adminId: r.admin_id,
    adminReason: r.admin_reason,
    reviewedAt: r.reviewed_at,
    gateway: r.gateway,
    basketId: r.basket_id,
    transactionId: r.transaction_id,
    proofMediaId: r.proof_media_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function listAllSubscriptionPaymentsForAdmin(
  db: D1Database
): Promise<AdminSubscriptionPaymentItem[]> {
  const res = await db
    .prepare(
      `SELECT sp.id, sp.bakery_id, sp.plan, sp.amount, sp.currency, sp.status, sp.admin_status, sp.admin_id, sp.admin_reason, sp.reviewed_at,
              sp.gateway, sp.basket_id, sp.transaction_id, sp.proof_media_id, sp.created_at, sp.updated_at,
              b.name AS bakery_name, b.slug AS bakery_slug,
              u.name AS owner_name, u.email AS owner_email
       FROM subscription_payments sp
       JOIN bakeries b ON b.id = sp.bakery_id
       JOIN "user" u ON u.id = b.owner_id
       ORDER BY sp.created_at DESC
       LIMIT 100`
    )
    .all<{
      id: string;
      bakery_id: string;
      plan: Exclude<PlanId, "free">;
      amount: number;
      currency: string;
      status: SubscriptionPaymentRecord["status"];
      admin_status: SubscriptionPaymentRecord["adminStatus"];
      admin_id: string | null;
      admin_reason: string | null;
      reviewed_at: string | null;
      gateway: string;
      basket_id: string;
      transaction_id: string | null;
      proof_media_id: string | null;
      created_at: string;
      updated_at: string;
      bakery_name: string;
      bakery_slug: string;
      owner_name: string;
      owner_email: string;
    }>();

  return (res.results ?? []).map((r) => ({
    id: r.id,
    bakeryId: r.bakery_id,
    plan: r.plan,
    amount: r.amount,
    currency: r.currency,
    status: r.status,
    adminStatus: r.admin_status,
    adminId: r.admin_id,
    adminReason: r.admin_reason,
    reviewedAt: r.reviewed_at,
    gateway: r.gateway,
    basketId: r.basket_id,
    transactionId: r.transaction_id,
    proofMediaId: r.proof_media_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    bakeryName: r.bakery_name,
    bakerySlug: r.bakery_slug,
    ownerName: r.owner_name,
    ownerEmail: r.owner_email,
  }));
}

export async function recordPayfastWebhookResult(
  db: D1Database,
  input: {
    basketId: string;
    transactionId: string;
    status: "successful" | "failed" | "cancelled";
    amount?: number;
    currency?: string;
  }
): Promise<{ ok: boolean; code?: string; alreadyProcessed?: boolean }> {
  const existing = await db
    .prepare(`SELECT id, amount, currency, status FROM subscription_payments WHERE basket_id = ?`)
    .bind(input.basketId)
    .first<{ id: string; amount: number; currency: string; status: string }>();

  if (!existing) return { ok: false, code: "NOT_FOUND" };
  if (existing.status === "successful") return { ok: true, alreadyProcessed: true };
  if (input.amount !== undefined && input.amount !== existing.amount) {
    return { ok: false, code: "AMOUNT_MISMATCH" };
  }
  if (input.currency !== undefined && input.currency !== existing.currency) {
    return { ok: false, code: "CURRENCY_MISMATCH" };
  }

  await db
    .prepare(
      `UPDATE subscription_payments
       SET status = ?, transaction_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND status != 'successful'`
    )
    .bind(input.status, input.transactionId, existing.id)
    .run();

  return { ok: true };
}

export async function adminApproveSubscriptionPayment(
  db: D1Database,
  input: { paymentId: string; adminId: string }
): Promise<{ ok: boolean; code?: string; message?: string; alreadyApproved?: boolean }> {
  const existing = await db
    .prepare(`SELECT id, bakery_id, plan, status, admin_status FROM subscription_payments WHERE id = ?`)
    .bind(input.paymentId)
    .first<{
      id: string;
      bakery_id: string;
      plan: Exclude<PlanId, "free">;
      status: string;
      admin_status: string;
    }>();

  if (!existing) return { ok: false, code: "NOT_FOUND", message: "Subscription payment not found." };
  if (existing.admin_status === "approved") return { ok: true, alreadyApproved: true };
  if (existing.status !== "successful") {
    return {
      ok: false,
      code: "PAYMENT_NOT_VERIFIED",
      message: "Cannot approve a payment that has not been verified as successful by PayFast.",
    };
  }
  if (existing.admin_status === "rejected") {
    return { ok: false, code: "ALREADY_REJECTED", message: "Rejected payment cannot be approved." };
  }

  const now = new Date();
  const periodStart = now.toISOString();
  const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();

  await db.batch([
    db
      .prepare(
        `UPDATE subscription_payments
         SET admin_status = 'approved', admin_id = ?, reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ? AND admin_status = 'pending'`
      )
      .bind(input.adminId, existing.id),
    db
      .prepare(
        `UPDATE bakeries
         SET plan = ?, status = 'approved', subscription_status = 'active', current_period_start = ?, current_period_end = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`
      )
      .bind(existing.plan, periodStart, periodEnd, existing.bakery_id),
  ]);

  return { ok: true };
}

export async function adminRejectSubscriptionPayment(
  db: D1Database,
  input: { paymentId: string; adminId: string; reason: string }
): Promise<{ ok: boolean; code?: string; message?: string }> {
  const existing = await db
    .prepare(`SELECT id, admin_status FROM subscription_payments WHERE id = ?`)
    .bind(input.paymentId)
    .first<{ id: string; admin_status: string }>();

  if (!existing) return { ok: false, code: "NOT_FOUND", message: "Subscription payment not found." };
  if (existing.admin_status === "approved") {
    return { ok: false, code: "ALREADY_APPROVED", message: "Approved payment cannot be rejected." };
  }

  await db
    .prepare(
      `UPDATE subscription_payments
       SET admin_status = 'rejected', admin_id = ?, admin_reason = ?, reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND admin_status != 'approved'`
    )
    .bind(input.adminId, input.reason, existing.id)
    .run();

  return { ok: true };
}

export async function cancelOwnerSubscription(
  db: D1Database,
  bakeryId: string
): Promise<void> {
  await db
    .prepare(
      `UPDATE bakeries
       SET subscription_status = 'cancelled', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`
    )
    .bind(bakeryId)
    .run();
}

export async function handleSubscriptionRenewalWebhook(
  db: D1Database,
  input: {
    bakeryId: string;
    transactionId: string;
    plan: Exclude<PlanId, "free">;
    amount: number;
    outcome: "successful" | "failed";
  }
): Promise<{ ok: boolean; code?: string; alreadyProcessed?: boolean }> {
  const dup = await db
    .prepare(`SELECT id FROM subscription_payments WHERE transaction_id = ?`)
    .bind(input.transactionId)
    .first<{ id: string }>();
  if (dup) return { ok: true, alreadyProcessed: true };

  const bakery = await db
    .prepare(`SELECT id, status, subscription_status FROM bakeries WHERE id = ?`)
    .bind(input.bakeryId)
    .first<{ id: string; status: string; subscription_status: string }>();

  if (!bakery) return { ok: false, code: "NOT_FOUND" };
  if (bakery.status === "suspended" || bakery.subscription_status === "cancelled" || bakery.subscription_status === "suspended") {
    return { ok: false, code: "SUBSCRIPTION_INACTIVE" };
  }

  const now = new Date();
  const periodStart = now.toISOString();
  const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const id = crypto.randomUUID();
  const basketId = `BF-REN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  if (input.outcome === "successful") {
    await db.batch([
      db
        .prepare(
          `INSERT INTO subscription_payments (id, bakery_id, plan, amount, currency, status, admin_status, gateway, basket_id, transaction_id)
           VALUES (?, ?, ?, ?, 'PKR', 'successful', 'approved', 'recurring', ?, ?)`
        )
        .bind(id, bakery.id, input.plan, input.amount, basketId, input.transactionId),
      db
        .prepare(
          `UPDATE bakeries
           SET subscription_status = 'active', current_period_start = ?, current_period_end = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?`
        )
        .bind(periodStart, periodEnd, bakery.id),
    ]);
    return { ok: true };
  }

  await db.batch([
    db
      .prepare(
        `INSERT INTO subscription_payments (id, bakery_id, plan, amount, currency, status, admin_status, gateway, basket_id, transaction_id)
         VALUES (?, ?, ?, ?, 'PKR', 'failed', 'pending', 'recurring', ?, ?)`
      )
      .bind(id, bakery.id, input.plan, input.amount, basketId, input.transactionId),
    db
      .prepare(
        `UPDATE bakeries
         SET subscription_status = 'past_due', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`
      )
      .bind(bakery.id),
  ]);
  return { ok: true };
}

export async function attachSubscriptionProof(
  db: D1Database,
  input: { bakeryId: string; proofKey: string }
): Promise<boolean> {
  const latest = await db
    .prepare(
      `SELECT id FROM subscription_payments WHERE bakery_id = ? ORDER BY created_at DESC LIMIT 1`
    )
    .bind(input.bakeryId)
    .first<{ id: string }>();
  if (!latest) return false;
  await db
    .prepare(
      `UPDATE subscription_payments
       SET proof_media_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`
    )
    .bind(input.proofKey, latest.id)
    .run();
  return true;
}

export async function getSubscriptionPaymentProofKey(
  db: D1Database,
  paymentId: string
): Promise<string | null> {
  const row = await db
    .prepare(`SELECT proof_media_id FROM subscription_payments WHERE id = ?`)
    .bind(paymentId)
    .first<{ proof_media_id: string | null }>();
  return row?.proof_media_id ?? null;
}
