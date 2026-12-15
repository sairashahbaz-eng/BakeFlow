import type { Context, MiddlewareHandler } from "hono";
import { isAdminUser } from "../db/admins.ts";
import { createAuth, type WorkerBindings } from "./index.ts";

export type UserRole = "owner" | "admin";

export interface AuthenticatedActor {
  user: {
    id: string;
    name: string;
    email: string;
  };
  sessionId: string;
  role: UserRole;
}

export interface AppVariables {
  actor?: AuthenticatedActor;
}

export type AppEnv = {
  Bindings: WorkerBindings;
  Variables: AppVariables;
};

/** Resolve the authenticated user from Better Auth cookies and check admin assignment. */
export async function resolveActor(c: Context<AppEnv>): Promise<AuthenticatedActor | null> {
  const auth = createAuth(c.env);
  const sessionData = await auth.api.getSession({
    headers: c.req.raw.headers,
  });

  if (!sessionData?.user || !sessionData.session) {
    return null;
  }

  const admin = await isAdminUser(c.env.DB, sessionData.user.id);

  return {
    user: {
      id: sessionData.user.id,
      name: sessionData.user.name,
      email: sessionData.user.email,
    },
    sessionId: sessionData.session.id,
    role: admin ? "admin" : "owner",
  };
}

function isCrossOriginMutation(c: Context<AppEnv>): boolean {
  const method = c.req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return false;
  }
  const originHeader = c.req.header("origin");
  if (!originHeader) {
    return false;
  }
  const expectedOrigin = c.env.BETTER_AUTH_URL
    ? new URL(c.env.BETTER_AUTH_URL).origin
    : new URL(c.req.url).origin;
  return originHeader !== expectedOrigin;
}

async function authenticateRequest(c: Context<AppEnv>): Promise<Response | AuthenticatedActor> {
  if (isCrossOriginMutation(c)) {
    return c.json(
      {
        error: {
          code: "FORBIDDEN",
          message: "Cross-origin mutation rejected.",
        },
      },
      403
    );
  }

  const actor = await resolveActor(c);
  if (!actor) {
    return c.json(
      {
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication required.",
        },
      },
      401
    );
  }

  c.set("actor", actor);
  return actor;
}

/** Enforce an authenticated session and same-origin check on cookie mutations. */
export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const result = await authenticateRequest(c);
  if (result instanceof Response) {
    return result;
  }
  await next();
};

/** Require a signed-in user whose user_id is present in the admins table. */
export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const result = await authenticateRequest(c);
  if (result instanceof Response) {
    return result;
  }

  if (result.role !== "admin") {
    return c.json(
      {
        error: {
          code: "FORBIDDEN",
          message: "Administrator access required.",
        },
      },
      403
    );
  }

  await next();
};
