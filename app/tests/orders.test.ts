import { afterEach, describe, expect, it } from "vitest";
import {
  calculateOrderTotals,
  getTomorrowKarachiDateString,
} from "../shared/orders.ts";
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

describe("Phase 06 Guest cart & retry-safe checkout (T09, T10, T11)", () => {
  let closeDb: (() => void) | null = null;

  afterEach(() => {
    closeDb?.();
    closeDb = null;
  });

  it("computes pure order totals for delivery (3050) and pickup (2800) and merges duplicate variants", () => {
    const delivery = calculateOrderTotals(
      [{ variantId: "v1", label: "Fudge (2 lb)", unitPrice: 2800, qty: 1 }],
      "delivery",
      250
    );
    expect(delivery).toMatchObject({
      subtotal: 2800,
      deliveryFee: 250,
      total: 3050,
    });

    const pickup = calculateOrderTotals(
      [
        { variantId: "v1", label: "Fudge (2 lb)", unitPrice: 2800, qty: 1 },
        { variantId: "v1", label: "Fudge (2 lb)", unitPrice: 2800, qty: 1 },
      ],
      "pickup",
      250
    );
    expect(pickup).toMatchObject({
      subtotal: 5600,
      deliveryFee: 0,
      total: 5600,
    });
    expect(pickup.lines).toHaveLength(1);
    expect(pickup.lines[0]?.qty).toBe(2);
  });

  async function setupCocoaStore() {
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
      .run("adm_checkout_1", adminRow.id);

    const createBakery = await app.request(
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
          about: "Signature chocolate fudge cakes and custom bakes.",
        }),
      },
      env
    );
    const bakeryId = ((await createBakery.json()) as { data: { id: string } }).data.id;

    await app.request(
      `/api/admin/bakeries/${bakeryId}`,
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

    const areaRes = await app.request(
      "/api/owner/areas",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ name: "Central", fee: 250 }),
      },
      env
    );
    const areaId = ((await areaRes.json()) as { data: { id: string } }).data.id;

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
    const variantId = (
      (await prodRes.json()) as { data: { variants: Array<{ id: string }> } }
    ).data.variants[0]!.id;

    return { app, env, sqlite, areaId, variantId };
  }

  it("computes delivery 3050 and pickup 2800 on server and writes atomic snapshots (T09)", async () => {
    const { app, env, sqlite, areaId, variantId } = await setupCocoaStore();
    const tomorrow = getTomorrowKarachiDateString();

    const deliveryRes = await app.request(
      "/api/stores/cocoa-house/orders",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "Idempotency-Key": "retry-key-delivery-0001",
        },
        body: JSON.stringify({
          guestName: "Demo Guest",
          guestEmail: "demo@bakeflow.local",
          phone: "03001234567",
          items: [{ variantId, quantity: 1 }],
          mode: "delivery",
          areaId,
          address: "Demo Street 1, Central",
          serviceDate: tomorrow,
          slot: "16-19",
          method: "cod",
        }),
      },
      env
    );
    expect(deliveryRes.status).toBe(201);
    const deliveryBody = (await deliveryRes.json()) as {
      data: {
        reference: string;
        subtotal: number;
        deliveryFee: number;
        total: number;
        status: string;
        trackingUrl: string;
      };
    };
    expect(deliveryBody.data).toMatchObject({
      subtotal: 2800,
      deliveryFee: 250,
      total: 3050,
      status: "pending",
    });
    expect(deliveryBody.data.trackingUrl).toMatch(/^\/track#[0-9a-f]{64}$/);

    const pickupRes = await app.request(
      "/api/stores/cocoa-house/orders",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "Idempotency-Key": "retry-key-pickup-0002",
        },
        body: JSON.stringify({
          guestName: "Demo Guest",
          guestEmail: "demo@bakeflow.local",
          phone: "03001234567",
          items: [{ variantId, quantity: 1 }],
          mode: "pickup",
          serviceDate: tomorrow,
          slot: "12-15",
          method: "transfer",
        }),
      },
      env
    );
    expect(pickupRes.status).toBe(201);
    const pickupBody = (await pickupRes.json()) as {
      data: { subtotal: number; deliveryFee: number; total: number };
    };
    expect(pickupBody.data).toMatchObject({
      subtotal: 2800,
      deliveryFee: 0,
      total: 2800,
    });

    const counts = sqlite
      .prepare(
        "SELECT (SELECT COUNT(*) FROM orders) AS orders, (SELECT COUNT(*) FROM items) AS items, (SELECT COUNT(*) FROM events) AS events"
      )
      .get() as { orders: number; items: number; events: number };
    expect(counts).toEqual({ orders: 2, items: 2, events: 2 });
  });

  it("rejects stale price, past date, and unsupported area with zero stored orders (T10)", async () => {
    const { app, env, sqlite, areaId, variantId } = await setupCocoaStore();
    const tomorrow = getTomorrowKarachiDateString();

    const stalePriceRes = await app.request(
      "/api/stores/cocoa-house/orders",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "Idempotency-Key": "retry-key-stale-0001",
        },
        body: JSON.stringify({
          guestName: "Demo Guest",
          guestEmail: "demo@bakeflow.local",
          phone: "03001234567",
          items: [{ variantId, quantity: 1 }],
          mode: "delivery",
          areaId,
          address: "Demo Street 1",
          serviceDate: tomorrow,
          slot: "16-19",
          method: "cod",
          expectedTotal: 2500,
        }),
      },
      env
    );
    expect(stalePriceRes.status).toBe(409);

    const pastDateRes = await app.request(
      "/api/stores/cocoa-house/orders",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "Idempotency-Key": "retry-key-past-0002",
        },
        body: JSON.stringify({
          guestName: "Demo Guest",
          guestEmail: "demo@bakeflow.local",
          phone: "03001234567",
          items: [{ variantId, quantity: 1 }],
          mode: "pickup",
          serviceDate: "2020-01-01",
          slot: "12-15",
          method: "cod",
        }),
      },
      env
    );
    expect(pastDateRes.status).toBe(422);

    const badAreaRes = await app.request(
      "/api/stores/cocoa-house/orders",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "Idempotency-Key": "retry-key-area-0003",
        },
        body: JSON.stringify({
          guestName: "Demo Guest",
          guestEmail: "demo@bakeflow.local",
          phone: "03001234567",
          items: [{ variantId, quantity: 1 }],
          mode: "delivery",
          areaId: "unknown-area-id",
          address: "Demo Street 1",
          serviceDate: tomorrow,
          slot: "16-19",
          method: "cod",
        }),
      },
      env
    );
    expect(badAreaRes.status).toBe(422);

    const orderCount = (
      sqlite.prepare("SELECT COUNT(*) AS count FROM orders").get() as { count: number }
    ).count;
    expect(orderCount).toBe(0);
  });

  it("replays identical retry key as one order and rejects conflicting payload with 409 (T11)", async () => {
    const { app, env, sqlite, areaId, variantId } = await setupCocoaStore();
    const tomorrow = getTomorrowKarachiDateString();
    const retryKey = "retry-key-idempotent-123456";

    const payload = {
      guestName: "Demo Guest",
          guestEmail: "demo@bakeflow.local",
      phone: "03001234567",
      items: [{ variantId, quantity: 1 }],
      mode: "delivery",
      areaId,
      address: "Demo Street 1",
      serviceDate: tomorrow,
      slot: "16-19",
      method: "cod",
    };

    const first = await app.request(
      "/api/stores/cocoa-house/orders",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "Idempotency-Key": retryKey,
        },
        body: JSON.stringify(payload),
      },
      env
    );
    expect(first.status).toBe(201);
    const firstData = (await first.json()) as {
      data: { reference: string; trackingUrl: string; total: number };
    };

    const repeat = await app.request(
      "/api/stores/cocoa-house/orders",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "Idempotency-Key": retryKey,
        },
        body: JSON.stringify(payload),
      },
      env
    );
    expect(repeat.status).toBe(200);
    const repeatData = (await repeat.json()) as {
      data: { reference: string; trackingUrl: string; total: number };
    };
    expect(repeatData.data).toEqual(firstData.data);

    const conflict = await app.request(
      "/api/stores/cocoa-house/orders",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "Idempotency-Key": retryKey,
        },
        body: JSON.stringify({
          ...payload,
          items: [{ variantId, quantity: 2 }],
        }),
      },
      env
    );
    expect(conflict.status).toBe(409);

    const orderCount = (
      sqlite.prepare("SELECT COUNT(*) AS count FROM orders").get() as { count: number }
    ).count;
    expect(orderCount).toBe(1);
  });
});
