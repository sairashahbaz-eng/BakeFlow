import type {
  AdminUpdateBakeryInput,
  CreateBakeryInput,
  OwnerBakeryRecord,
  PublicBakeryDetail,
  PublicBakerySummary,
  StoreStatus,
  UpdateOwnerStoreInput,
} from "../../shared/bakery.ts";
import { normalizeSlug } from "../../shared/bakery.ts";
import type { PlanId } from "../../shared/plans.ts";

interface BakeryRow {
  id: string;
  owner_id: string;
  slug: string;
  name: string;
  city: string;
  phone: string;
  about: string;
  faq: string;
  accent: string;
  logo_id: string | null;
  banner_id: string | null;
  status: StoreStatus;
  rejection_reason: string | null;
  published: number;
  plan: PlanId;
  created_at: string;
  updated_at: string;
}

export interface AdminBakerySummaryItem extends OwnerBakeryRecord {
  ownerName: string;
  ownerEmail: string;
}

export class BakeryConflictError extends Error {
  readonly code: "DUPLICATE_SLUG" | "ALREADY_EXISTS" | "INVALID_STATE";
  readonly fields?: Record<string, string>;

  constructor(
    code: "DUPLICATE_SLUG" | "ALREADY_EXISTS" | "INVALID_STATE",
    message: string,
    fields?: Record<string, string>
  ) {
    super(message);
    this.name = "BakeryConflictError";
    this.code = code;
    this.fields = fields;
  }
}

export class BakeryForbiddenError extends Error {
  readonly code: "APPROVAL_REQUIRED" | "STORE_SUSPENDED";

  constructor(code: "APPROVAL_REQUIRED" | "STORE_SUSPENDED", message: string) {
    super(message);
    this.name = "BakeryForbiddenError";
    this.code = code;
  }
}

function mapOwnerRow(row: BakeryRow): OwnerBakeryRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    slug: row.slug,
    name: row.name,
    city: row.city,
    phone: row.phone,
    about: row.about,
    faq: row.faq,
    accent: row.accent,
    logoId: row.logo_id,
    bannerId: row.banner_id,
    status: row.status,
    rejectionReason: row.rejection_reason,
    published: row.published === 1,
    plan: row.plan,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Load a single bakery strictly scoped to the signed-in owner's user ID. */
export async function findBakeryByOwnerId(
  db: D1Database,
  ownerId: string
): Promise<OwnerBakeryRecord | null> {
  const row = await db
    .prepare(
      `SELECT id, owner_id, slug, name, city, phone, about, faq, accent,
              logo_id, banner_id, status, rejection_reason, published, plan,
              created_at, updated_at
       FROM bakeries
       WHERE owner_id = ?
       LIMIT 1`
    )
    .bind(ownerId)
    .first<BakeryRow>();

  return row ? mapOwnerRow(row) : null;
}

/** Create one pending bakery for an owner while enforcing unique owner and unique slug. */
export async function createPendingBakery(
  db: D1Database,
  ownerId: string,
  input: CreateBakeryInput
): Promise<OwnerBakeryRecord> {
  const existingOwnerStore = await findBakeryByOwnerId(db, ownerId);
  if (existingOwnerStore) {
    throw new BakeryConflictError(
      "ALREADY_EXISTS",
      "Each owner account may create only one bakery."
    );
  }

  const normalizedSlug = normalizeSlug(input.slug);
  const existingSlug = await db
    .prepare("SELECT id FROM bakeries WHERE slug = ? LIMIT 1")
    .bind(normalizedSlug)
    .first<{ id: string }>();
  if (existingSlug) {
    throw new BakeryConflictError(
      "DUPLICATE_SLUG",
      "This bakery slug is already taken.",
      { slug: "This slug is already in use. Choose a different one." }
    );
  }

  const id = `bak_${crypto.randomUUID().replace(/-/g, "")}`;
  const now = new Date().toISOString();

  try {
    await db
      .prepare(
        `INSERT INTO bakeries (
          id, owner_id, slug, name, city, phone, about, faq, accent,
          status, published, plan, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, 'free', ?, ?)`
      )
      .bind(
        id,
        ownerId,
        normalizedSlug,
        input.name,
        input.city,
        input.phone,
        input.about,
        input.faq ?? "",
        input.accent,
        now,
        now
      )
      .run();
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message.includes("bakeries.slug")) {
      throw new BakeryConflictError(
        "DUPLICATE_SLUG",
        "This bakery slug is already taken.",
        { slug: "This slug is already in use. Choose a different one." }
      );
    }
    if (message.includes("bakeries.owner_id")) {
      throw new BakeryConflictError(
        "ALREADY_EXISTS",
        "Each owner account may create only one bakery."
      );
    }
    throw err;
  }

  const created = await findBakeryByOwnerId(db, ownerId);
  if (!created) {
    throw new Error("Created bakery could not be reloaded.");
  }
  return created;
}

