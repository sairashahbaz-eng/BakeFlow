import type { OwnerBakeryRecord } from "../../shared/bakery.ts";
import type {
  CategoryRecord,
  CreateAreaSchema,
  CreateCategorySchema,
  CreateProductSchema,
  DeliveryAreaRecord,
  ProductRecord,
  ProductVariantRecord,
  UpdateAreaSchema,
  UpdateCategorySchema,
  UpdateProductSchema,
} from "../../shared/catalog.ts";
import { getPlanLimits } from "../../shared/plans.ts";
import { z } from "zod";
import { assertScopedMediaKind } from "../services/media.ts";
import { BakeryConflictError, BakeryForbiddenError } from "./bakeries.ts";

type CreateCategoryInput = z.infer<typeof CreateCategorySchema>;
type UpdateCategoryInput = z.infer<typeof UpdateCategorySchema>;
type CreateAreaInput = z.infer<typeof CreateAreaSchema>;
type UpdateAreaInput = z.infer<typeof UpdateAreaSchema>;
type CreateProductInput = z.infer<typeof CreateProductSchema>;
type UpdateProductInput = z.infer<typeof UpdateProductSchema>;

interface CategoryRow {
  id: string;
  bakery_id: string;
  name: string;
  sort_order: number;
  active: number;
  created_at: string;
}

interface AreaRow {
  id: string;
  bakery_id: string;
  name: string;
  fee: number;
  active: number;
  created_at: string;
}

interface ProductRow {
  id: string;
  bakery_id: string;
  category_id: string;
  name: string;
  description: string;
  active: number;
  featured: number;
  image_id: string | null;
  created_at: string;
  updated_at: string;
}

interface VariantRow {
  id: string;
  bakery_id: string;
  product_id: string;
  label: string;
  price: number;
  active: number;
  created_at: string;
}

export class CatalogNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CatalogNotFoundError";
  }
}

export class CatalogValidationError extends Error {
  readonly fields?: Record<string, string>;

  constructor(message: string, fields?: Record<string, string>) {
    super(message);
    this.name = "CatalogValidationError";
    this.fields = fields;
  }
}

function mapCategory(row: CategoryRow): CategoryRecord {
  return {
    id: row.id,
    bakeryId: row.bakery_id,
    name: row.name,
    sortOrder: Number(row.sort_order),
    active: row.active === 1,
    createdAt: row.created_at,
  };
}

function mapArea(row: AreaRow): DeliveryAreaRecord {
  return {
    id: row.id,
    bakeryId: row.bakery_id,
    name: row.name,
    fee: Number(row.fee),
    active: row.active === 1,
    createdAt: row.created_at,
  };
}

function mapVariant(row: VariantRow): ProductVariantRecord {
  return {
    id: row.id,
    bakeryId: row.bakery_id,
    productId: row.product_id,
    label: row.label,
    price: Number(row.price),
    active: row.active === 1,
    createdAt: row.created_at,
  };
}

function assertNotSuspended(bakery: OwnerBakeryRecord) {
  if (bakery.status === "suspended") {
    throw new BakeryForbiddenError(
      "STORE_SUSPENDED",
      "Suspended stores cannot modify menu or delivery settings until reinstated."
    );
  }
}

function isUniqueConstraintError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : "";
  return msg.includes("UNIQUE constraint failed");
}

/** List all categories belonging to the scoped bakery. */
export async function listCategoriesForBakery(
  db: D1Database,
  bakeryId: string
): Promise<CategoryRecord[]> {
  const res = await db
    .prepare(
      `SELECT id, bakery_id, name, sort_order, active, created_at
       FROM categories
       WHERE bakery_id = ?
       ORDER BY sort_order ASC, created_at ASC`
    )
    .bind(bakeryId)
    .all<CategoryRow>();

  return (res.results ?? []).map(mapCategory);
}

