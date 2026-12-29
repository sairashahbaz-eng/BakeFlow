import { getStorageObject, putStorageObject } from "./services/storage.ts";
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
import {
  consumeEmailToken,
  createEmailToken,
  isValidEmail,
  sendBakeFlowEmail,
  sha256Hex,
} from "./lib/email.ts";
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

  app.post("/api/auth/forgot-password", async (c) => {
    const body = await c.req.json<{ email?: string }>().catch(() => null);
    const email = body?.email?.trim().toLowerCase() ?? "";
    if (!isValidEmail(email)) {
      return c.json({ ok: true, data: { message: "If an account exists for that email, a reset link has been sent." } });
    }
    const recent = await c.env.DB
      .prepare(
        `SELECT COUNT(*) AS cnt FROM email_tokens
         WHERE email = ? AND purpose = 'password_reset' AND created_at > datetime('now', '-5 minutes')`
      )
      .bind(email)
      .first<{ cnt: number }>();
    if ((recent?.cnt ?? 0) >= 3) {
      return c.json({ ok: true, data: { message: "If an account exists for that email, a reset link has been sent." } });
    }
    const userRow = await c.env.DB
      .prepare(`SELECT id, name, email FROM "user" WHERE LOWER(email) = ?`)
      .bind(email)
      .first<{ id: string; name: string; email: string }>();
    if (userRow) {
      const token = await createEmailToken(c.env.DB, {
        userId: userRow.id,
        email: userRow.email,
        purpose: "password_reset",
        ttlMinutes: 30,
      });
      const origin = (c.env.APP_BASE_URL || c.env.BETTER_AUTH_URL).replace(/\/$/, "");
      await sendBakeFlowEmail(c.env, {
        eventKey: `pwd-reset-${crypto.randomUUID()}`,
        to: userRow.email,
        role: "customer",
        subject: "Reset your BakeFlow password",
        greeting: `Hi ${userRow.name},`,
        heading: "Password Reset Request",
        bodyLines: [
          "We received a request to reset your BakeFlow password. This link expires in 30 minutes and can only be used once.",
        ],
        actionLabel: "Reset Password",
        actionUrl: `${origin}/reset-password#${token}`,
      });
    }
    return c.json({ ok: true, data: { message: "If an account exists for that email, a reset link has been sent." } });
  });

  app.post("/api/auth/reset-password", async (c) => {
    const body = await c.req.json<{ token?: string; password?: string }>().catch(() => null);
    const token = body?.token?.trim() ?? "";
    const password = body?.password ?? "";
    if (!token || password.length < 8) {
      return c.json({ ok: false, error: { code: "INVALID_INPUT", message: "Valid token and password (8+ chars) are required." } }, 400);
    }
    const consumed = await consumeEmailToken(c.env.DB, { rawToken: token, purpose: "password_reset" });
    if (!consumed.ok || !consumed.userId) {
      return c.json({ ok: false, error: { code: consumed.ok ? "INVALID_TOKEN" : consumed.code, message: "Reset link is invalid or expired." } }, 400);
    }
    const { hashPassword } = await import("better-auth/crypto");
    const hashed = await hashPassword(password);
    await c.env.DB.batch([
      c.env.DB
        .prepare(`UPDATE "account" SET password = ?, updatedAt = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE userId = ? AND providerId = 'credential'`)
        .bind(hashed, consumed.userId),
      c.env.DB.prepare(`DELETE FROM "session" WHERE userId = ?`).bind(consumed.userId),
    ]);
    return c.json({ ok: true, data: { reset: true } });
  });

  app.post("/api/auth/verify-email", async (c) => {
    const body = await c.req.json<{ token?: string }>().catch(() => null);
    const token = body?.token?.trim() ?? "";
    if (!token) {
      return c.json({ ok: false, error: { code: "INVALID_TOKEN", message: "Verification token is required." } }, 400);
    }
    const consumed = await consumeEmailToken(c.env.DB, { rawToken: token });
    if (!consumed.ok) {
      return c.json({ ok: false, error: { code: consumed.code, message: "Verification link is invalid or expired." } }, 400);
    }
    if (consumed.purpose === "account_verify" && consumed.userId) {
      await c.env.DB
        .prepare(`UPDATE "user" SET emailVerified = 1, updatedAt = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`)
        .bind(consumed.userId)
        .run();
      return c.json({ ok: true, data: { verified: true, purpose: "account_verify" } });
    }
    if (consumed.purpose === "business_verify" && consumed.bakeryId) {
      await c.env.DB
        .prepare(`UPDATE bakeries SET business_email_verified = 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND LOWER(business_email) = ?`)
        .bind(consumed.bakeryId, consumed.email)
        .run();
      return c.json({ ok: true, data: { verified: true, purpose: "business_verify" } });
    }
    return c.json({ ok: false, error: { code: "INVALID_TOKEN", message: "Invalid verification token." } }, 400);
  });

  app.post("/api/auth/resend-verification", requireAuth, async (c) => {
    const actor = c.get("actor")!;
    const token = await createEmailToken(c.env.DB, {
      userId: actor.user.id,
      email: actor.user.email,
      purpose: "account_verify",
      ttlMinutes: 1440,
    });
    const origin = c.env.BETTER_AUTH_URL.replace(/\/$/, "");
    await sendBakeFlowEmail(c.env, {
      eventKey: `acc-verify-${crypto.randomUUID()}`,
      to: actor.user.email,
      role: "customer",
      subject: "Verify your BakeFlow email",
      greeting: `Hi ${actor.user.name},`,
      heading: "Verify Your Email Address",
      bodyLines: ["Click the button below to verify your BakeFlow account email address."],
      actionLabel: "Verify Email",
      actionUrl: `${origin}/verify-email#${token}`,
    });
    return c.json({ ok: true, data: { sent: true } });
  });

  app.all("/api/auth/*", async (c) => {
    const auth = createAuth(c.env);
    const res = await auth.handler(c.req.raw);
    if (
      res.ok &&
      c.req.method === "POST" &&
      new URL(c.req.url).pathname === "/api/auth/sign-up/email" &&
      c.env.SUPER_ADMIN_EMAIL
    ) {
      const payload = await res.clone().json<{ user?: { id?: string; email?: string; name?: string } }>().catch(() => null);
      const userId = payload?.user?.id;
      const email = payload?.user?.email;
      const name = payload?.user?.name;
      if (userId && email) {
        await sendBakeFlowEmail(c.env, {
          eventKey: `admin-owner-reg-${userId}`,
          to: c.env.SUPER_ADMIN_EMAIL,
          role: "super_admin",
          subject: `New Bakery Owner Registered: ${name ?? email}`,
          greeting: "Hello Super Admin,",
          heading: "New Owner Registration",
          bodyLines: [`Owner: ${name ?? "N/A"}`, `Email: ${email}`, `User ID: ${userId}`],
        }).catch(() => {});
      }
    }
    return res;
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
    await sendBakeFlowEmail(c.env, {
      eventKey: `owner-welcome-${bakery.id}`,
      to: actor.user.email,
      role: "owner",
      bakeryId: bakery.id,
      subject: `Welcome to BakeFlow — ${bakery.name} application received`,
      greeting: `Hi ${actor.user.name},`,
      heading: "Bakery Application Received",
      bodyLines: [`Your bakery "${bakery.name}" has been registered and is pending subscription payment and admin approval.`],
    }).catch(() => {});
    if (c.env.SUPER_ADMIN_EMAIL) {
      await sendBakeFlowEmail(c.env, {
        eventKey: `admin-new-bakery-${bakery.id}`,
        to: c.env.SUPER_ADMIN_EMAIL,
        role: "super_admin",
        bakeryId: bakery.id,
        subject: `New Bakery Registered: ${bakery.name}`,
        greeting: "Hello Super Admin,",
        heading: "New Bakery Application",
        bodyLines: [`${bakery.name} (${bakery.city}) was registered by ${actor.user.email}.`],
      }).catch(() => {});
    }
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
    const countRow = await c.env.DB
      .prepare(`SELECT COUNT(*) AS cnt FROM products WHERE bakery_id = ? AND active = 1`)
      .bind(bakery.id)
      .first<{ cnt: number }>();
    const activeCount = Number(countRow?.cnt ?? 0);
    const planLimit = bakery.plan === "free" ? 5 : bakery.plan === "pro" ? 25 : 9999;
    if (activeCount >= planLimit - 1 && planLimit < 9999) {
      const ownerRow = await c.env.DB
        .prepare(`SELECT COALESCE(b.notification_email, u.email) AS owner_email FROM bakeries b JOIN "user" u ON u.id = b.owner_id WHERE b.id = ?`)
        .bind(bakery.id)
        .first<{ owner_email: string }>();
      if (ownerRow?.owner_email) {
        await sendBakeFlowEmail(c.env, {
          eventKey: `product-limit-${bakery.id}-${activeCount}`,
          to: ownerRow.owner_email,
          role: "owner",
          bakeryId: bakery.id,
          subject: `Product Limit Warning — ${bakery.name}`,
          greeting: `Hi ${bakery.name},`,
          heading: "Approaching Plan Product Limit",
          bodyLines: [`You now have ${activeCount} of ${planLimit} active products on your ${bakery.plan.toUpperCase()} plan.`],
        }).catch(() => {});
      }
    }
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
    const notifRow = await c.env.DB
      .prepare(
        `SELECT COALESCE(b.notification_email, u.email) AS owner_email
         FROM bakeries b JOIN "user" u ON u.id = b.owner_id WHERE b.id = ?`
      )
      .bind(bakery.id)
      .first<{ owner_email: string }>();
    if (notifRow?.owner_email) {
      await sendBakeFlowEmail(c.env, {
        eventKey: `order-status-${updated.id}-${input.status}`,
        to: notifRow.owner_email,
        role: "owner",
        bakeryId: bakery.id,
        subject: `Order ${updated.reference} is now ${input.status.toUpperCase()}`,
        greeting: `Hi ${bakery.name},`,
        heading: `Order Status Updated: ${input.status.toUpperCase()}`,
        bodyLines: [`Order ${updated.reference} transitioned to ${input.status}.`],
      }).catch(() => {});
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

    const orderMeta = await c.env.DB
      .prepare(
        `SELECT o.reference, o.guest_name, o.guest_email, b.id AS bakery_id, b.name AS bakery_name,
                COALESCE(b.notification_email, u.email) AS owner_email
         FROM orders o
         JOIN bakeries b ON b.id = o.bakery_id
         JOIN "user" u ON u.id = b.owner_id
         WHERE o.id = ?`
      )
      .bind(created.orderId)
      .first<{
        reference: string;
        guest_name: string;
        guest_email: string | null;
        bakery_id: string;
        bakery_name: string;
        owner_email: string;
      }>();
    if (orderMeta?.guest_email) {
      await sendBakeFlowEmail(c.env, {
        eventKey: `customer-proof-${created.id}`,
        to: orderMeta.guest_email,
        role: "customer",
        bakeryId: orderMeta.bakery_id,
        subject: `Payment Proof Received: ${orderMeta.reference}`,
        greeting: `Hi ${orderMeta.guest_name},`,
        heading: "Payment Proof Uploaded",
        bodyLines: [
          `We received your payment proof for order ${orderMeta.reference} (PKR ${created.amount}) at ${orderMeta.bakery_name}.`,
        ],
      }).catch(() => {});
    }
    if (orderMeta?.owner_email) {
      await sendBakeFlowEmail(c.env, {
        eventKey: `owner-proof-${created.id}`,
        to: orderMeta.owner_email,
        role: "owner",
        bakeryId: orderMeta.bakery_id,
        subject: `Customer Payment Proof: ${orderMeta.reference}`,
        greeting: `Hi ${orderMeta.bakery_name},`,
        heading: "Customer Uploaded Payment Proof",
        bodyLines: [`Order ${orderMeta.reference} has a new payment proof (PKR ${created.amount}) awaiting review.`],
      }).catch(() => {});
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
    const orderRow = await c.env.DB
      .prepare(`SELECT reference, guest_name, guest_email FROM orders WHERE id = ?`)
      .bind(updated.orderId)
      .first<{ reference: string; guest_name: string; guest_email: string | null }>();
    if (orderRow?.guest_email) {
      const approved = input.action === "verify";
      await sendBakeFlowEmail(c.env, {
        eventKey: `customer-payment-${updated.id}-${input.action}`,
        to: orderRow.guest_email,
        role: "customer",
        bakeryId: bakery.id,
        subject: `Payment ${approved ? "Approved" : "Rejected"}: ${orderRow.reference}`,
        greeting: `Hi ${orderRow.guest_name},`,
        heading: `Payment ${approved ? "Approved" : "Rejected"}`,
        bodyLines: [
          `Your payment of PKR ${updated.amount} for order ${orderRow.reference} at ${bakery.name} was ${approved ? "verified" : "rejected"}.`,
        ],
      }).catch(() => {});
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
    const reqRow = await c.env.DB
      .prepare(`SELECT guest_name, guest_email FROM requests WHERE id = ?`)
      .bind(c.req.param("id"))
      .first<{ guest_name: string; guest_email: string | null }>();
    if (reqRow?.guest_email) {
      const baseOrigin = (c.env.APP_BASE_URL?.trim() || c.env.BETTER_AUTH_URL?.trim() || new URL(c.req.url).origin).replace(/\/$/, "");
      await sendBakeFlowEmail(c.env, {
        eventKey: `customer-quote-${c.req.param("id")}`,
        to: reqRow.guest_email,
        role: "customer",
        bakeryId: bakery.id,
        subject: `Quotation Ready from ${bakery.name}`,
        greeting: `Hi ${reqRow.guest_name},`,
        heading: "Your Custom Cake Quotation",
        bodyLines: [
          `${bakery.name} has sent a quotation of PKR ${input.total} (Advance: PKR ${input.advance}).`,
          `Valid until: ${input.expiresAt}`,
        ],
        actionLabel: "Accept or Reject Quote",
        actionUrl: `${baseOrigin}/demos`,
      }).catch(() => {});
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
      guestEmail: String(formData.get("guestEmail") ?? ""),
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
    const baseOrigin = (c.env.APP_BASE_URL?.trim() || c.env.BETTER_AUTH_URL?.trim() || new URL(c.req.url).origin).replace(/\/$/, "");
    const ownerRow = await c.env.DB
      .prepare(
        `SELECT b.id, b.name, COALESCE(b.notification_email, u.email) AS owner_email
         FROM bakeries b JOIN "user" u ON u.id = b.owner_id WHERE b.slug = ?`
      )
      .bind(c.req.param("slug"))
      .first<{ id: string; name: string; owner_email: string }>();
    const reqRef = result.requestUrl.slice(-12);
    await sendBakeFlowEmail(c.env, {
      eventKey: `customer-custom-req-${reqRef}`,
      to: parsed.data.guestEmail.trim().toLowerCase(),
      role: "customer",
      bakeryId: ownerRow?.id ?? null,
      subject: `Custom Request Received — ${ownerRow?.name ?? "BakeFlow"}`,
      greeting: `Hi ${parsed.data.guestName.trim()},`,
      heading: "Custom Order Request Submitted",
      bodyLines: [
        `Bakery: ${ownerRow?.name ?? c.req.param("slug")}`,
        `Occasion: ${parsed.data.occasion} (${parsed.data.weight}, ${parsed.data.flavor})`,
      ],
      actionLabel: "View Request Status",
      actionUrl: `${baseOrigin}${result.requestUrl}`,
    }).catch(() => {});
    if (ownerRow?.owner_email) {
      await sendBakeFlowEmail(c.env, {
        eventKey: `owner-custom-req-${reqRef}`,
        to: ownerRow.owner_email,
        role: "owner",
        bakeryId: ownerRow.id,
        subject: `New Custom Cake Request — ${ownerRow.name}`,
        greeting: `Hi ${ownerRow.name},`,
        heading: "New Custom Order Request",
        bodyLines: [
          `Customer: ${parsed.data.guestName.trim()}`,
          `Occasion: ${parsed.data.occasion} (${parsed.data.weight}, ${parsed.data.flavor})`,
        ],
      }).catch(() => {});
    }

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

    const tokenHash = await sha256Hex(token);
    const reqMeta = await c.env.DB
      .prepare(
        `SELECT r.id, r.guest_name, b.id AS bakery_id, b.name AS bakery_name,
                COALESCE(b.notification_email, u.email) AS owner_email
         FROM requests r
         JOIN bakeries b ON b.id = r.bakery_id
         JOIN "user" u ON u.id = b.owner_id
         WHERE r.token_hash = ?`
      )
      .bind(tokenHash)
      .first<{ id: string; guest_name: string; bakery_id: string; bakery_name: string; owner_email: string }>();
    if (reqMeta?.owner_email) {
      const accepted = input.decision === "accept";
      await sendBakeFlowEmail(c.env, {
        eventKey: `owner-quote-decision-${reqMeta.id}-${input.decision}`,
        to: reqMeta.owner_email,
        role: "owner",
        bakeryId: reqMeta.bakery_id,
        subject: `Quote ${accepted ? "Accepted" : "Rejected"} — ${reqMeta.bakery_name}`,
        greeting: `Hi ${reqMeta.bakery_name},`,
        heading: `Customer ${accepted ? "Accepted" : "Rejected"} Your Quote`,
        bodyLines: [
          `Customer: ${reqMeta.guest_name}`,
          `Request ID: ${reqMeta.id}`,
          `Decision: ${accepted ? "Accepted" : "Rejected"}`,
        ],
      }).catch(() => {});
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
    if (!replayed) {
      const ownerRow = await c.env.DB
        .prepare(
          `SELECT b.id, b.name, COALESCE(b.notification_email, u.email) AS owner_email
           FROM bakeries b JOIN "user" u ON u.id = b.owner_id WHERE b.slug = ?`
        )
        .bind(c.req.param("slug"))
        .first<{ id: string; name: string; owner_email: string }>();
      if (ownerRow?.owner_email) {
        await sendBakeFlowEmail(c.env, {
          eventKey: `owner-new-order-${result.reference}`,
          to: ownerRow.owner_email,
          role: "owner",
          bakeryId: ownerRow.id,
          subject: `New Order ${result.reference} — ${ownerRow.name}`,
          greeting: `Hi ${ownerRow.name},`,
          heading: "New Customer Order Received",
          bodyLines: [`Order ${result.reference} (Total: PKR ${result.total}) has been placed.`],
        }).catch(() => {});
      }
      const baseOrigin = (c.env.APP_BASE_URL?.trim() || c.env.BETTER_AUTH_URL?.trim() || new URL(c.req.url).origin).replace(/\/$/, "");
      await sendBakeFlowEmail(c.env, {
        eventKey: `customer-order-confirm-${result.reference}`,
        to: input.guestEmail.trim().toLowerCase(),
        role: "customer",
        bakeryId: ownerRow?.id ?? null,
        subject: `Order Confirmed: ${result.reference} — ${ownerRow?.name ?? "BakeFlow"}`,
        greeting: `Hi ${input.guestName.trim()},`,
        heading: "Your Order Is Confirmed",
        bodyLines: [
          `Bakery: ${ownerRow?.name ?? c.req.param("slug")}`,
          `Order Number: ${result.reference}`,
          `Fulfillment: ${input.mode} on ${input.serviceDate} (${input.slot})`,
          `Total Amount: PKR ${result.total}`,
        ],
        actionLabel: "Track Your Order",
        actionUrl: `${baseOrigin}${result.trackingUrl}`,
      }).catch(() => {});
    }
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
    

    await putStorageObject(c.env, key, new Uint8Array(await file.arrayBuffer()), file.type);
    const attached = await attachSubscriptionProof(c.env.DB, { bakeryId: bakery.id, proofKey: key });
    if (!attached) {
      return c.json({ ok: false, error: { code: "NOT_FOUND", message: "No subscription payment record found." } }, 404);
    }
    if (c.env.SUPER_ADMIN_EMAIL) {
      await sendBakeFlowEmail(c.env, {
        eventKey: `admin-sub-proof-${key}`,
        to: c.env.SUPER_ADMIN_EMAIL,
        role: "super_admin",
        bakeryId: bakery.id,
        subject: `New Subscription Payment Proof: ${bakery.name}`,
        greeting: "Hello Super Admin,",
        heading: "Subscription Payment Proof Uploaded",
        bodyLines: [`${bakery.name} uploaded a subscription payment receipt for review.`],
      }).catch(() => {});
    }
    const subOwnerRow = await c.env.DB
      .prepare(`SELECT COALESCE(b.notification_email, u.email) AS owner_email FROM bakeries b JOIN "user" u ON u.id = b.owner_id WHERE b.id = ?`)
      .bind(bakery.id)
      .first<{ owner_email: string }>();
    if (subOwnerRow?.owner_email) {
      await sendBakeFlowEmail(c.env, {
        eventKey: `owner-sub-proof-${key}`,
        to: subOwnerRow.owner_email,
        role: "owner",
        bakeryId: bakery.id,
        subject: `Subscription Proof Received — ${bakery.name}`,
        greeting: `Hi ${bakery.name},`,
        heading: "Subscription Proof Submitted",
        bodyLines: ["We received your subscription payment proof. It is now pending admin review."],
      }).catch(() => {});
    }
    return c.json({ ok: true, data: { proofMediaId: key } }, 201);
  });

  app.get("/api/admin/subscription-payments/:id/proof", requireAdmin, async (c) => {
    const paymentId = c.req.param("id");
    const key = await getSubscriptionPaymentProofKey(c.env.DB, paymentId);
    if (!key) {
      return c.json({ ok: false, error: { code: "NOT_FOUND", message: "Payment proof not found." } }, 404);
    }
    const obj = await getStorageObject(c.env, key);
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

  app.get("/api/admin/platform-data", requireAdmin, async (c) => {
    const [usersRes, ordersRes, productsRes, emailsRes, eventsRes] = await Promise.all([
      c.env.DB.prepare(`SELECT id, name, email, emailVerified, createdAt FROM "user" ORDER BY createdAt DESC LIMIT 100`).all(),
      c.env.DB.prepare(
        `SELECT o.id, o.reference, o.guest_name, o.total, o.status, o.method, o.created_at, b.name AS bakery_name
         FROM orders o JOIN bakeries b ON b.id = o.bakery_id ORDER BY o.created_at DESC LIMIT 100`
      ).all(),
      c.env.DB.prepare(
        `SELECT p.id, p.name, p.active, p.featured, b.name AS bakery_name, b.slug AS bakery_slug
         FROM products p JOIN bakeries b ON b.id = p.bakery_id ORDER BY p.created_at DESC LIMIT 100`
      ).all(),
      c.env.DB.prepare(
        `SELECT id, event_key, recipient_email, recipient_role, subject, status, error_message, created_at
         FROM email_deliveries ORDER BY created_at DESC LIMIT 100`
      ).all(),
      c.env.DB.prepare(
        `SELECT e.id, e.status, e.actor, e.occurred_at, o.reference AS order_reference
         FROM events e LEFT JOIN orders o ON o.id = e.order_id ORDER BY e.occurred_at DESC LIMIT 100`
      ).all(),
    ]);
    c.header("Cache-Control", "no-store");
    return c.json({
      data: {
        users: usersRes.results ?? [],
        orders: ordersRes.results ?? [],
        products: productsRes.results ?? [],
        emails: emailsRes.results ?? [],
        events: eventsRes.results ?? [],
      },
    });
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
    if (!result.alreadyApproved) {
      const ownerRow = await c.env.DB
        .prepare(
          `SELECT b.id, b.name, sp.plan, COALESCE(b.notification_email, u.email) AS owner_email
           FROM subscription_payments sp
           JOIN bakeries b ON b.id = sp.bakery_id
           JOIN "user" u ON u.id = b.owner_id
           WHERE sp.id = ?`
        )
        .bind(paymentId)
        .first<{ id: string; name: string; plan: string; owner_email: string }>();
      if (ownerRow?.owner_email) {
        await sendBakeFlowEmail(c.env, {
          eventKey: `sub-approved-${paymentId}`,
          to: ownerRow.owner_email,
          role: "owner",
          bakeryId: ownerRow.id,
          subject: `Subscription Approved — ${ownerRow.name}`,
          greeting: `Hi ${ownerRow.name},`,
          heading: "Your Subscription Is Active",
          bodyLines: [`Your ${ownerRow.plan.toUpperCase()} subscription has been approved by BakeFlow Admin. Full dashboard access is now unlocked.`],
        }).catch(() => {});
      }
      if (c.env.SUPER_ADMIN_EMAIL) {
        await sendBakeFlowEmail(c.env, {
          eventKey: `admin-sub-approved-${paymentId}`,
          to: c.env.SUPER_ADMIN_EMAIL,
          role: "super_admin",
          bakeryId: ownerRow?.id ?? null,
          subject: `Subscription Approved: ${ownerRow?.name ?? paymentId}`,
          greeting: "Hello Super Admin,",
          heading: "Subscription Payment Approved",
          bodyLines: [
            `Bakery: ${ownerRow?.name ?? "Unknown"}`,
            `Plan: ${ownerRow?.plan?.toUpperCase() ?? "N/A"}`,
            `Payment ID: ${paymentId}`,
          ],
        }).catch(() => {});
      }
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
    if (c.env.SUPER_ADMIN_EMAIL) {
      await sendBakeFlowEmail(c.env, {
        eventKey: `admin-sub-rejected-${paymentId}`,
        to: c.env.SUPER_ADMIN_EMAIL,
        role: "super_admin",
        subject: `Subscription Rejected: ${paymentId}`,
        greeting: "Hello Super Admin,",
        heading: "Subscription Payment Rejected",
        bodyLines: [`Payment ID: ${paymentId}`, `Reason: ${reason}`],
      }).catch(() => {});
    }
    const rejOwnerRow = await c.env.DB
      .prepare(
        `SELECT b.id, b.name, COALESCE(b.notification_email, u.email) AS owner_email
         FROM subscription_payments sp
         JOIN bakeries b ON b.id = sp.bakery_id
         JOIN "user" u ON u.id = b.owner_id
         WHERE sp.id = ?`
      )
      .bind(paymentId)
      .first<{ id: string; name: string; owner_email: string }>();
    if (rejOwnerRow?.owner_email) {
      await sendBakeFlowEmail(c.env, {
        eventKey: `owner-sub-rejected-${paymentId}`,
        to: rejOwnerRow.owner_email,
        role: "owner",
        bakeryId: rejOwnerRow.id,
        subject: `Subscription Payment Rejected — ${rejOwnerRow.name}`,
        greeting: `Hi ${rejOwnerRow.name},`,
        heading: "Subscription Payment Rejected",
        bodyLines: [`Your subscription payment was rejected. Reason: ${reason}`],
      }).catch(() => {});
    }
    return c.json({ ok: true, data: { rejected: true } });
  });

  app.post("/api/auth/forgot-password", async (c) => {
    const body = await c.req.json<{ email?: string }>().catch(() => null);
    const email = body?.email?.trim().toLowerCase() ?? "";
    if (!isValidEmail(email)) {
      return c.json({ ok: true, data: { message: "If an account exists for that email, a reset link has been sent." } });
    }
    const recent = await c.env.DB
      .prepare(
        `SELECT COUNT(*) AS cnt FROM email_tokens
         WHERE email = ? AND purpose = 'password_reset' AND created_at > datetime('now', '-5 minutes')`
      )
      .bind(email)
      .first<{ cnt: number }>();
    if ((recent?.cnt ?? 0) >= 3) {
      return c.json({ ok: true, data: { message: "If an account exists for that email, a reset link has been sent." } });
    }
    const userRow = await c.env.DB
      .prepare(`SELECT id, name, email FROM "user" WHERE LOWER(email) = ?`)
      .bind(email)
      .first<{ id: string; name: string; email: string }>();
    if (userRow) {
      const token = await createEmailToken(c.env.DB, {
        userId: userRow.id,
        email: userRow.email,
        purpose: "password_reset",
        ttlMinutes: 30,
      });
      const origin = (c.env.APP_BASE_URL || c.env.BETTER_AUTH_URL).replace(/\/$/, "");
      await sendBakeFlowEmail(c.env, {
        eventKey: `pwd-reset-${crypto.randomUUID()}`,
        to: userRow.email,
        role: "customer",
        subject: "Reset your BakeFlow password",
        greeting: `Hi ${userRow.name},`,
        heading: "Password Reset Request",
        bodyLines: [
          "We received a request to reset your BakeFlow password. This link expires in 30 minutes and can only be used once.",
        ],
        actionLabel: "Reset Password",
        actionUrl: `${origin}/reset-password#${token}`,
      });
    }
    return c.json({ ok: true, data: { message: "If an account exists for that email, a reset link has been sent." } });
  });

  app.post("/api/auth/reset-password", async (c) => {
    const body = await c.req.json<{ token?: string; password?: string }>().catch(() => null);
    const token = body?.token?.trim() ?? "";
    const password = body?.password ?? "";
    if (!token || password.length < 8) {
      return c.json({ ok: false, error: { code: "INVALID_INPUT", message: "Valid token and password (8+ chars) are required." } }, 400);
    }
    const consumed = await consumeEmailToken(c.env.DB, { rawToken: token, purpose: "password_reset" });
    if (!consumed.ok || !consumed.userId) {
      return c.json({ ok: false, error: { code: consumed.ok ? "INVALID_TOKEN" : consumed.code, message: "Reset link is invalid or expired." } }, 400);
    }
    const { hashPassword } = await import("better-auth/crypto");
    const hashed = await hashPassword(password);
    await c.env.DB.batch([
      c.env.DB
        .prepare(`UPDATE "account" SET password = ?, updatedAt = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE userId = ? AND providerId = 'credential'`)
        .bind(hashed, consumed.userId),
      c.env.DB.prepare(`DELETE FROM "session" WHERE userId = ?`).bind(consumed.userId),
    ]);
    return c.json({ ok: true, data: { reset: true } });
  });

  app.post("/api/auth/verify-email", async (c) => {
    const body = await c.req.json<{ token?: string }>().catch(() => null);
    const token = body?.token?.trim() ?? "";
    if (!token) {
      return c.json({ ok: false, error: { code: "INVALID_TOKEN", message: "Verification token is required." } }, 400);
    }
    const consumed = await consumeEmailToken(c.env.DB, { rawToken: token });
    if (!consumed.ok) {
      return c.json({ ok: false, error: { code: consumed.code, message: "Verification link is invalid or expired." } }, 400);
    }
    if (consumed.purpose === "account_verify" && consumed.userId) {
      await c.env.DB
        .prepare(`UPDATE "user" SET emailVerified = 1, updatedAt = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`)
        .bind(consumed.userId)
        .run();
      return c.json({ ok: true, data: { verified: true, purpose: "account_verify" } });
    }
    if (consumed.purpose === "business_verify" && consumed.bakeryId) {
      await c.env.DB
        .prepare(`UPDATE bakeries SET business_email_verified = 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND LOWER(business_email) = ?`)
        .bind(consumed.bakeryId, consumed.email)
        .run();
      return c.json({ ok: true, data: { verified: true, purpose: "business_verify" } });
    }
    return c.json({ ok: false, error: { code: "INVALID_TOKEN", message: "Invalid verification token." } }, 400);
  });

  app.post("/api/auth/resend-verification", requireAuth, async (c) => {
    const actor = c.get("actor")!;
    const token = await createEmailToken(c.env.DB, {
      userId: actor.user.id,
      email: actor.user.email,
      purpose: "account_verify",
      ttlMinutes: 1440,
    });
    const origin = c.env.BETTER_AUTH_URL.replace(/\/$/, "");
    await sendBakeFlowEmail(c.env, {
      eventKey: `acc-verify-${crypto.randomUUID()}`,
      to: actor.user.email,
      role: "customer",
      subject: "Verify your BakeFlow email",
      greeting: `Hi ${actor.user.name},`,
      heading: "Verify Your Email Address",
      bodyLines: ["Click the button below to verify your BakeFlow account email address."],
      actionLabel: "Verify Email",
      actionUrl: `${origin}/verify-email#${token}`,
    });
    return c.json({ ok: true, data: { sent: true } });
  });

  app.get("/api/owner/email-settings", requireAuth, async (c) => {
    const actor = c.get("actor")!;
    const bakery = await findBakeryByOwnerId(c.env.DB, actor.user.id);
    if (!bakery) {
      return c.json({ ok: false, error: { code: "NOT_FOUND", message: "Bakery not found." } }, 404);
    }
    const row = await c.env.DB
      .prepare(`SELECT business_email, business_email_verified, business_email_public, notification_email FROM bakeries WHERE id = ?`)
      .bind(bakery.id)
      .first<{
        business_email: string | null;
        business_email_verified: number;
        business_email_public: number;
        notification_email: string | null;
      }>();
    return c.json({
      ok: true,
      data: {
        loginEmail: actor.user.email,
        businessEmail: row?.business_email ?? "",
        businessEmailVerified: Boolean(row?.business_email_verified),
        businessEmailPublic: Boolean(row?.business_email_public),
        notificationEmail: row?.notification_email ?? actor.user.email,
      },
    });
  });

  app.patch("/api/owner/email-settings", requireAuth, async (c) => {
    const actor = c.get("actor")!;
    const bakery = await findBakeryByOwnerId(c.env.DB, actor.user.id);
    if (!bakery) {
      return c.json({ ok: false, error: { code: "NOT_FOUND", message: "Bakery not found." } }, 404);
    }
    const body = await c.req
      .json<{
        businessEmail?: string;
        businessEmailPublic?: boolean;
        notificationEmail?: string;
      }>()
      .catch(() => ({ businessEmail: undefined, businessEmailPublic: undefined, notificationEmail: undefined }));
    const businessEmail = body.businessEmail?.trim().toLowerCase() ?? "";
    const notificationEmail = body.notificationEmail?.trim().toLowerCase() ?? actor.user.email;
    if (businessEmail && !isValidEmail(businessEmail)) {
      return c.json({ ok: false, error: { code: "INVALID_EMAIL", message: "Enter a valid business email address." } }, 400);
    }
    if (!isValidEmail(notificationEmail)) {
      return c.json({ ok: false, error: { code: "INVALID_EMAIL", message: "Enter a valid notification email address." } }, 400);
    }
    const current = await c.env.DB
      .prepare(`SELECT business_email, business_email_verified FROM bakeries WHERE id = ?`)
      .bind(bakery.id)
      .first<{ business_email: string | null; business_email_verified: number }>();
    const emailChanged = (current?.business_email ?? "") !== businessEmail;
    const verified = emailChanged ? 0 : (current?.business_email_verified ?? 0);

    await c.env.DB
      .prepare(
        `UPDATE bakeries
         SET business_email = ?, business_email_verified = ?, business_email_public = ?, notification_email = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`
      )
      .bind(businessEmail || null, verified, body.businessEmailPublic ? 1 : 0, notificationEmail, bakery.id)
      .run();

    if (businessEmail && emailChanged) {
      const token = await createEmailToken(c.env.DB, {
        userId: actor.user.id,
        bakeryId: bakery.id,
        email: businessEmail,
        purpose: "business_verify",
        ttlMinutes: 1440,
      });
      const origin = (c.env.APP_BASE_URL || c.env.BETTER_AUTH_URL).replace(/\/$/, "");
      await sendBakeFlowEmail(c.env, {
        eventKey: `biz-verify-${bakery.id}-${crypto.randomUUID()}`,
        to: businessEmail,
        role: "owner",
        bakeryId: bakery.id,
        subject: `Verify business email for ${bakery.name}`,
        greeting: `Hi ${actor.user.name},`,
        heading: "Verify Your Bakery Business Email",
        bodyLines: [`Click below to verify ${businessEmail} as the business email for ${bakery.name}.`],
        actionLabel: "Verify Business Email",
        actionUrl: `${origin}/verify-email#${token}`,
      });
    }
    return c.json({ ok: true, data: { saved: true, verificationSent: Boolean(businessEmail && emailChanged) } });
  });

  app.post("/api/owner/email-settings/resend", requireAuth, async (c) => {
    const actor = c.get("actor")!;
    const bakery = await findBakeryByOwnerId(c.env.DB, actor.user.id);
    if (!bakery) {
      return c.json({ ok: false, error: { code: "NOT_FOUND", message: "Bakery not found." } }, 404);
    }
    const row = await c.env.DB
      .prepare(`SELECT business_email FROM bakeries WHERE id = ?`)
      .bind(bakery.id)
      .first<{ business_email: string | null }>();
    if (!row?.business_email) {
      return c.json({ ok: false, error: { code: "MISSING_EMAIL", message: "Save a business email first." } }, 400);
    }
    const token = await createEmailToken(c.env.DB, {
      userId: actor.user.id,
      bakeryId: bakery.id,
      email: row.business_email,
      purpose: "business_verify",
      ttlMinutes: 1440,
    });
    const origin = c.env.BETTER_AUTH_URL.replace(/\/$/, "");
    await sendBakeFlowEmail(c.env, {
      eventKey: `biz-resend-${bakery.id}-${crypto.randomUUID()}`,
      to: row.business_email,
      role: "owner",
      bakeryId: bakery.id,
      subject: `Verify business email for ${bakery.name}`,
      greeting: `Hi ${actor.user.name},`,
      heading: "Verify Your Bakery Business Email",
      bodyLines: [`Click below to verify ${row.business_email} for ${bakery.name}.`],
      actionLabel: "Verify Business Email",
      actionUrl: `${origin}/verify-email#${token}`,
    });
    return c.json({ ok: true, data: { sent: true } });
  });

  app.post("/api/email/unsubscribe", async (c) => {
    const body = await c.req.json<{ email?: string }>().catch(() => null);
    const email = body?.email?.trim().toLowerCase() ?? "";
    if (!isValidEmail(email)) {
      return c.json({ ok: false, error: { code: "INVALID_EMAIL", message: "Valid email required." } }, 400);
    }
    await c.env.DB
      .prepare(
        `INSERT INTO email_preferences (email, promo_opt_in, updated_at)
         VALUES (?, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
         ON CONFLICT(email) DO UPDATE SET promo_opt_in = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
      )
      .bind(email)
      .run();
    return c.json({ ok: true, data: { unsubscribed: true } });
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

    if (c.env.SUPER_ADMIN_EMAIL) {
      const hourBucket = new Date().toISOString().slice(0, 13);
      const errMsg = err instanceof Error ? err.message.slice(0, 160) : "Unexpected error";
      void sendBakeFlowEmail(c.env, {
        eventKey: `sys-err-${c.req.path}-${hourBucket}`,
        to: c.env.SUPER_ADMIN_EMAIL,
        role: "super_admin",
        subject: `BakeFlow System Error: ${c.req.path}`,
        greeting: "Hello Super Admin,",
        heading: "Important System Error",
        bodyLines: [`Path: ${c.req.method} ${c.req.path}`, `Error: ${errMsg}`],
      }).catch(() => {});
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
  async scheduled(_controller: ScheduledController, env: WorkerBindings) {
    const expiring = await env.DB
      .prepare(
        `SELECT b.id, b.name, b.plan, b.current_period_end, COALESCE(b.notification_email, u.email) AS owner_email
         FROM bakeries b JOIN "user" u ON u.id = b.owner_id
         WHERE b.subscription_status = 'active' AND b.current_period_end IS NOT NULL
           AND b.current_period_end <= datetime('now', '+3 days')`
      )
      .all<{ id: string; name: string; plan: string; current_period_end: string; owner_email: string }>();

    for (const row of expiring.results ?? []) {
      await sendBakeFlowEmail(env, {
        eventKey: `sub-expiry-${row.id}-${row.current_period_end.slice(0, 10)}`,
        to: row.owner_email,
        role: "owner",
        bakeryId: row.id,
        subject: `Subscription Expiry Reminder — ${row.name}`,
        greeting: `Hi ${row.name},`,
        heading: "Subscription Renewal Reminder",
        bodyLines: [`Your ${row.plan.toUpperCase()} subscription period ends on ${row.current_period_end.slice(0, 10)}.`],
      }).catch(() => {});
    }

    if (env.SUPER_ADMIN_EMAIL) {
      const counts = await env.DB
        .prepare(`SELECT COUNT(*) AS bakeries_count FROM bakeries`)
        .first<{ bakeries_count: number }>();
      const weekKey = new Date().toISOString().slice(0, 10);
      await sendBakeFlowEmail(env, {
        eventKey: `admin-weekly-summary-${weekKey}`,
        to: env.SUPER_ADMIN_EMAIL,
        role: "super_admin",
        subject: `BakeFlow Weekly Platform Summary (${weekKey})`,
        greeting: "Hello Super Admin,",
        heading: "Weekly Platform Activity Summary",
        bodyLines: [`Total registered bakeries: ${counts?.bakeries_count ?? 0}.`],
      }).catch(() => {});
    }
  },
} satisfies ExportedHandler<WorkerBindings>;