/** Update the signed-in owner's store, enforcing frozen slug, suspension lock, and approval before publish. */
export async function updateOwnerStore(
  db: D1Database,
  ownerId: string,
  input: UpdateOwnerStoreInput
): Promise<OwnerBakeryRecord | null> {
  const existing = await findBakeryByOwnerId(db, ownerId);
  if (!existing) {
    return null;
  }

  if (input.slug !== undefined && normalizeSlug(input.slug) !== existing.slug) {
    throw new BakeryConflictError(
      "INVALID_STATE",
      "Bakery slug is frozen after creation and cannot be changed.",
      { slug: "Slug cannot be changed after creation." }
    );
  }

  if (existing.status === "suspended") {
    throw new BakeryForbiddenError(
      "STORE_SUSPENDED",
      "Suspended stores cannot be edited until reinstated by an administrator."
    );
  }

  let nextStatus: StoreStatus = existing.status;
  let nextRejectionReason = existing.rejectionReason;
  let nextPublished = existing.published;

  if (input.resubmit !== undefined) {
    if (!input.resubmit || existing.status !== "rejected") {
      throw new BakeryConflictError(
        "INVALID_STATE",
        "Only rejected bakery applications can be resubmitted for review."
      );
    }
    nextStatus = "pending";
    nextRejectionReason = null;
    nextPublished = false;
  }

  if (input.published !== undefined) {
    if (input.published && nextStatus !== "approved") {
      throw new BakeryForbiddenError(
        "APPROVAL_REQUIRED",
        "Your bakery must be approved by an administrator before it can be published."
      );
    }
    nextPublished = input.published;
  }

  const now = new Date().toISOString();

  await db
    .prepare(
      `UPDATE bakeries
       SET name = ?,
           city = ?,
           phone = ?,
           about = ?,
           faq = ?,
           accent = ?,
           status = ?,
           rejection_reason = ?,
           published = ?,
           updated_at = ?
       WHERE id = ? AND owner_id = ?`
    )
    .bind(
      input.name ?? existing.name,
      input.city ?? existing.city,
      input.phone ?? existing.phone,
      input.about ?? existing.about,
      input.faq ?? existing.faq,
      input.accent ?? existing.accent,
      nextStatus,
      nextRejectionReason,
      nextPublished ? 1 : 0,
      now,
      existing.id,
      ownerId
    )
    .run();

  return findBakeryByOwnerId(db, ownerId);
}

