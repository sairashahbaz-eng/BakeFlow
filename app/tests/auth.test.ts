import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../worker/index.ts";
import type { WorkerBindings } from "../worker/auth/index.ts";
import { createTestD1 } from "./helpers/mock-d1.ts";

const TEST_ORIGIN = "http://localhost:5173";
const TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

function extractCookies(res: Response): string {
  const headersObj = res.headers as Headers & { getSetCookie?: () => string[] };
  const setCookies =
    typeof headersObj.getSetCookie === "function"
      ? headersObj.getSetCookie()
      : res.headers.get("set-cookie")
        ? [res.headers.get("set-cookie")!]
        : [];
  return setCookies
    .map((cookie) => cookie.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

describe("Phase 02 Better Auth, D1 sessions, and role guards (T02)", () => {
  let closeDb: (() => void) | null = null;

  afterEach(() => {
    closeDb?.();
    closeDb = null;
  });

  function setupEnv(): { env: WorkerBindings; sqlite: ReturnType<typeof createTestD1>["sqlite"] } {
    const { db, sqlite } = createTestD1();
    closeDb = () => sqlite.close();
    return {
      env: {
        DB: db,
        MEDIA: {} as R2Bucket,
        BETTER_AUTH_URL: TEST_ORIGIN,
        BETTER_AUTH_SECRET: TEST_SECRET,
        ENVIRONMENT: "local",
      },
      sqlite,
    };
  }

  it("blocks unauthenticated access to protected routes and fails closed without secrets", async () => {
    const { env } = setupEnv();
    const app = createApp();

    const meRes = await app.request("/api/me", undefined, env);
    expect(meRes.status).toBe(401);

    const dashRes = await app.request("/api/owner/dashboard", undefined, env);
    expect(dashRes.status).toBe(401);

    const adminRes = await app.request("/api/admin/summary", undefined, env);
    expect(adminRes.status).toBe(401);

    const misconfigured = await app.request("/api/me", undefined, {
      ...env,
      BETTER_AUTH_SECRET: "short",
    });
    expect(misconfigured.status).toBe(500);
    const body = (await misconfigured.json()) as { error: { code: string } };
    expect(body.error.code).toBe("CONFIG_ERROR");
  });

  it("signs up owner (ignoring client role), persists session, blocks admin, and revokes on logout", async () => {
    const { env } = setupEnv();
    const app = createApp();

    // Public signup attempts to inject role: "admin" — must still be treated as owner.
    const signupRes = await app.request(
      "/api/auth/sign-up/email",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({
          name: "Sara Owner",
          email: "sara@bakeflow.local",
          password: "Password123!",
          role: "admin",
        }),
      },
      env
    );
    expect(signupRes.status).toBe(200);

    // Sign in and capture session cookie.
    const loginRes = await app.request(
      "/api/auth/sign-in/email",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({
          email: "sara@bakeflow.local",
          password: "Password123!",
        }),
      },
      env
    );
    expect(loginRes.status).toBe(200);
    const cookie = extractCookies(loginRes);
    expect(cookie).toContain("better-auth.session_token");

    // Repeated /api/me and /api/owner/dashboard calls work (refresh persistence).
    const meRes = await app.request(
      "/api/me",
      { headers: { cookie } },
      env
    );
    expect(meRes.status).toBe(200);
    const meBody = (await meRes.json()) as {
      data: { user: { email: string }; role: string; bakery: null };
    };
    expect(meBody.data.user.email).toBe("sara@bakeflow.local");
    expect(meBody.data.role).toBe("owner");
    expect(meBody.data.bakery).toBeNull();

    const dashRes = await app.request(
      "/api/owner/dashboard",
      { headers: { cookie } },
      env
    );
    expect(dashRes.status).toBe(200);

    // Normal owner cannot access admin summary.
    const adminForbiddenRes = await app.request(
      "/api/admin/summary",
      { headers: { cookie } },
      env
    );
    expect(adminForbiddenRes.status).toBe(403);
    const adminErr = (await adminForbiddenRes.json()) as { error: { code: string } };
    expect(adminErr.error.code).toBe("FORBIDDEN");

    // Logout revokes the session token.
    const logoutRes = await app.request(
      "/api/auth/sign-out",
      {
        method: "POST",
        headers: {
          cookie,
          origin: TEST_ORIGIN,
        },
      },
      env
    );
    expect(logoutRes.status).toBe(200);

    const postLogoutMe = await app.request(
      "/api/me",
      { headers: { cookie } },
      env
    );
    expect(postLogoutMe.status).toBe(401);
  });

  it("allows admin summary only when user_id is separately provisioned in admins", async () => {
    const { env, sqlite } = setupEnv();
    const app = createApp();

    // Register two owners and one intended admin user.
    const users = [
      { name: "Sara Owner", email: "sara@bakeflow.local", password: "Password123!" },
      { name: "Cocoa Owner", email: "cocoa@bakeflow.local", password: "Password123!" },
      { name: "Platform Admin", email: "admin@bakeflow.local", password: "Password123!" },
    ];

    for (const user of users) {
      const res = await app.request(
        "/api/auth/sign-up/email",
        {
          method: "POST",
          headers: { "content-type": "application/json", origin: TEST_ORIGIN },
          body: JSON.stringify(user),
        },
        env
      );
      expect(res.status).toBe(200);
    }

    // Provision only the third user via separate admins insert.
    const adminRow = sqlite
      .prepare('SELECT id FROM "user" WHERE email = ?')
      .get("admin@bakeflow.local") as { id: string } | undefined;
    expect(adminRow?.id).toBeTruthy();

    sqlite
      .prepare("INSERT INTO admins (id, user_id) VALUES (?, ?)")
      .run("adm_demo_1", adminRow!.id);

    const adminLogin = await app.request(
      "/api/auth/sign-in/email",
      {
        method: "POST",
        headers: { "content-type": "application/json", origin: TEST_ORIGIN },
        body: JSON.stringify({
          email: "admin@bakeflow.local",
          password: "Password123!",
        }),
      },
      env
    );
    expect(adminLogin.status).toBe(200);
    const adminCookie = extractCookies(adminLogin);

    const meRes = await app.request(
      "/api/me",
      { headers: { cookie: adminCookie } },
      env
    );
    expect(meRes.status).toBe(200);
    const meBody = (await meRes.json()) as { data: { role: string } };
    expect(meBody.data.role).toBe("admin");

    const summaryRes = await app.request(
      "/api/admin/summary",
      { headers: { cookie: adminCookie } },
      env
    );
    expect(summaryRes.status).toBe(200);
    const summaryBody = (await summaryRes.json()) as {
      data: { usersCount: number; adminsCount: number; bakeriesCount: number };
    };
    expect(summaryBody.data).toMatchObject({
      usersCount: 3,
      adminsCount: 1,
      bakeriesCount: 0,
    });
  });
});
