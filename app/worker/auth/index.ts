import { betterAuth } from "better-auth";
import { Kysely } from "kysely";
import { D1Dialect } from "kysely-d1";

export interface WorkerBindings {
  DB: D1Database;
  MEDIA?: R2Bucket;
  BETTER_AUTH_URL: string;
  APP_BASE_URL?: string;
  BETTER_AUTH_SECRET: string;
  TRACKING_SECRET?: string;
  PAYFAST_MERCHANT_ID?: string;
  PAYFAST_SECURED_KEY?: string;
  PAYFAST_SANDBOX?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  SUPER_ADMIN_EMAIL?: string;
  GMAIL_CLIENT_ID?: string;
  GMAIL_CLIENT_SECRET?: string;
  GMAIL_REFRESH_TOKEN?: string;
  GMAIL_USER?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_STORAGE_BUCKET?: string;
  ENVIRONMENT?: string;
}

export class AuthConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthConfigError";
  }
}

/** Validate required Better Auth runtime secrets and origin before serving requests. */
export function resolveAuthConfig(env: Partial<WorkerBindings>): {
  db: D1Database;
  baseURL: string;
  secret: string;
  origin: string;
} {
  if (!env.DB) {
    throw new AuthConfigError("Database binding DB is not configured.");
  }
  const secret = env.BETTER_AUTH_SECRET?.trim() ?? "";
  if (secret.length < 32) {
    throw new AuthConfigError("BETTER_AUTH_SECRET must be at least 32 characters.");
  }
  const rawUrl = env.BETTER_AUTH_URL?.trim() ?? "";
  if (!rawUrl) {
    throw new AuthConfigError("BETTER_AUTH_URL is not configured.");
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw new AuthConfigError("BETTER_AUTH_URL must be a valid URL.");
  }

  return {
    db: env.DB,
    baseURL: rawUrl,
    secret,
    origin: parsedUrl.origin,
  };
}

/** Create a per-request Better Auth instance bound to Cloudflare D1 via Kysely. */
export function createAuth(env: Partial<WorkerBindings>) {
  const { db, baseURL, secret, origin } = resolveAuthConfig(env);

  return betterAuth({
    database: {
      db: new Kysely({
        dialect: new D1Dialect({ database: db }),
      }),
      type: "sqlite",
    },
    baseURL,
    secret,
    trustedOrigins: [origin],
    emailAndPassword: {
      enabled: true,
    },
    advanced: {
      ipAddress: {
        ipAddressHeaders: ["cf-connecting-ip"],
      },
    },
  });
}

export type BakeFlowAuth = ReturnType<typeof createAuth>;