/** Return aggregate bakery counts by status for the admin summary dashboard. */
export async function getAdminBakeryCounts(db: D1Database): Promise<{
  bakeriesCount: number;
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
  suspendedCount: number;
}> {
  const row = await db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending,
         COALESCE(SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END), 0) AS approved,
         COALESCE(SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END), 0) AS rejected,
         COALESCE(SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END), 0) AS suspended
       FROM bakeries`
    )
    .first<{
      total: number;
      pending: number;
      approved: number;
      rejected: number;
      suspended: number;
    }>();

  return {
    bakeriesCount: Number(row?.total ?? 0),
    pendingCount: Number(row?.pending ?? 0),
    approvedCount: Number(row?.approved ?? 0),
    rejectedCount: Number(row?.rejected ?? 0),
    suspendedCount: Number(row?.suspended ?? 0),
  };
}

/** List bakeries for platform administrators with optional status and text search filters. */
export async function listBakeriesForAdmin(
  db: D1Database,
  filters: { status?: string; q?: string }
): Promise<AdminBakerySummaryItem[]> {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filters.status && filters.status !== "all") {
    clauses.push("b.status = ?");
    params.push(filters.status);
  }

  if (filters.q && filters.q.trim()) {
    const pattern = `%${filters.q.trim().toLowerCase()}%`;
    clauses.push("(LOWER(b.name) LIKE ? OR LOWER(b.slug) LIKE ? OR LOWER(b.city) LIKE ?)");
    params.push(pattern, pattern, pattern);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";

  const res = await db
    .prepare(
      `SELECT b.id, b.owner_id, b.slug, b.name, b.city, b.phone, b.about, b.faq,
              b.accent, b.logo_id, b.banner_id, b.status, b.rejection_reason,
              b.published, b.plan, b.created_at, b.updated_at,
              u.name AS owner_name, u.email AS owner_email
       FROM bakeries b
       INNER JOIN "user" u ON u.id = b.owner_id
       ${whereSql}
       ORDER BY b.created_at DESC`
    )
    .bind(...params)
    .all<BakeryRow & { owner_name: string; owner_email: string }>();

  return (res.results ?? []).map((row) => ({
    ...mapOwnerRow(row),
    ownerName: row.owner_name,
    ownerEmail: row.owner_email,
  }));
}

/** Apply an admin status transition (approve/reject/suspend/reinstate) or plan change. */
export async function updateBakeryByAdmin(
  db: D1Database,
  bakeryId: string,
  input: AdminUpdateBakeryInput
): Promise<OwnerBakeryRecord | null> {
  const existing = await db
    .prepare(
      `SELECT id, owner_id, slug, name, city, phone, about, faq, accent,
              logo_id, banner_id, status, rejection_reason, published, plan,
              created_at, updated_at
       FROM bakeries
       WHERE id = ?
       LIMIT 1`
    )
    .bind(bakeryId)
    .first<BakeryRow>();

  if (!existing) {
    return null;
  }

  let nextStatus: StoreStatus = existing.status;
  let nextRejectionReason = existing.rejection_reason;
  let nextPublished = existing.published;

  if (input.action) {
    switch (input.action) {
      case "approve": {
        if (existing.status !== "pending" && existing.status !== "rejected") {
          throw new BakeryConflictError(
            "INVALID_STATE",
            `Cannot approve a store from "${existing.status}" state.`
          );
        }
        nextStatus = "approved";
        nextRejectionReason = null;
        break;
      }
      case "reject": {
        if (existing.status !== "pending") {
          throw new BakeryConflictError(
            "INVALID_STATE",
            `Cannot reject a store from "${existing.status}" state.`
          );
        }
        nextStatus = "rejected";
        nextRejectionReason = input.rejectionReason?.trim() || "Please review store details and resubmit.";
        nextPublished = 0;
        break;
      }
      case "suspend": {
        if (existing.status !== "approved") {
          throw new BakeryConflictError(
            "INVALID_STATE",
            `Only approved stores can be suspended (current status: "${existing.status}").`
          );
        }
        // Preserve prior published flag so reinstatement restores visibility automatically.
        nextStatus = "suspended";
        break;
      }
      case "reinstate": {
        if (existing.status !== "suspended") {
          throw new BakeryConflictError(
            "INVALID_STATE",
            `Only suspended stores can be reinstated (current status: "${existing.status}").`
          );
        }
        nextStatus = "approved";
        break;
      }
    }
  }

  const nextPlan: PlanId = input.plan ?? existing.plan;
  const now = new Date().toISOString();

  await db
    .prepare(
      `UPDATE bakeries
       SET status = ?,
           rejection_reason = ?,
           published = ?,
           plan = ?,
           updated_at = ?
       WHERE id = ?`
    )
    .bind(nextStatus, nextRejectionReason, nextPublished, nextPlan, now, existing.id)
    .run();

  const updated = await db
    .prepare(
      `SELECT id, owner_id, slug, name, city, phone, about, faq, accent,
              logo_id, banner_id, status, rejection_reason, published, plan,
              created_at, updated_at
       FROM bakeries
       WHERE id = ?
       LIMIT 1`
    )
    .bind(existing.id)
    .first<BakeryRow>();

  return updated ? mapOwnerRow(updated) : null;
}

/** List only approved and published bakeries for public platform browsing. */
export async function listPublicBakeries(db: D1Database): Promise<PublicBakerySummary[]> {
  const res = await db
    .prepare(
      `SELECT slug, name, city, about, accent, plan
       FROM bakeries
       WHERE status = 'approved' AND published = 1
       ORDER BY created_at ASC`
    )
    .all<{
      slug: string;
      name: string;
      city: string;
      about: string;
      accent: string;
      plan: PlanId;
    }>();

  return res.results ?? [];
}

/** Resolve one normalized slug to an active, approved, published public storefront projection. */
export async function findPublicBakeryBySlug(
  db: D1Database,
  rawSlug: string
): Promise<PublicBakeryDetail | null> {
  const slug = normalizeSlug(rawSlug);
  if (!slug) {
    return null;
  }

  const row = await db
    .prepare(
      `SELECT slug, name, city, phone, about, faq, accent, logo_id, banner_id, plan
       FROM bakeries
       WHERE slug = ? AND status = 'approved' AND published = 1
       LIMIT 1`
    )
    .bind(slug)
    .first<{
      slug: string;
      name: string;
      city: string;
      phone: string;
      about: string;
      faq: string;
      accent: string;
      logo_id: string | null;
      banner_id: string | null;
      plan: PlanId;
    }>();

  if (!row) {
    return null;
  }

  return {
    slug: row.slug,
    name: row.name,
    city: row.city,
    phone: row.phone,
    about: row.about,
    faq: row.faq,
    accent: row.accent,
    logoId: row.logo_id,
    bannerId: row.banner_id,
    plan: row.plan,
    categories: [],
    areas: [],
    gallery: [],
  };
}