/** Create one category inside the scoped bakery. */
export async function createCategoryForBakery(
  db: D1Database,
  bakery: OwnerBakeryRecord,
  input: CreateCategoryInput
): Promise<CategoryRecord> {
  assertNotSuspended(bakery);

  const id = `cat_${crypto.randomUUID().replace(/-/g, "")}`;
  const now = new Date().toISOString();

  try {
    await db
      .prepare(
        `INSERT INTO categories (id, bakery_id, name, sort_order, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(id, bakery.id, input.name, input.sortOrder ?? 0, input.active ? 1 : 0, now)
      .run();
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new BakeryConflictError(
        "INVALID_STATE",
        "A category with this name already exists in your bakery.",
        { name: "Category name must be unique within your bakery." }
      );
    }
    throw err;
  }

  const row = await db
    .prepare(
      `SELECT id, bakery_id, name, sort_order, active, created_at
       FROM categories
       WHERE id = ? AND bakery_id = ?
       LIMIT 1`
    )
    .bind(id, bakery.id)
    .first<CategoryRow>();

  if (!row) throw new Error("Created category could not be reloaded.");
  return mapCategory(row);
}

/** Update a category strictly scoped by bakery_id. */
export async function updateCategoryForBakery(
  db: D1Database,
  bakery: OwnerBakeryRecord,
  categoryId: string,
  input: UpdateCategoryInput
): Promise<CategoryRecord | null> {
  assertNotSuspended(bakery);

  const existing = await db
    .prepare(
      `SELECT id, bakery_id, name, sort_order, active, created_at
       FROM categories
       WHERE id = ? AND bakery_id = ?
       LIMIT 1`
    )
    .bind(categoryId, bakery.id)
    .first<CategoryRow>();

  if (!existing) {
    return null;
  }

  try {
    await db
      .prepare(
        `UPDATE categories
         SET name = ?, sort_order = ?, active = ?
         WHERE id = ? AND bakery_id = ?`
      )
      .bind(
        input.name ?? existing.name,
        input.sortOrder ?? existing.sort_order,
        input.active !== undefined ? (input.active ? 1 : 0) : existing.active,
        categoryId,
        bakery.id
      )
      .run();
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new BakeryConflictError(
        "INVALID_STATE",
        "A category with this name already exists in your bakery.",
        { name: "Category name must be unique within your bakery." }
      );
    }
    throw err;
  }

  const updated = await db
    .prepare(
      `SELECT id, bakery_id, name, sort_order, active, created_at
       FROM categories
       WHERE id = ? AND bakery_id = ?
       LIMIT 1`
    )
    .bind(categoryId, bakery.id)
    .first<CategoryRow>();

  return updated ? mapCategory(updated) : null;
}

/** List all delivery areas belonging to the scoped bakery. */
export async function listAreasForBakery(
  db: D1Database,
  bakeryId: string
): Promise<DeliveryAreaRecord[]> {
  const res = await db
    .prepare(
      `SELECT id, bakery_id, name, fee, active, created_at
       FROM areas
       WHERE bakery_id = ?
       ORDER BY name ASC`
    )
    .bind(bakeryId)
    .all<AreaRow>();

  return (res.results ?? []).map(mapArea);
}

/** Create one delivery area inside the scoped bakery. */
export async function createAreaForBakery(
  db: D1Database,
  bakery: OwnerBakeryRecord,
  input: CreateAreaInput
): Promise<DeliveryAreaRecord> {
  assertNotSuspended(bakery);

  const id = `area_${crypto.randomUUID().replace(/-/g, "")}`;
  const now = new Date().toISOString();

  try {
    await db
      .prepare(
        `INSERT INTO areas (id, bakery_id, name, fee, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(id, bakery.id, input.name, input.fee, input.active ? 1 : 0, now)
      .run();
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new BakeryConflictError(
        "INVALID_STATE",
        "A delivery area with this name already exists in your bakery.",
        { name: "Delivery area name must be unique within your bakery." }
      );
    }
    throw err;
  }

  const row = await db
    .prepare(
      `SELECT id, bakery_id, name, fee, active, created_at
       FROM areas
       WHERE id = ? AND bakery_id = ?
       LIMIT 1`
    )
    .bind(id, bakery.id)
    .first<AreaRow>();

  if (!row) throw new Error("Created delivery area could not be reloaded.");
  return mapArea(row);
}

/** Update a delivery area strictly scoped by bakery_id. */
export async function updateAreaForBakery(
  db: D1Database,
  bakery: OwnerBakeryRecord,
  areaId: string,
  input: UpdateAreaInput
): Promise<DeliveryAreaRecord | null> {
  assertNotSuspended(bakery);

  const existing = await db
    .prepare(
      `SELECT id, bakery_id, name, fee, active, created_at
       FROM areas
       WHERE id = ? AND bakery_id = ?
       LIMIT 1`
    )
    .bind(areaId, bakery.id)
    .first<AreaRow>();

  if (!existing) {
    return null;
  }

  try {
    await db
      .prepare(
        `UPDATE areas
         SET name = ?, fee = ?, active = ?
         WHERE id = ? AND bakery_id = ?`
      )
      .bind(
        input.name ?? existing.name,
        input.fee ?? existing.fee,
        input.active !== undefined ? (input.active ? 1 : 0) : existing.active,
        areaId,
        bakery.id
      )
      .run();
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new BakeryConflictError(
        "INVALID_STATE",
        "A delivery area with this name already exists in your bakery.",
        { name: "Delivery area name must be unique within your bakery." }
      );
    }
    throw err;
  }

  const updated = await db
    .prepare(
      `SELECT id, bakery_id, name, fee, active, created_at
       FROM areas
       WHERE id = ? AND bakery_id = ?
       LIMIT 1`
    )
    .bind(areaId, bakery.id)
    .first<AreaRow>();

  return updated ? mapArea(updated) : null;
}

