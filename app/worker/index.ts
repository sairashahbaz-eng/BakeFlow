import { Hono, type Context } from "hono";
import { z, type ZodSchema } from "zod";
import {
  AdminUpdateBakerySchema,
  CreateBakerySchema,
  UpdateOwnerStoreSchema,
  type OwnerBakeryRecord,
} from "../shared/bakery.ts";
import {
  CheckoutRequestSchema,
  UpdateOrderStatusSchema,
} from "../shared/orders.ts";
import {
  RecordCashPaymentSchema,
  ReviewPaymentSchema,
  SubmitPaymentProofSchema,
} from "../shared/payments.ts";
import {
  CreateCustomRequestSchema,
  CreateQuoteSchema,
  RequestDecisionSchema,
} from "../shared/quotes.ts";
import {
  CreateAreaSchema,
  CreateCategorySchema,
  CreateProductSchema,
  OwnerMediaUploadKindSchema,
  UpdateAreaSchema,
  UpdateCategorySchema,
  UpdateProductSchema,
} from "../shared/catalog.ts";
import { getPlanLimits } from "../shared/plans.ts";
import { requireAdmin, requireAuth, type AppEnv } from "./auth/guards.ts";
import { AuthConfigError, createAuth, type WorkerBindings } from "./auth/index.ts";
import { getAdminUserCounts } from "./db/admins.ts";
import {
  BakeryConflictError,
  BakeryForbiddenError,
  createPendingBakery,
  findBakeryByOwnerId,
  findPublicBakeryBySlug,
  findPublicMediaForSlug,
  findPublicProductBySlugAndId,
  getAdminBakeryCounts,
  listBakeriesForAdmin,
  listPublicBakeries,
  listPublicProductsBySlug,
  updateBakeryByAdmin,
  updateOwnerStore,
} from "./db/bakeries.ts";
import {
  CatalogNotFoundError,
  CatalogValidationError,
  countActiveProducts,
  createAreaForBakery,
  createCategoryForBakery,
  createProductForBakery,
  listAreasForBakery,
  listCategoriesForBakery,
  listProductsForBakery,
  updateAreaForBakery,
  updateCategoryForBakery,
  updateProductForBakery,
} from "./db/catalog.ts";
import { findMediaByIdForBakery, listMediaForBakery } from "./db/media.ts";
import {
  CheckoutNotFoundError,
  createGuestOrder,
  getOwnerOrderDetail,
  getPrivateOrderTracking,
  listOwnerOrders,
  transitionOwnerOrderStatus,
} from "./db/orders.ts";
import {
  listOwnerPayments,
  recordOwnerCashPayment,
  reviewOwnerPayment,
  submitGuestPaymentProof,
} from "./db/payments.ts";
import { getOwnerReports } from "./db/reports.ts";
import {
  createCustomRequest,
  decidePrivateRequest,
  getPrivateRequestDetail,
  listOwnerRequests,
  quoteOwnerRequest,
  rejectOwnerRequest,
} from "./db/quotes.ts";
import {
  MediaNotFoundOrForeignError,
  MediaValidationError,
  removeOwnerMedia,
  streamAuthorizedMedia,
  uploadOwnerMedia,
} from "./services/media.ts";

const HealthResponseSchema = z.object({
  ok: z.literal(true),
  service: z.literal("bakeflow"),
  phase: z.literal("04-catalog"),
  environment: z.string().min(1),
});

export type HealthPayload = z.infer<typeof HealthResponseSchema>;

class MalformedJsonError extends Error {
  constructor() {
    super("Request body must be valid JSON.");
    this.name = "MalformedJsonError";
  }
}

class ValidationFailureError extends Error {
  readonly fields: Record<string, string>;

  constructor(message: string, fields: Record<string, string>) {
    super(message);
    this.name = "ValidationFailureError";
    this.fields = fields;
  }
}

async function parseBody<T>(c: Context<AppEnv>, schema: ZodSchema<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new MalformedJsonError();
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
      if (!fields[key]) {
        fields[key] = issue.message;
      }
    }
    throw new ValidationFailureError("Please fix the highlighted fields.", fields);
  }

  return parsed.data;
}

