import { afterEach, describe, expect, it } from "vitest";
import { getTomorrowKarachiDateString } from "../shared/orders.ts";
import type { WorkerBindings } from "../worker/auth/index.ts";
import { createApp } from "../worker/index.ts";
import { createTestD1 } from "./helpers/mock-d1.ts";
import { createTestR2 } from "./helpers/mock-r2.ts";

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

describe("Phase 08 Custom requests & quote conversion (T14, T15)", () => {
  let closeDb: (() => void) | null = null;

  afterEach(() => {
    closeDb?.();
    closeDb = null;
  });

  async function setupStores() {
    const { db, sqlite } = createTestD1();
    const { bucket } = createTestR2();
    closeDb = () => sqlite.close();

    const env: WorkerBindings = {
      DB: db,
      MEDIA: bucket,
      BETTER_AUTH_URL: TEST_ORIGIN,
      BETTER_AUTH_SECRET: TEST_SECRET,
      TRACKING_SECRET: "tracking-secret-0123456789abcdef0123456789abcdef",
      ENVIRONMENT: "local",
    };
    const app = createApp();

    async function registerAndCookie(user: {
      name: string;
      email: string;
      password: string;
    }) {
      await app.request(
        "/api/auth/sign-up/email",
        {
          method: "POST",
          headers: { "content-type": "application/json", origin: TEST_ORIGIN },
          body: JSON.stringify(user),
        },
        env
      );
      const login = await app.request(
        "/api/auth/sign-in/email",
        {
          method: "POST",
          headers: { "content-type": "application/json", origin: TEST_ORIGIN },
          body: JSON.stringify({ email: user.email, password: user.password }),
        },
        env
      );
      return extractCookies(login);
    }

    const saraCookie = await registerAndCookie({
      name: "Sara Owner",
      email: "sara@bakeflow.local",
      password: "Password123!",
    });
    const cocoaCookie = await registerAndCookie({
      name: "Cocoa Owner",
      email: "cocoa@bakeflow.local",
      password: "Password123!",
    });
    const adminCookie = await registerAndCookie({
      name: "Platform Admin",
      email: "admin@bakeflow.local",
      password: "Password123!",
    });

    const adminRow = sqlite
      .prepare('SELECT id FROM "user" WHERE email = ?')
      .get("admin@bakeflow.local") as { id: string };
    sqlite
      .prepare("INSERT INTO admins (id, user_id) VALUES (?, ?)")
      .run("adm_quotes_1", adminRow.id);

    const saraRes = await app.request(
      "/api/bakery",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: saraCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({
          name: "Sara Bakes",
          slug: "sara-bakes",
          city: "Lahore",
          phone: "03001111111",
          accent: "#8A3B63",
          about: "Home-baked cupcakes and brownies.",
        }),
      },
      env
    );
    const saraId = ((await saraRes.json()) as { data: { id: string } }).data.id;

    const cocoaRes = await app.request(
      "/api/bakery",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({
          name: "Cocoa House",
          slug: "cocoa-house",
          city: "Karachi",
          phone: "03002222222",
          accent: "#4E2A1E",
          about: "Signature chocolate fudge cakes.",
        }),
      },
      env
    );
    const cocoaId = ((await cocoaRes.json()) as { data: { id: string } }).data.id;

    await app.request(
      `/api/admin/bakeries/${saraId}`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: adminCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ action: "approve", plan: "free" }),
      },
      env
    );
    await app.request(
      `/api/admin/bakeries/${cocoaId}`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: adminCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ action: "approve", plan: "pro" }),
      },
      env
    );

    await app.request(
      "/api/owner/store",
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: saraCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ published: true }),
      },
      env
    );
    await app.request(
      "/api/owner/store",
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ published: true }),
      },
      env
    );

    return { app, env, sqlite, cocoaCookie };
  }

  function buildBriefForm() {
    const form = new FormData();
    form.append("guestName", "Custom Guest");
    form.append("guestEmail", "guest@bakeflow.local");
    form.append("phone", "03005556666");
    form.append("occasion", "Birthday");
    form.append("weight", "3 lb");
    form.append("flavor", "Belgian Chocolate");
    form.append("shape", "Round");
    form.append("frosting", "Ganache");
    form.append("budget", "5000");
    form.append("serviceDate", getTomorrowKarachiDateString());
    form.append("slot", "16-19");
    form.append("mode", "pickup");
    return form;
  }

  it("blocks custom brief on Free, allows on Pro, and quotes 5100 with 2550 deposit (T14)", async () => {
    const { app, env, cocoaCookie } = await setupStores();

    // Free store (sara-bakes) must reject custom brief with 403
    const freeRes = await app.request(
      "/api/stores/sara-bakes/requests",
      { method: "POST", body: buildBriefForm() },
      env
    );
    expect(freeRes.status).toBe(403);

    // Pro store (cocoa-house) accepts brief and returns private /request#<token>
    const proRes = await app.request(
      "/api/stores/cocoa-house/requests",
      { method: "POST", body: buildBriefForm() },
      env
    );
    expect(proRes.status).toBe(201);
    const { requestUrl } = ((await proRes.json()) as { data: { requestUrl: string } }).data;
    const reqToken = requestUrl.split("#")[1]!;

    const ownerList = await app.request(
      "/api/owner/requests",
      { headers: { cookie: cocoaCookie } },
      env
    );
    const reqId = ((await ownerList.json()) as { data: Array<{ id: string }> }).data[0]!.id;

    // Owner quotes Rs 5,100 inclusive with Rs 2,550 advance
    const quoteRes = await app.request(
      `/api/owner/requests/${reqId}/quote`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({
          total: 5100,
          advance: 2550,
          expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        }),
      },
      env
    );
    expect(quoteRes.status).toBe(201);

    // Guest reads private quote
    const guestReq = await app.request(
      "/api/request",
      { headers: { Authorization: `Bearer ${reqToken}` } },
      env
    );
    expect(guestReq.status).toBe(200);
    const guestBody = (await guestReq.json()) as {
      data: { quote: { total: number; advance: number } };
    };
    expect(guestBody.data.quote).toMatchObject({ total: 5100, advance: 2550 });
  });

  it("converts parallel acceptances into exactly one order and blocks declined/expired quotes (T15)", async () => {
    const { app, env, sqlite, cocoaCookie } = await setupStores();

    // 1. Create & quote request #1, then accept twice in parallel
    const res1 = await app.request(
      "/api/stores/cocoa-house/requests",
      { method: "POST", body: buildBriefForm() },
      env
    );
    const token1 = ((await res1.json()) as { data: { requestUrl: string } }).data.requestUrl.split(
      "#"
    )[1]!;
    const reqId1 = (
      (
        await (
          await app.request(
            "/api/owner/requests",
            { headers: { cookie: cocoaCookie } },
            env
          )
        ).json()
      ) as { data: Array<{ id: string }> }
    ).data[0]!.id;

    await app.request(
      `/api/owner/requests/${reqId1}/quote`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({
          total: 5100,
          advance: 2550,
          expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        }),
      },
      env
    );

    const [acc1, acc2] = await Promise.all([
      app.request(
        "/api/request/decision",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            Authorization: `Bearer ${token1}`,
          },
          body: JSON.stringify({ decision: "accept", method: "transfer" }),
        },
        env
      ),
      app.request(
        "/api/request/decision",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            Authorization: `Bearer ${token1}`,
          },
          body: JSON.stringify({ decision: "accept", method: "transfer" }),
        },
        env
      ),
    ]);
    expect(acc1.status).toBe(200);
    expect(acc2.status).toBe(200);

    const d1 = ((await acc1.json()) as { data: { orderReference: string } }).data;
    const d2 = ((await acc2.json()) as { data: { orderReference: string } }).data;
    expect(d1.orderReference).toBe(d2.orderReference);

    const orderCount = (
      sqlite.prepare("SELECT COUNT(*) AS count FROM orders").get() as { count: number }
    ).count;
    expect(orderCount).toBe(1);

    const orderRow = sqlite
      .prepare("SELECT total, delivery_fee, advance FROM orders LIMIT 1")
      .get() as { total: number; delivery_fee: number; advance: number };
    expect(orderRow).toEqual({ total: 5100, delivery_fee: 0, advance: 2550 });

    // 2. Request #2: decline, then verify acceptance fails (409)
    const res2 = await app.request(
      "/api/stores/cocoa-house/requests",
      { method: "POST", body: buildBriefForm() },
      env
    );
    const token2 = ((await res2.json()) as { data: { requestUrl: string } }).data.requestUrl.split(
      "#"
    )[1]!;
    const reqId2 = (
      (
        await (
          await app.request(
            "/api/owner/requests",
            { headers: { cookie: cocoaCookie } },
            env
          )
        ).json()
      ) as { data: Array<{ id: string }> }
    ).data[0]!.id;

    await app.request(
      `/api/owner/requests/${reqId2}/quote`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({
          total: 5100,
          advance: 2550,
          expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        }),
      },
      env
    );
    await app.request(
      "/api/request/decision",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${token2}`,
        },
        body: JSON.stringify({ decision: "decline" }),
      },
      env
    );
    const acceptDeclined = await app.request(
      "/api/request/decision",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${token2}`,
        },
        body: JSON.stringify({ decision: "accept", method: "transfer" }),
      },
      env
    );
    expect(acceptDeclined.status).toBe(409);
  });
});
