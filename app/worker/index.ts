import { Hono } from "hono";
import { z } from "zod";

const HealthResponseSchema = z.object({
  ok: z.literal(true),
  service: z.literal("bakeflow"),
  phase: z.literal("01-foundation"),
  environment: z.string().min(1),
});

export type HealthPayload = z.infer<typeof HealthResponseSchema>;

export interface WorkerBindings {
  ENVIRONMENT?: string;
}

export function createApp() {
  const app = new Hono<{ Bindings: WorkerBindings }>();

  app.get("/api/health", (c) => {
    const environment = c.env?.ENVIRONMENT ?? "local";
    const data = HealthResponseSchema.parse({
      ok: true,
      service: "bakeflow",
      phase: "01-foundation",
      environment,
    });

    return c.json({ data }, 200);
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

  app.onError((_err, c) => {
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
