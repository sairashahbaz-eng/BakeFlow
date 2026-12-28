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

describe("Phase 07 Owner queue & private tracking (T12, T13)", () => {
  let closeDb: (() => void) | null = null;

  afterEach(() => {
    closeDb?.();
    closeDb = null;
  });

  async function setupOrderFixture() {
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

    const cocoaCookie = await registerAndCookie({
      name: "Cocoa Owner",
      email: "cocoa@bakeflow.local",
      password: "Password123!",
    });
    const saraCookie = await registerAndCookie({
      name: "Sara Owner",
      email: "sara@bakeflow.local",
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
      .run("adm_track_1", adminRow.id);

    const cocoaBakeryRes = await app.request(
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
          phone: "03001234567",
          accent: "#4E2A1E",
          about: "Signature chocolate fudge cakes.",
        }),
      },
      env
    );
    const cocoaBakeryId = ((await cocoaBakeryRes.json()) as { data: { id: string } }).data.id;

    await app.request(
      `/api/admin/bakeries/${cocoaBakeryId}`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: adminCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ action: "approve", plan: "premium" }),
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

    const catRes = await app.request(
      "/api/owner/categories",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ name: "Cakes" }),
      },
      env
    );
    const catId = ((await catRes.json()) as { data: { id: string } }).data.id;

    const prodRes = await app.request(
      "/api/owner/products",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({
          categoryId: catId,
          name: "Fudge",
          variants: [{ label: "2 lb", price: 2800 }],
        }),
      },
      env
    );
    const prodData = (await prodRes.json()) as {
      data: { id: string; variants: Array<{ id: string }> };
    };
    const productId = prodData.data.id;
    const variantId = prodData.data.variants[0]!.id;

    const orderRes = await app.request(
      "/api/stores/cocoa-house/orders",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "Idempotency-Key": "retry-key-track-test-0001",
        },
        body: JSON.stringify({
          guestName: "Private Customer",
          guestEmail: "private@bakeflow.local",
          phone: "03009998888",
          items: [{ variantId, quantity: 1 }],
          mode: "pickup",
          serviceDate: getTomorrowKarachiDateString(),
          slot: "12-15",
          method: "cod",
        }),
      },
      env
    );
    expect(orderRes.status).toBe(201);
    const orderData = (await orderRes.json()) as {
      data: { reference: string; trackingUrl: string; total: number };
    };
    const trackingToken = orderData.data.trackingUrl.split("#")[1]!;

    const listRes = await app.request(
      "/api/owner/orders",
      { headers: { cookie: cocoaCookie } },
      env
    );
    const orderId = ((await listRes.json()) as { data: Array<{ id: string }> }).data[0]!.id;

    return {
      app,
      env,
      cocoaCookie,
      saraCookie,
      productId,
      variantId,
      orderId,
      trackingToken,
    };
  }

  it("preserves historical item price after menu edit and records valid transitions (T12)", async () => {
    const { app, env, cocoaCookie, saraCookie, productId, variantId, orderId } =
      await setupOrderFixture();

    // Sara (unrelated owner) cannot view or transition Cocoa's order
    const saraRead = await app.request(
      `/api/owner/orders/${orderId}`,
      { headers: { cookie: saraCookie } },
      env
    );
    expect(saraRead.status).toBe(404);

    // Edit Cocoa's product price from 2800 -> 3500 after checkout
    const priceEdit = await app.request(
      `/api/owner/products/${productId}`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({
          variants: [{ id: variantId, label: "2 lb", price: 3500 }],
        }),
      },
      env
    );
    expect(priceEdit.status).toBe(200);

    // Transition pending -> confirmed -> preparing
    const confirmRes = await app.request(
      `/api/owner/orders/${orderId}/status`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ status: "confirmed" }),
      },
      env
    );
    expect(confirmRes.status).toBe(200);

    const prepRes = await app.request(
      `/api/owner/orders/${orderId}/status`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ status: "preparing" }),
      },
      env
    );
    expect(prepRes.status).toBe(200);
    const prepBody = (await prepRes.json()) as {
      data: {
        status: string;
        total: number;
        items: Array<{ unitPrice: number }>;
        events: Array<{ status: string }>;
      };
    };

    expect(prepBody.data.status).toBe("preparing");
    expect(prepBody.data.total).toBe(2800);
    expect(prepBody.data.items[0]?.unitPrice).toBe(2800);
    expect(prepBody.data.events.map((e) => e.status)).toEqual([
      "pending",
      "confirmed",
      "preparing",
    ]);

    // Complete pickup order: preparing -> ready -> delivered, then verify terminal lock
    await app.request(
      `/api/owner/orders/${orderId}/status`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ status: "ready" }),
      },
      env
    );
    // Collect full COD cash (2800) before marking delivered (Phase 09 payment gate)
    const cashRes = await app.request(
      `/api/owner/orders/${orderId}/cash`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ amount: 2800 }),
      },
      env
    );
    expect(cashRes.status).toBe(201);

    const deliveredRes = await app.request(
      `/api/owner/orders/${orderId}/status`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ status: "delivered" }),
      },
      env
    );
    expect(deliveredRes.status).toBe(200);

    const afterTerminal = await app.request(
      `/api/owner/orders/${orderId}/status`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ status: "cancelled" }),
      },
      env
    );
    expect(afterTerminal.status).toBe(409);
  });

  it("rejects missing/invalid tracking tokens and returns redacted timeline on valid token (T13)", async () => {
    const { app, env, cocoaCookie, orderId, trackingToken } = await setupOrderFixture();

    const missing = await app.request("/api/track", undefined, env);
    expect(missing.status).toBe(401);

    const invalid = await app.request(
      "/api/track",
      { headers: { Authorization: "Bearer not-a-valid-token" } },
      env
    );
    expect(invalid.status).toBe(404);

    // Move to confirmed -> preparing, then fetch tracking
    await app.request(
      `/api/owner/orders/${orderId}/status`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ status: "confirmed" }),
      },
      env
    );
    await app.request(
      `/api/owner/orders/${orderId}/status`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ status: "preparing" }),
      },
      env
    );

    const validRes = await app.request(
      "/api/track",
      { headers: { Authorization: `Bearer ${trackingToken}` } },
      env
    );
    expect(validRes.status).toBe(200);
    expect(validRes.headers.get("cache-control")).toContain("no-store");

    const body = (await validRes.json()) as {
      data: Record<string, unknown> & {
        status: string;
        amountDue: number;
        events: Array<{ status: string }>;
      };
    };
    expect(body.data.status).toBe("preparing");
    expect(body.data.amountDue).toBe(2800);
    expect(body.data.events.map((e) => e.status)).toEqual([
      "pending",
      "confirmed",
      "preparing",
    ]);
    // Ensure customer PII is not exposed in tracking payload
    expect(body.data.guestName).toBeUndefined();
    expect(body.data.phone).toBeUndefined();
    expect(body.data.address).toBeUndefined();
  });
});
