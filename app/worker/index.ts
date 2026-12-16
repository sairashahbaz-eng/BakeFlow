import { Hono, type Context } from "hono";
import { z, type ZodSchema } from "zod";
import {
  AdminUpdateBakerySchema,
  CreateBakerySchema,
  UpdateOwnerStoreSchema,
} from "../shared/bakery.ts";
import { requireAdmin, requireAuth, type AppEnv } from "./auth/guards.ts";
import { AuthConfigError, createAuth, type WorkerBindings } from "./auth/index.ts";
import { getAdminUserCounts } from "./db/admins.ts";
import {
  BakeryConflictError,
  BakeryForbiddenError,
  createPendingBakery,
  findBakeryByOwnerId,
  findPublicBakeryBySlug,
  getAdminBakeryCounts,
  listBakeriesForAdmin,
  listPublicBakeries,
  updateBakeryByAdmin,
  updateOwnerStore,
} from "./db/bakeries.ts";

const HealthResponseSchema = z.object({
  ok: z.literal(true),
  service: z.literal("bakeflow"),
  phase: z.literal("03-stores"),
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

export function createApp() {
  const app = new Hono<AppEnv>();

  app.get("/api/health", (c) => {
    const environment = c.env?.ENVIRONMENT ?? "local";
    const data = HealthResponseSchema.parse({
      ok: true,
      service: "bakeflow",
      phase: "03-stores",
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
    c.header("Cache-Control", "no-store");
    return c.json(
      {
        data: {
          owner: actor.user,
          role: actor.role,
          bakery,
          phaseNote: bakery
            ? "Manage store profile, approval status, and publication from Store Setup."
            : "Complete bakery setup to submit your shop slug for admin approval.",
        },
      },
      200
    );
  });

  app.get("/api/owner/store", requireAuth, async (c) => {
    const actor = c.get("actor")!;
    const bakery = await findBakeryByOwnerId(c.env.DB, actor.user.id);
    c.header("Cache-Control", "no-store");
    if (!bakery) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "No bakery found for this account.",
          },
        },
        404
      );
    }

    return c.json({ data: bakery }, 200);
  });

  app.patch("/api/owner/store", requireAuth, async (c) => {
    const actor = c.get("actor")!;
    const input = await parseBody(c, UpdateOwnerStoreSchema);
    const updated = await updateOwnerStore(c.env.DB, actor.user.id, input);
    c.header("Cache-Control", "no-store");
    if (!updated) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "No bakery found for this account.",
          },
        },
        404
      );
    }

    return c.json({ data: updated }, 200);
  });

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
          phase: "03-stores",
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

    if (err instanceof ValidationFailureError) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: err.message,
            fields: err.fields,
          },
        },
        422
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
