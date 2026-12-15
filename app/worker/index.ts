import { Hono } from "hono";
import { z } from "zod";
import { requireAdmin, requireAuth, type AppEnv } from "./auth/guards.ts";
import { AuthConfigError, createAuth, type WorkerBindings } from "./auth/index.ts";
import { getAdminUserCounts } from "./db/admins.ts";

const HealthResponseSchema = z.object({
  ok: z.literal(true),
  service: z.literal("bakeflow"),
  phase: z.literal("02-identity"),
  environment: z.string().min(1),
});

export type HealthPayload = z.infer<typeof HealthResponseSchema>;

export function createApp() {
  const app = new Hono<AppEnv>();

  app.get("/api/health", (c) => {
    const environment = c.env?.ENVIRONMENT ?? "local";
    const data = HealthResponseSchema.parse({
      ok: true,
      service: "bakeflow",
      phase: "02-identity",
      environment,
    });

    return c.json({ data }, 200);
  });

  app.all("/api/auth/*", (c) => {
    const auth = createAuth(c.env);
    return auth.handler(c.req.raw);
  });

  app.get("/api/me", requireAuth, (c) => {
    const actor = c.get("actor")!;
    c.header("Cache-Control", "no-store");
    return c.json(
      {
        data: {
          user: actor.user,
          role: actor.role,
          bakery: null,
        },
      },
      200
    );
  });

  app.get("/api/owner/dashboard", requireAuth, (c) => {
    const actor = c.get("actor")!;
    c.header("Cache-Control", "no-store");
    return c.json(
      {
        data: {
          owner: actor.user,
          role: actor.role,
          bakery: null,
          phaseNote: "Authenticated owner session active. Bakery onboarding arrives in Phase 03.",
        },
      },
      200
    );
  });

  app.get("/api/admin/summary", requireAdmin, async (c) => {
    const counts = await getAdminUserCounts(c.env.DB);
    c.header("Cache-Control", "no-store");
    return c.json(
      {
        data: {
          usersCount: counts.usersCount,
          adminsCount: counts.adminsCount,
          bakeriesCount: 0,
          phase: "02-identity",
        },
      },
      200
    );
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