/** Count currently active products for plan limit checks. */
export async function countActiveProducts(
  db: D1Database,
  bakeryId: string
): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS count FROM products WHERE bakery_id = ? AND active = 1")
    .bind(bakeryId)
    .first<{ count: number }>();

  return Number(row?.count ?? 0);
}

/** List all products and their variants scoped to the given bakery. */
export async function listProductsForBakery(
  db: D1Database,
  bakeryId: string
): Promise<ProductRecord[]> {
  const [prodRes, varRes] = await Promise.all([
    db
      .prepare(
        `SELECT id, bakery_id, category_id, name, description, active, featured, image_id, created_at, updated_at
         FROM products
         WHERE bakery_id = ?
         ORDER BY created_at DESC`
      )
      .bind(bakeryId)
      .all<ProductRow>(),
    db
      .prepare(
        `SELECT id, bakery_id, product_id, label, price, active, created_at
         FROM variants
         WHERE bakery_id = ?
         ORDER BY price ASC, created_at ASC`
      )
      .bind(bakeryId)
      .all<VariantRow>(),
  ]);

  const variantsByProduct = new Map<string, ProductVariantRecord[]>();
  for (const vRow of varRes.results ?? []) {
    const mapped = mapVariant(vRow);
    const list = variantsByProduct.get(mapped.productId) ?? [];
    list.push(mapped);
    variantsByProduct.set(mapped.productId, list);
  }

  return (prodRes.results ?? []).map((pRow) => ({
    id: pRow.id,
    bakeryId: pRow.bakery_id,
    categoryId: pRow.category_id,
    name: pRow.name,
    description: pRow.description,
    active: pRow.active === 1,
    featured: pRow.featured === 1,
    imageId: pRow.image_id,
    createdAt: pRow.created_at,
    updatedAt: pRow.updated_at,
    variants: variantsByProduct.get(pRow.id) ?? [],
  }));
}

async function findProductByIdForBakery(
  db: D1Database,
  bakeryId: string,
  productId: string
): Promise<ProductRecord | null> {
  const [pRow, varRes] = await Promise.all([
    db
      .prepare(
        `SELECT id, bakery_id, category_id, name, description, active, featured, image_id, created_at, updated_at
         FROM products
         WHERE id = ? AND bakery_id = ?
         LIMIT 1`
      )
      .bind(productId, bakeryId)
      .first<ProductRow>(),
    db
      .prepare(
        `SELECT id, bakery_id, product_id, label, price, active, created_at
         FROM variants
         WHERE product_id = ? AND bakery_id = ?
         ORDER BY price ASC, created_at ASC`
      )
      .bind(productId, bakeryId)
      .all<VariantRow>(),
  ]);

  if (!pRow) return null;

  return {
    id: pRow.id,
    bakeryId: pRow.bakery_id,
    categoryId: pRow.category_id,
    name: pRow.name,
    description: pRow.description,
    active: pRow.active === 1,
    featured: pRow.featured === 1,
    imageId: pRow.image_id,
    createdAt: pRow.created_at,
    updatedAt: pRow.updated_at,
    variants: (varRes.results ?? []).map(mapVariant),
  };
}

async function assertCategoryInBakery(
  db: D1Database,
  bakeryId: string,
  categoryId: string
): Promise<void> {
  const row = await db
    .prepare("SELECT id FROM categories WHERE id = ? AND bakery_id = ? LIMIT 1")
    .bind(categoryId, bakeryId)
    .first<{ id: string }>();

  if (!row) {
    throw new CatalogValidationError("Selected category does not belong to this bakery.", {
      categoryId: "Choose a valid category from your bakery.",
    });
  }
}

async function assertActiveCapAvailable(
  db: D1Database,
  bakery: OwnerBakeryRecord
): Promise<void> {
  const limits = getPlanLimits(bakery.plan);
  if (limits.activeProductLimit === null) {
    return;
  }
  const activeCount = await countActiveProducts(db, bakery.id);
  if (activeCount >= limits.activeProductLimit) {
    throw new BakeryForbiddenError(
      "PLAN_LIMIT_REACHED",
      `${limits.name} plan allows up to ${limits.activeProductLimit} active products. Archive an active product or upgrade your plan.`
    );
  }
}