async function requireOwnerBakery(c: Context<AppEnv>): Promise<OwnerBakeryRecord> {
  const actor = c.get("actor")!;
  const bakery = await findBakeryByOwnerId(c.env.DB, actor.user.id);
  if (!bakery) {
    throw new CatalogNotFoundError("No bakery found for this account.");
  }
  return bakery;
}

export function createApp() {
  const app = new Hono<AppEnv>();

  app.get("/api/health", (c) => {
    const environment = c.env?.ENVIRONMENT ?? "local";
    const data = HealthResponseSchema.parse({
      ok: true,
      service: "bakeflow",
      phase: "04-catalog",
      environment,
    });

    return c.json({ data }, 200);
  });

  app.all("/api/auth/*", (c) => {
    const auth = createAuth(c.env);
    return auth.handler(c.req.raw);
  });

  app.get("/api/me", requireAuth, async (c) => {
    const actor = c.get("actor")!;
    const bakery = await findBakeryByOwnerId(c.env.DB, actor.user.id);
    c.header("Cache-Control", "no-store");
    return c.json(
      {
        data: {
          user: actor.user,
          role: actor.role,
          bakery,
        },
      },
      200
    );
  });

  app.post("/api/bakery", requireAuth, async (c) => {
    const actor = c.get("actor")!;
    const input = await parseBody(c, CreateBakerySchema);
    const bakery = await createPendingBakery(c.env.DB, actor.user.id, input);
    c.header("Cache-Control", "no-store");
    return c.json({ data: bakery }, 201);
  });

  app.get("/api/owner/dashboard", requireAuth, async (c) => {
    const actor = c.get("actor")!;
    const bakery = await findBakeryByOwnerId(c.env.DB, actor.user.id);
    const activeProductCount = bakery
      ? await countActiveProducts(c.env.DB, bakery.id)
      : 0;
    c.header("Cache-Control", "no-store");
    return c.json(
      {
        data: {
          owner: actor.user,
          role: actor.role,
          bakery,
          activeProductCount,
          planLimits: bakery ? getPlanLimits(bakery.plan) : null,
          phaseNote: bakery
            ? "Manage store profile, menu catalog, delivery areas, and media uploads."
            : "Complete bakery setup to submit your shop slug for admin approval.",
        },
      },
      200
    );
  });

  app.get("/api/owner/store", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    c.header("Cache-Control", "no-store");
    return c.json({ data: bakery }, 200);
  });

  app.patch("/api/owner/store", requireAuth, async (c) => {
    const actor = c.get("actor")!;
    const input = await parseBody(c, UpdateOwnerStoreSchema);
    const updated = await updateOwnerStore(c.env.DB, actor.user.id, input);
    c.header("Cache-Control", "no-store");
    if (!updated) {
      throw new CatalogNotFoundError("No bakery found for this account.");
    }

    return c.json({ data: updated }, 200);
  });

  // Owner categories
  app.get("/api/owner/categories", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const categories = await listCategoriesForBakery(c.env.DB, bakery.id);
    c.header("Cache-Control", "no-store");
    return c.json({ data: categories }, 200);
  });

  app.post("/api/owner/categories", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const input = await parseBody(c, CreateCategorySchema);
    const category = await createCategoryForBakery(c.env.DB, bakery, input);
    c.header("Cache-Control", "no-store");
    return c.json({ data: category }, 201);
  });

  app.patch("/api/owner/categories/:id", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const input = await parseBody(c, UpdateCategorySchema);
    const updated = await updateCategoryForBakery(
      c.env.DB,
      bakery,
      c.req.param("id"),
      input
    );
    c.header("Cache-Control", "no-store");
    if (!updated) {
      throw new CatalogNotFoundError("Category not found.");
    }
    return c.json({ data: updated }, 200);
  });

  // Owner delivery areas
  app.get("/api/owner/areas", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const areas = await listAreasForBakery(c.env.DB, bakery.id);
    c.header("Cache-Control", "no-store");
    return c.json({ data: areas }, 200);
  });

  app.post("/api/owner/areas", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const input = await parseBody(c, CreateAreaSchema);
    const area = await createAreaForBakery(c.env.DB, bakery, input);
    c.header("Cache-Control", "no-store");
    return c.json({ data: area }, 201);
  });

  app.patch("/api/owner/areas/:id", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const input = await parseBody(c, UpdateAreaSchema);
    const updated = await updateAreaForBakery(c.env.DB, bakery, c.req.param("id"), input);
    c.header("Cache-Control", "no-store");
    if (!updated) {
      throw new CatalogNotFoundError("Delivery area not found.");
    }
    return c.json({ data: updated }, 200);
  });

  // Owner products & variants
  app.get("/api/owner/products", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const products = await listProductsForBakery(c.env.DB, bakery.id);
    c.header("Cache-Control", "no-store");
    return c.json({ data: products }, 200);
  });

  app.post("/api/owner/products", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const input = await parseBody(c, CreateProductSchema);
    const product = await createProductForBakery(c.env.DB, bakery, input);
    c.header("Cache-Control", "no-store");
    return c.json({ data: product }, 201);
  });

  app.patch("/api/owner/products/:id", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const input = await parseBody(c, UpdateProductSchema);
    const updated = await updateProductForBakery(
      c.env.DB,
      bakery,
      c.req.param("id"),
      input
    );
    c.header("Cache-Control", "no-store");
    if (!updated) {
      throw new CatalogNotFoundError("Product not found.");
    }
    return c.json({ data: updated }, 200);
  });

  // Owner R2 media uploads & authorized streaming
  app.get("/api/owner/media", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const rawKind = c.req.query("kind");
    let kindFilter: z.infer<typeof OwnerMediaUploadKindSchema> | undefined;
    if (rawKind) {
      const parsed = OwnerMediaUploadKindSchema.safeParse(rawKind);
      if (!parsed.success) {
        throw new ValidationFailureError("Invalid media kind filter.", {
          kind: "Kind must be logo, banner, product, or gallery.",
        });
      }
      kindFilter = parsed.data;
    }

    const items = await listMediaForBakery(c.env.DB, bakery.id, kindFilter);
    c.header("Cache-Control", "no-store");
    return c.json({ data: items }, 200);
  });

  app.post("/api/owner/media", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    let formData: FormData;
    try {
      formData = await c.req.formData();
    } catch {
      throw new ValidationFailureError("Multipart form data is required.", {
        file: "Upload a valid multipart image form.",
      });
    }

    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      throw new ValidationFailureError("Please attach an image file.", {
        file: "Image file is required.",
      });
    }

    const rawKind = String(formData.get("kind") ?? "").trim();
    const caption = String(formData.get("caption") ?? "");
    const record = await uploadOwnerMedia(c.env, bakery, {
      file: fileEntry,
      rawKind,
      caption,
    });

    c.header("Cache-Control", "no-store");
    return c.json({ data: record }, 201);
  });

  app.get("/api/owner/media/:id", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const media = await findMediaByIdForBakery(c.env.DB, bakery.id, c.req.param("id"));
    if (!media) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Media file not found for this bakery.",
          },
        },
        404
      );
    }

    return streamAuthorizedMedia(c.env, media, "private, no-store");
  });

  app.delete("/api/owner/media/:id", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const removed = await removeOwnerMedia(c.env, bakery, c.req.param("id"));
    c.header("Cache-Control", "no-store");
    if (!removed) {
      throw new CatalogNotFoundError("Media file not found.");
    }
    return c.json({ data: { deleted: true } }, 200);
  });

  // Owner order queue & status transitions
  app.get("/api/owner/orders", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const status = c.req.query("status");
    const serviceDate = c.req.query("serviceDate");
    const orders = await listOwnerOrders(c.env.DB, bakery.id, { status, serviceDate });
    c.header("Cache-Control", "no-store");
    return c.json({ data: orders }, 200);
  });

  app.get("/api/owner/orders/:id", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const order = await getOwnerOrderDetail(c.env.DB, bakery.id, c.req.param("id"));
    c.header("Cache-Control", "no-store");
    if (!order) {
      throw new CatalogNotFoundError("Order not found.");
    }
    return c.json({ data: order }, 200);
  });

  app.patch("/api/owner/orders/:id/status", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const input = await parseBody(c, UpdateOrderStatusSchema);
    const updated = await transitionOwnerOrderStatus(
      c.env.DB,
      bakery,
      c.req.param("id"),
      input.status
    );
    c.header("Cache-Control", "no-store");
    if (!updated) {
      throw new CatalogNotFoundError("Order not found.");
    }
    return c.json({ data: updated }, 200);
  });

  // Private customer order tracking (bearer credential from URL fragment)
  app.get("/api/track", async (c) => {
    const authHeader = c.req.header("Authorization") ?? "";
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim() ?? "";
    c.header("Cache-Control", "private, no-store");

    if (!token) {
      return c.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "A valid tracking link credential is required.",
          },
        },
        401
      );
    }

    const tracking = await getPrivateOrderTracking(c.env.DB, token);
    if (!tracking) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Tracking link is invalid or does not match an order.",
          },
        },
        404
      );
    }

    return c.json({ data: tracking }, 200);
  });

  // Guest payment proof upload (bearer credential + Idempotency-Key)
  app.post("/api/track/proofs", async (c) => {
    const authHeader = c.req.header("Authorization") ?? "";
    const token = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";
    c.header("Cache-Control", "private, no-store");

    if (!token) {
      return c.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "A valid tracking link credential is required.",
          },
        },
        401
      );
    }

    const idempotencyKey = c.req.header("Idempotency-Key")?.trim() ?? "";
    if (idempotencyKey.length < 16) {
      throw new ValidationFailureError("Idempotency-Key header is required.", {
        idempotencyKey: "Provide a random Idempotency-Key header (at least 16 characters).",
      });
    }

    let formData: FormData;
    try {
      formData = await c.req.formData();
    } catch {
      throw new ValidationFailureError("Multipart form data is required.", {
        file: "Upload a valid multipart payment proof form.",
      });
    }

    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      throw new ValidationFailureError("Please attach a payment proof image.", {
        file: "Proof image file is required.",
      });
    }

    const parsed = SubmitPaymentProofSchema.safeParse({
      method: String(formData.get("method") ?? "").trim(),
      amount: Number(formData.get("amount") ?? 0),
    });
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
        if (!fields[key]) fields[key] = issue.message;
      }
      throw new ValidationFailureError("Please fix the highlighted fields.", fields);
    }

    const created = await submitGuestPaymentProof(c.env, token, idempotencyKey, {
      method: parsed.data.method,
      amount: parsed.data.amount,
      file: fileEntry,
    });
    if (!created) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Tracking link is invalid or does not match an order.",
          },
        },
        404
      );
    }

    return c.json({ data: created }, 201);
  });

  // Owner payments & cash collection
  app.get("/api/owner/payments", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const payments = await listOwnerPayments(c.env.DB, bakery.id, c.req.query("status"));
    c.header("Cache-Control", "no-store");
    return c.json({ data: payments }, 200);
  });

  app.patch("/api/owner/payments/:id", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const input = await parseBody(c, ReviewPaymentSchema);
    const updated = await reviewOwnerPayment(
      c.env.DB,
      bakery,
      c.req.param("id"),
      input.action
    );
    c.header("Cache-Control", "no-store");
    if (!updated) {
      throw new CatalogNotFoundError("Payment entry not found.");
    }
    return c.json({ data: updated }, 200);
  });

  app.post("/api/owner/orders/:id/cash", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const input = await parseBody(c, RecordCashPaymentSchema);
    const payment = await recordOwnerCashPayment(
      c.env.DB,
      bakery,
      c.req.param("id"),
      input.amount
    );
    c.header("Cache-Control", "no-store");
    return c.json({ data: payment }, 201);
  });

  app.get("/api/owner/reports", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const report = await getOwnerReports(c.env.DB, bakery);
    c.header("Cache-Control", "no-store");
    return c.json({ data: report }, 200);
  });

  // Owner custom requests & quotes
  app.get("/api/owner/requests", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const requests = await listOwnerRequests(c.env.DB, bakery.id);
    c.header("Cache-Control", "no-store");
    return c.json({ data: requests }, 200);
  });

  app.post("/api/owner/requests/:id/quote", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const input = await parseBody(c, CreateQuoteSchema);
    const updated = await quoteOwnerRequest(c.env.DB, bakery, c.req.param("id"), input);
    c.header("Cache-Control", "no-store");
    if (!updated) {
      throw new CatalogNotFoundError("Custom request not found.");
    }
    return c.json({ data: updated }, 201);
  });

  app.patch("/api/owner/requests/:id", requireAuth, async (c) => {
    const bakery = await requireOwnerBakery(c);
    const updated = await rejectOwnerRequest(c.env.DB, bakery, c.req.param("id"));
    c.header("Cache-Control", "no-store");
    if (!updated) {
      throw new CatalogNotFoundError("Custom request not found.");
    }
    return c.json({ data: updated }, 200);
  });

  // Guest custom request submission (multipart brief + optional private photo)
  app.post("/api/stores/:slug/requests", async (c) => {
    let formData: FormData;
    try {
      formData = await c.req.formData();
    } catch {
      throw new ValidationFailureError("Multipart form data is required.", {
        _form: "Submit a valid multipart custom request form.",
      });
    }

    const rawPayload = {
      guestName: String(formData.get("guestName") ?? ""),
      phone: String(formData.get("phone") ?? ""),
      occasion: String(formData.get("occasion") ?? ""),
      weight: String(formData.get("weight") ?? ""),
      flavor: String(formData.get("flavor") ?? ""),
      shape: String(formData.get("shape") ?? ""),
      frosting: String(formData.get("frosting") ?? ""),
      message: String(formData.get("message") ?? ""),
      budget: Number(formData.get("budget") ?? 0),
      notes: String(formData.get("notes") ?? ""),
      serviceDate: String(formData.get("serviceDate") ?? ""),
      slot: String(formData.get("slot") ?? ""),
      mode: String(formData.get("mode") ?? ""),
      areaId: formData.get("areaId") ? String(formData.get("areaId")) : undefined,
      address: formData.get("address") ? String(formData.get("address")) : undefined,
    };

    const parsed = CreateCustomRequestSchema.safeParse(rawPayload);
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
        if (!fields[key]) fields[key] = issue.message;
      }
      throw new ValidationFailureError("Please fix the highlighted fields.", fields);
    }

    const photoEntry = formData.get("photo");
    const photoFile = photoEntry instanceof File ? photoEntry : null;
    const result = await createCustomRequest(
      c.env,
      c.req.param("slug"),
      parsed.data,
      photoFile
    );
    c.header("Cache-Control", "no-store");
    return c.json({ data: result }, 201);
  });

  // Private guest request & quote review / decision
  app.get("/api/request", async (c) => {
    const authHeader = c.req.header("Authorization") ?? "";
    const token = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";
    c.header("Cache-Control", "private, no-store");
    if (!token) {
      return c.json(
        { error: { code: "UNAUTHORIZED", message: "Request credential required." } },
        401
      );
    }

    const detail = await getPrivateRequestDetail(c.env, token);
    if (!detail) {
      return c.json(
        { error: { code: "NOT_FOUND", message: "Invalid or unknown request link." } },
        404
      );
    }

    return c.json({ data: detail }, 200);
  });

  app.post("/api/request/decision", async (c) => {
    const authHeader = c.req.header("Authorization") ?? "";
    const token = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";
    c.header("Cache-Control", "private, no-store");
    if (!token) {
      return c.json(
        { error: { code: "UNAUTHORIZED", message: "Request credential required." } },
        401
      );
    }

    const input = await parseBody(c, RequestDecisionSchema);
    const result = await decidePrivateRequest(c.env, token, input);
    if (!result) {
      return c.json(
        { error: { code: "NOT_FOUND", message: "Invalid or unknown request link." } },
        404
      );
    }

    return c.json({ data: result }, 200);
  });

  // Admin routes
  app.get("/api/admin/summary", requireAdmin, async (c) => {
    const [userCounts, bakeryCounts] = await Promise.all([
      getAdminUserCounts(c.env.DB),
      getAdminBakeryCounts(c.env.DB),
    ]);
    c.header("Cache-Control", "no-store");
    return c.json(
      {
        data: {
          usersCount: userCounts.usersCount,
          adminsCount: userCounts.adminsCount,
          bakeriesCount: bakeryCounts.bakeriesCount,
          pendingCount: bakeryCounts.pendingCount,
          approvedCount: bakeryCounts.approvedCount,
          rejectedCount: bakeryCounts.rejectedCount,
          suspendedCount: bakeryCounts.suspendedCount,
          phase: "04-catalog",
        },
      },
      200
    );
  });

  app.get("/api/admin/bakeries", requireAdmin, async (c) => {
    const status = c.req.query("status");
    const q = c.req.query("q");
    const bakeries = await listBakeriesForAdmin(c.env.DB, { status, q });
    c.header("Cache-Control", "no-store");
    return c.json({ data: bakeries }, 200);
  });

  app.patch("/api/admin/bakeries/:id", requireAdmin, async (c) => {
    const bakeryId = c.req.param("id");
    const input = await parseBody(c, AdminUpdateBakerySchema);
    const updated = await updateBakeryByAdmin(c.env.DB, bakeryId, input);
    c.header("Cache-Control", "no-store");
    if (!updated) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Bakery not found.",
          },
        },
        404
      );
    }

    return c.json({ data: updated }, 200);
  });

  // Public storefront endpoints
  app.get("/api/stores", async (c) => {
    const stores = await listPublicBakeries(c.env.DB);
    return c.json({ data: stores }, 200);
  });

  app.get("/api/stores/:slug", async (c) => {
    const store = await findPublicBakeryBySlug(c.env.DB, c.req.param("slug"));
    if (!store) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Store not found or not currently published.",
          },
        },
        404
      );
    }

    return c.json({ data: store }, 200);
  });

  app.get("/api/stores/:slug/products", async (c) => {
    const categoryId = c.req.query("categoryId") || undefined;
    const products = await listPublicProductsBySlug(
      c.env.DB,
      c.req.param("slug"),
      categoryId
    );
    if (!products) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Store not found or not currently published.",
          },
        },
        404
      );
    }

    return c.json({ data: products }, 200);
  });

  app.get("/api/stores/:slug/products/:id", async (c) => {
    const product = await findPublicProductBySlugAndId(
      c.env.DB,
      c.req.param("slug"),
      c.req.param("id")
    );
    if (!product) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Product not found.",
          },
        },
        404
      );
    }

    return c.json({ data: product }, 200);
  });

  app.get("/api/stores/:slug/images/:id", async (c) => {
    const media = await findPublicMediaForSlug(
      c.env.DB,
      c.req.param("slug"),
      c.req.param("id")
    );
    if (!media) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Image not found.",
          },
        },
        404
      );
    }

    return streamAuthorizedMedia(c.env, media, "public, max-age=300");
  });

  app.post("/api/stores/:slug/orders", async (c) => {
    const idempotencyKey = c.req.header("Idempotency-Key")?.trim() ?? "";
    if (idempotencyKey.length < 16) {
      throw new ValidationFailureError("Idempotency-Key header is required.", {
        idempotencyKey: "Provide a random Idempotency-Key header (at least 16 characters).",
      });
    }

    const input = await parseBody(c, CheckoutRequestSchema);
    const { result, replayed } = await createGuestOrder(
      c.env,
      c.req.param("slug"),
      idempotencyKey,
      input
    );
    c.header("Cache-Control", "no-store");
    return c.json({ data: result }, replayed ? 200 : 201);
  });

  app.all("/api/*", (c) => {
    return c.json(
      {
        error: {
          code: "NOT_FOUND",
          message: `API route ${c.req.method} ${c.req.path} was not found.`,
        },
      },
      404
    );
  });

  app.onError((err, c) => {
    if (err instanceof MalformedJsonError) {
      return c.json(
        {
          error: {
            code: "MALFORMED_JSON",
            message: err.message,
          },
        },
        400
      );
    }

    if (err instanceof ValidationFailureError || err instanceof CatalogValidationError) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: err.message,
            ...(err.fields ? { fields: err.fields } : {}),
          },
        },
        422
      );
    }

    if (err instanceof MediaValidationError) {
      return c.json(
        {
          error: {
            code: err.code,
            message: err.message,
          },
        },
        err.status
      );
    }

    if (
      err instanceof MediaNotFoundOrForeignError ||
      err instanceof CatalogNotFoundError ||
      err instanceof CheckoutNotFoundError
    ) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: err.message,
          },
        },
        404
      );
    }

    if (err instanceof BakeryConflictError) {
      return c.json(
        {
          error: {
            code: err.code,
            message: err.message,
            ...(err.fields ? { fields: err.fields } : {}),
          },
        },
        409
      );
    }

    if (err instanceof BakeryForbiddenError) {
      return c.json(
        {
          error: {
            code: err.code,
            message: err.message,
          },
        },
        403
      );
    }

    if (err instanceof AuthConfigError) {
      return c.json(
        {
          error: {
            code: "CONFIG_ERROR",
            message: err.message,
          },
        },
        500
      );
    }

    return c.json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: "An unexpected server error occurred.",
        },
      },
      500
    );
  });

  return app;
}

const app = createApp();

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<WorkerBindings>;
