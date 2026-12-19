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
  adminApproveSubscriptionPayment,
  adminRejectSubscriptionPayment,
  attachSubscriptionProof,
  cancelOwnerSubscription,
  createDemoSubscriptionPayment,
  createSubscriptionPayment,
  getSubscriptionPaymentProofKey,
  handleSubscriptionRenewalWebhook,
  listAllSubscriptionPaymentsForAdmin,
  listBakerySubscriptionPayments,
  recordPayfastWebhookResult,
} from "./db/subscriptions.ts";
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

  app.use("/api/owner/*", requireAuth, async (c, next) => {
    const path = c.req.path;
    if (
      path === "/api/owner/dashboard" ||
      path.startsWith("/api/owner/subscription/")
    ) {
      await next();
      return;
    }
    const actor = c.get("actor");
    if (!actor) {
      await next();
      return;
    }
    const bakery = await findBakeryByOwnerId(c.env.DB, actor.user.id);
    if (bakery && bakery.status !== "approved") {
      if (path === "/api/owner/store" && bakery.status === "rejected" && c.req.method === "PATCH") {
        await next();
        return;
      }
      return c.json(
        {
          ok: false,
          error: {
            code: "BAKERY_NOT_APPROVED",
            message: "Your bakery is awaiting admin approval before management access is unlocked.",
          },
        },
        403
      );
    }
    await next();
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
    let effectiveInput = input;
    if (input.action === "approve" && !input.plan) {
      const paid = await c.env.DB
        .prepare(
          `SELECT id, plan FROM subscription_payments
           WHERE bakery_id = ? AND status = 'successful'
           ORDER BY created_at DESC LIMIT 1`
        )
        .bind(bakeryId)
        .first<{ id: string; plan: "pro" | "premium" }>();
      if (paid) {
        effectiveInput = { ...input, plan: paid.plan };
        await c.env.DB
          .prepare(
            `UPDATE subscription_payments
             SET admin_status = 'approved', reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
             WHERE id = ? AND admin_status = 'pending'`
          )
          .bind(paid.id)
          .run();
      }
    }
    const updated = await updateBakeryByAdmin(c.env.DB, bakeryId, effectiveInput);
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

  app.get("/api/owner/subscription/payments", requireAuth, async (c) => {
    const actor = c.get("actor")!;
    const bakery = await findBakeryByOwnerId(c.env.DB, actor.user.id);
    if (!bakery) {
      return c.json({ ok: false, error: { code: "NOT_FOUND", message: "Bakery not found." } }, 404);
    }
    const payments = await listBakerySubscriptionPayments(c.env.DB, bakery.id);
    return c.json({ ok: true, data: { payments } });
  });

  app.post("/api/owner/subscription/proof", requireAuth, async (c) => {
    const actor = c.get("actor")!;
    const bakery = await findBakeryByOwnerId(c.env.DB, actor.user.id);
    if (!bakery) {
      return c.json({ ok: false, error: { code: "NOT_FOUND", message: "Bakery not found." } }, 404);
    }
    const form = await c.req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) {
      return c.json({ ok: false, error: { code: "MISSING_FILE", message: "Upload a receipt image or PDF." } }, 400);
    }
    if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type)) {
      return c.json({ ok: false, error: { code: "INVALID_TYPE", message: "Only JPEG, PNG, WebP, or PDF receipts are allowed." } }, 422);
    }
    if (file.size <= 0 || file.size > 3 * 1024 * 1024) {
      return c.json({ ok: false, error: { code: "FILE_TOO_LARGE", message: "Receipt must be 3 MiB or smaller." } }, 413);
    }
    const key = `subscription-proofs/${bakery.id}/${crypto.randomUUID()}`;
    await c.env.MEDIA.put(key, await file.arrayBuffer(), {
      httpMetadata: { contentType: file.type },
    });
    const attached = await attachSubscriptionProof(c.env.DB, { bakeryId: bakery.id, proofKey: key });
    if (!attached) {
      return c.json({ ok: false, error: { code: "NOT_FOUND", message: "No subscription payment record found." } }, 404);
    }
    return c.json({ ok: true, data: { proofMediaId: key } }, 201);
  });

  app.get("/api/admin/subscription-payments/:id/proof", requireAdmin, async (c) => {
    const paymentId = c.req.param("id");
    const key = await getSubscriptionPaymentProofKey(c.env.DB, paymentId);
    if (!key) {
      return c.json({ ok: false, error: { code: "NOT_FOUND", message: "Payment proof not found." } }, 404);
    }
    const obj = await c.env.MEDIA.get(key);
    if (!obj) {
      return c.json({ ok: false, error: { code: "NOT_FOUND", message: "Stored receipt not found." } }, 404);
    }
    const headers = new Headers();
    if (obj.httpMetadata?.contentType) {
      headers.set("Content-Type", obj.httpMetadata.contentType);
    }
    headers.set("Cache-Control", "private, no-store");
    return new Response(obj.body, { status: 200, headers });
  });

  app.post("/api/owner/subscription/cancel", requireAuth, async (c) => {
    const actor = c.get("actor")!;
    const bakery = await findBakeryByOwnerId(c.env.DB, actor.user.id);
    if (!bakery) {
      return c.json({ ok: false, error: { code: "NOT_FOUND", message: "Bakery not found." } }, 404);
    }
    await cancelOwnerSubscription(c.env.DB, bakery.id);
    return c.json({ ok: true, data: { subscriptionStatus: "cancelled" } });
  });

  app.post("/api/owner/subscription/demo-checkout", requireAuth, async (c) => {
    const actor = c.get("actor")!;
    const bakery = await findBakeryByOwnerId(c.env.DB, actor.user.id);
    if (!bakery) {
      return c.json({ ok: false, error: { code: "NOT_FOUND", message: "Bakery not found." } }, 404);
    }
    const body = await c.req
      .json<{ plan?: string; outcome?: string }>()
      .catch(() => ({ plan: undefined, outcome: undefined }));
    const plan = body.plan === "pro" || body.plan === "premium" ? body.plan : null;
    if (!plan) {
      return c.json({ ok: false, error: { code: "INVALID_PLAN", message: "Select pro or premium." } }, 400);
    }
    const status = body.outcome === "failed" ? "failed" : "successful";
    const amount = plan === "pro" ? 1500 : 3500;
    const id = crypto.randomUUID();
    const basketId = `BF-DEMO-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const transactionId = `DEMO-TXN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    await createDemoSubscriptionPayment(c.env.DB, {
      id,
      bakeryId: bakery.id,
      plan,
      amount,
      basketId,
      transactionId,
      status,
    });
    return c.json({
      ok: true,
      data: {
        paymentId: id,
        basketId,
        transactionId,
        plan,
        amount,
        currency: "PKR",
        status,
        gateway: "demo",
      },
    });
  });

  app.post("/api/owner/subscription/checkout", requireAuth, async (c) => {
    const actor = c.get("actor")!;
    const bakery = await findBakeryByOwnerId(c.env.DB, actor.user.id);
    if (!bakery) {
      return c.json({ ok: false, error: { code: "NOT_FOUND", message: "Bakery not found." } }, 404);
    }
    const merchantId = c.env.PAYFAST_MERCHANT_ID;
    const securedKey = c.env.PAYFAST_SECURED_KEY;
    if (!merchantId || !securedKey) {
      return c.json(
        {
          ok: false,
          error: {
            code: "GATEWAY_NOT_CONFIGURED",
            message: "PayFast Pakistan credentials (PAYFAST_MERCHANT_ID, PAYFAST_SECURED_KEY) are not configured.",
          },
        },
        503
      );
    }
    const body = await c.req.json<{ plan?: string }>().catch(() => ({ plan: undefined }));
    const plan = body.plan === "pro" || body.plan === "premium" ? body.plan : null;
    if (!plan) {
      return c.json({ ok: false, error: { code: "INVALID_PLAN", message: "Select pro or premium." } }, 400);
    }
    const amount = plan === "pro" ? 1500 : 3500;
    const id = crypto.randomUUID();
    const basketId = `BF-SUB-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    await createSubscriptionPayment(c.env.DB, {
      id,
      bakeryId: bakery.id,
      plan,
      amount,
      basketId,
    });
    const isSandbox = c.env.PAYFAST_SANDBOX !== "false";
    const gatewayUrl = isSandbox
      ? "https://ipguat.apps.net.pk/Ecommerce/api/Transaction/PostTransaction"
      : "https://ipg1.apps.net.pk/Ecommerce/api/Transaction/PostTransaction";
    const origin = c.env.BETTER_AUTH_URL.replace(/\/$/, "");
    const sigBytes = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`${merchantId}|${basketId}|${amount}|PKR|${securedKey}`)
    );
    const signature = Array.from(new Uint8Array(sigBytes))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return c.json({
      ok: true,
      data: {
        paymentId: id,
        basketId,
        plan,
        amount,
        currency: "PKR",
        gatewayUrl,
        merchantId,
        fields: {
          MERCHANT_ID: merchantId,
          MERCHANT_NAME: "BakeFlow",
          BASKET_ID: basketId,
          TXNAMT: String(amount),
          CURRENCY_CODE: "PKR",
          ORDER_DATE: new Date().toISOString().slice(0, 10),
          SUCCESS_URL: `${origin}/setup?payment=returned&basket_id=${encodeURIComponent(basketId)}`,
          FAILURE_URL: `${origin}/setup?payment=failed&basket_id=${encodeURIComponent(basketId)}`,
          CHECKOUT_URL: `${origin}/api/webhooks/payfast`,
          PROCCODE: "00",
          TRAN_TYPE: "ECOMM_PURCHASE",
          SIGNATURE: signature,
        },
      },
    });
  });

  app.post("/api/webhooks/subscription-renewal", async (c) => {
    const secret = c.env.PAYFAST_SECURED_KEY;
    if (!secret) {
      return c.json({ ok: false, error: { code: "GATEWAY_NOT_CONFIGURED", message: "Recurring billing credentials not configured." } }, 503);
    }
    const sig = c.req.header("x-webhook-secret");
    if (sig !== secret) {
      return c.json({ ok: false, error: { code: "INVALID_SIGNATURE", message: "Invalid webhook signature." } }, 403);
    }
    const body = await c.req.json<{
      bakeryId?: string;
      transactionId?: string;
      plan?: "pro" | "premium";
      amount?: number;
      outcome?: "successful" | "failed";
    }>().catch(() => null);
    if (!body?.bakeryId || !body?.transactionId || !body?.plan || !body?.amount || !body?.outcome) {
      return c.json({ ok: false, error: { code: "INVALID_PAYLOAD", message: "Missing renewal fields." } }, 400);
    }
    const result = await handleSubscriptionRenewalWebhook(c.env.DB, {
      bakeryId: body.bakeryId,
      transactionId: body.transactionId,
      plan: body.plan,
      amount: body.amount,
      outcome: body.outcome,
    });
    if (!result.ok) {
      return c.json({ ok: false, error: { code: result.code ?? "RENEWAL_REJECTED", message: "Renewal rejected." } }, result.code === "NOT_FOUND" ? 404 : 409);
    }
    return c.json({ ok: true, data: { alreadyProcessed: Boolean(result.alreadyProcessed) } });
  });

  app.post("/api/webhooks/payfast", async (c) => {
    const securedKey = c.env.PAYFAST_SECURED_KEY;
    if (!securedKey) {
      return c.json({ ok: false, error: { code: "GATEWAY_NOT_CONFIGURED", message: "Gateway not configured." } }, 503);
    }
    const payload = await c.req.json<{
      basket_id?: string;
      transaction_id?: string;
      err_code?: string;
      validation_hash?: string;
      merchant_id?: string;
      transaction_amount?: string | number;
      transaction_currency?: string;
    }>().catch(() => null);
    if (!payload?.basket_id || !payload?.transaction_id || !payload?.validation_hash) {
      return c.json({ ok: false, error: { code: "INVALID_PAYLOAD", message: "Missing PayFast callback fields." } }, 400);
    }
    if (payload.merchant_id && c.env.PAYFAST_MERCHANT_ID && payload.merchant_id !== c.env.PAYFAST_MERCHANT_ID) {
      return c.json({ ok: false, error: { code: "INVALID_MERCHANT", message: "Merchant ID mismatch." } }, 403);
    }
    const expectedBytes = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`${payload.basket_id}|${securedKey}|${payload.transaction_id}|${payload.err_code ?? ""}`)
    );
    const expectedHash = Array.from(new Uint8Array(expectedBytes))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    if (payload.validation_hash.toLowerCase() !== expectedHash) {
      return c.json({ ok: false, error: { code: "INVALID_SIGNATURE", message: "Invalid PayFast validation_hash." } }, 403);
    }
    const status = payload.err_code === "000" ? "successful" : payload.err_code === "999" ? "cancelled" : "failed";
    const parsedAmount = payload.transaction_amount !== undefined ? Number(payload.transaction_amount) : undefined;
    const result = await recordPayfastWebhookResult(c.env.DB, {
      basketId: payload.basket_id,
      transactionId: payload.transaction_id,
      status,
      amount: parsedAmount,
      currency: payload.transaction_currency,
    });
    if (!result.ok) {
      const code = result.code ?? "NOT_FOUND";
      return c.json({ ok: false, error: { code, message: "Subscription payment verification failed." } }, code === "NOT_FOUND" ? 404 : 400);
    }
    return c.json({ ok: true, data: { alreadyProcessed: Boolean(result.alreadyProcessed) } });
  });

  app.get("/api/admin/subscription-payments", requireAdmin, async (c) => {
    const payments = await listAllSubscriptionPaymentsForAdmin(c.env.DB);
    return c.json({ ok: true, data: { payments } });
  });

  app.post("/api/admin/subscription-payments/:id/approve", requireAdmin, async (c) => {
    const actor = c.get("actor")!;
    const paymentId = c.req.param("id");
    const result = await adminApproveSubscriptionPayment(c.env.DB, {
      paymentId,
      adminId: actor.user.id,
    });
    if (!result.ok) {
      const statusCode = result.code === "NOT_FOUND" ? 404 : 409;
      return c.json({ ok: false, error: { code: result.code ?? "APPROVAL_FAILED", message: result.message ?? "Could not approve payment." } }, statusCode);
    }
    return c.json({ ok: true, data: { approved: true, alreadyApproved: Boolean(result.alreadyApproved) } });
  });

  app.post("/api/admin/subscription-payments/:id/reject", requireAdmin, async (c) => {
    const actor = c.get("actor")!;
    const paymentId = c.req.param("id");
    const body = await c.req.json<{ reason?: string }>().catch(() => ({ reason: "" }));
    const reason = (body.reason ?? "").trim() || "Rejected by administrator.";
    const result = await adminRejectSubscriptionPayment(c.env.DB, {
      paymentId,
      adminId: actor.user.id,
      reason,
    });
    if (!result.ok) {
      const statusCode = result.code === "NOT_FOUND" ? 404 : 409;
      return c.json({ ok: false, error: { code: result.code ?? "REJECT_FAILED", message: result.message ?? "Could not reject payment." } }, statusCode);
    }
    return c.json({ ok: true, data: { rejected: true } });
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