/** Create a product and its variants atomically while enforcing plan caps and scoped media. */
export async function createProductForBakery(
  db: D1Database,
  bakery: OwnerBakeryRecord,
  input: CreateProductInput
): Promise<ProductRecord> {
  assertNotSuspended(bakery);
  await assertCategoryInBakery(db, bakery.id, input.categoryId);

  if (input.imageId) {
    await assertScopedMediaKind(db, bakery.id, input.imageId, "product");
  }

  if (input.active !== false) {
    await assertActiveCapAvailable(db, bakery);
  }

  const productId = `prd_${crypto.randomUUID().replace(/-/g, "")}`;
  const now = new Date().toISOString();

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO products (
          id, bakery_id, category_id, name, description, active, featured, image_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        productId,
        bakery.id,
        input.categoryId,
        input.name,
        input.description ?? "",
        input.active !== false ? 1 : 0,
        input.featured ? 1 : 0,
        input.imageId ?? null,
        now,
        now
      ),
  ];

  for (const variant of input.variants) {
    const variantId = `var_${crypto.randomUUID().replace(/-/g, "")}`;
    statements.push(
      db
        .prepare(
          `INSERT INTO variants (id, bakery_id, product_id, label, price, active, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          variantId,
          bakery.id,
          productId,
          variant.label,
          variant.price,
          variant.active !== false ? 1 : 0,
          now
        )
    );
  }

  try {
    await db.batch(statements);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("PRODUCT_LIMIT_REACHED")) {
      const limits = getPlanLimits(bakery.plan);
      throw new BakeryForbiddenError(
        "PLAN_LIMIT_REACHED",
        `${limits.name} plan allows up to ${limits.activeProductLimit} active products.`
      );
    }
    throw err;
  }

  const created = await findProductByIdForBakery(db, bakery.id, productId);
  if (!created) throw new Error("Created product could not be reloaded.");
  return created;
}

/** Update a scoped product (and optionally replace/update variants) enforcing caps on reactivation. */
export async function updateProductForBakery(
  db: D1Database,
  bakery: OwnerBakeryRecord,
  productId: string,
  input: UpdateProductInput
): Promise<ProductRecord | null> {
  assertNotSuspended(bakery);

  const existing = await findProductByIdForBakery(db, bakery.id, productId);
  if (!existing) {
    return null;
  }

  if (input.categoryId !== undefined) {
    await assertCategoryInBakery(db, bakery.id, input.categoryId);
  }

  if (input.imageId !== undefined && input.imageId !== null) {
    await assertScopedMediaKind(db, bakery.id, input.imageId, "product");
  }

  const nextActive = input.active !== undefined ? input.active : existing.active;
  if (nextActive && !existing.active) {
    await assertActiveCapAvailable(db, bakery);
  }

  const now = new Date().toISOString();
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE products
         SET category_id = ?,
             name = ?,
             description = ?,
             active = ?,
             featured = ?,
             image_id = ?,
             updated_at = ?
         WHERE id = ? AND bakery_id = ?`
      )
      .bind(
        input.categoryId ?? existing.categoryId,
        input.name ?? existing.name,
        input.description ?? existing.description,
        nextActive ? 1 : 0,
        input.featured !== undefined ? (input.featured ? 1 : 0) : existing.featured ? 1 : 0,
        input.imageId !== undefined ? input.imageId : existing.imageId,
        now,
        productId,
        bakery.id
      ),
  ];

  if (input.variants !== undefined) {
    const existingVariantIds = new Set(existing.variants.map((v) => v.id));
    for (const variant of input.variants) {
      if (variant.id) {
        if (!existingVariantIds.has(variant.id)) {
          throw new CatalogValidationError(
            "Referenced variant does not belong to this product.",
            { variants: "Invalid variant ID for this product." }
          );
        }
        statements.push(
          db
            .prepare(
              `UPDATE variants
               SET label = ?, price = ?, active = ?
               WHERE id = ? AND product_id = ? AND bakery_id = ?`
            )
            .bind(
              variant.label,
              variant.price,
              variant.active !== false ? 1 : 0,
              variant.id,
              productId,
              bakery.id
            )
        );
      } else {
        const variantId = `var_${crypto.randomUUID().replace(/-/g, "")}`;
        statements.push(
          db
            .prepare(
              `INSERT INTO variants (id, bakery_id, product_id, label, price, active, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              variantId,
              bakery.id,
              productId,
              variant.label,
              variant.price,
              variant.active !== false ? 1 : 0,
              now
            )
        );
      }
    }
  }

  try {
    await db.batch(statements);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("PRODUCT_LIMIT_REACHED")) {
      const limits = getPlanLimits(bakery.plan);
      throw new BakeryForbiddenError(
        "PLAN_LIMIT_REACHED",
        `${limits.name} plan allows up to ${limits.activeProductLimit} active products.`
      );
    }
    throw err;
  }

  return findProductByIdForBakery(db, bakery.id, productId);
}
