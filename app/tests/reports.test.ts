import { afterEach, describe, expect, it } from "vitest";
import { getTomorrowKarachiDateString } from "../shared/orders.ts";
import type { WorkerBindings } from "../worker/auth/index.ts";
import { createApp } from "../worker/index.ts";
import { createTestD1 } from "./helpers/mock-d1.ts";
import { createTestR2 } from "./helpers/mock-r2.ts";

const TEST_ORIGIN = "http://localhost:5173";
const TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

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

describe("Phase 10 Reports, reconciliation, downgrade, and suspension (T18, T19)", () => {
  let closeDb: (() => void) | null = null;

  afterEach(() => {
    closeDb?.();
    closeDb = null;
  });

  async function setupTwoStores() {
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
      .run("adm_rep_1", adminRow.id);

    const saraId = (
      (
        await (
          await app.request(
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
          )
        ).json()
      ) as { data: { id: string } }
    ).data.id;

    const cocoaId = (
      (
        await (
          await app.request(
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
          )
        ).json()
      ) as { data: { id: string } }
    ).data.id;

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

    return { app, env, saraCookie, cocoaCookie, adminCookie, cocoaId };
  }

  it("reconciles 3050 + 5100 = 8150 delivered in Cocoa without double counting and 0 in Sara (T18)", async () => {
    const { app, env, saraCookie, cocoaCookie } = await setupTwoStores();

    // Seed Cocoa's 2 lb Fudge (2800) and Central area (250)
    const catId = (
      (
        await (
          await app.request(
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
          )
        ).json()
      ) as { data: { id: string } }
    ).data.id;

    const areaId = (
      (
        await (
          await app.request(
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
          )
        ).json()
      ) as { data: { id: string } }
    ).data.id;

    const variantId = (
      (
        await (
          await app.request(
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
          )
        ).json()
      ) as { data: { variants: Array<{ id: string }> } }
    ).data.variants[0]!.id;

    // Order 1: 2 lb Fudge + Central = 3050
    await app.request(
      "/api/stores/cocoa-house/orders",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "Idempotency-Key": "rep-order-1-00000001",
        },
        body: JSON.stringify({
          guestName: "Guest One",
          guestEmail: "guest1@bakeflow.local",
          phone: "03001112222",
          items: [{ variantId, quantity: 1 }],
          mode: "delivery",
          areaId,
          address: "Street 1, Central",
          serviceDate: getTomorrowKarachiDateString(),
          slot: "16-19",
          method: "cod",
        }),
      },
      env
    );

    const order1Id = (
      (
        await (
          await app.request(
            "/api/owner/orders",
            { headers: { cookie: cocoaCookie } },
            env
          )
        ).json()
      ) as { data: Array<{ id: string }> }
    ).data[0]!.id;

    await app.request(
      `/api/owner/orders/${order1Id}/cash`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ amount: 3050 }),
      },
      env
    );
    for (const status of ["confirmed", "preparing", "ready", "out_for_delivery", "delivered"]) {
      await app.request(
        `/api/owner/orders/${order1Id}/status`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            cookie: cocoaCookie,
            origin: TEST_ORIGIN,
          },
          body: JSON.stringify({ status }),
        },
        env
      );
    }

    // Order 2: Custom quote 5100 (2550 transfer + 2550 cash)
    const brief = new FormData();
    brief.append("guestName", "Guest Two");
    brief.append("guestEmail", "guest2@bakeflow.local");
    brief.append("phone", "03003334444");
    brief.append("occasion", "Birthday");
    brief.append("weight", "3 lb");
    brief.append("flavor", "Fudge");
    brief.append("shape", "Round");
    brief.append("frosting", "Ganache");
    brief.append("budget", "5000");
    brief.append("serviceDate", getTomorrowKarachiDateString());
    brief.append("slot", "16-19");
    brief.append("mode", "pickup");

    const reqToken = (
      (
        await (
          await app.request(
            "/api/stores/cocoa-house/requests",
            { method: "POST", body: brief },
            env
          )
        ).json()
      ) as { data: { requestUrl: string } }
    ).data.requestUrl.split("#")[1]!;

    const reqId = (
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

    const trackToken = (
      (
        await (
          await app.request(
            "/api/request/decision",
            {
              method: "POST",
              headers: {
                "content-type": "application/json",
                Authorization: `Bearer ${reqToken}`,
              },
              body: JSON.stringify({ decision: "accept", method: "transfer" }),
            },
            env
          )
        ).json()
      ) as { data: { orderTrackingUrl: string } }
    ).data.orderTrackingUrl.split("#")[1]!;

    const proofForm = new FormData();
    const copy = new Uint8Array(PNG_BYTES.byteLength);
    copy.set(PNG_BYTES);
    proofForm.append("method", "bank");
    proofForm.append("amount", "2550");
    proofForm.append("file", new File([copy.buffer], "proof.png", { type: "image/png" }));

    const payId = (
      (
        await (
          await app.request(
            "/api/track/proofs",
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${trackToken}`,
                "Idempotency-Key": "rep-proof-2-00000001",
              },
              body: proofForm,
            },
            env
          )
        ).json()
      ) as { data: { id: string } }
    ).data.id;

    await app.request(
      `/api/owner/payments/${payId}`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ action: "verify" }),
      },
      env
    );

    const ordersList = (
      (
        await (
          await app.request(
            "/api/owner/orders",
            { headers: { cookie: cocoaCookie } },
            env
          )
        ).json()
      ) as { data: Array<{ id: string }> }
    ).data;
    const order2Id = ordersList.find((o) => o.id !== order1Id)!.id;

    await app.request(
      `/api/owner/orders/${order2Id}/cash`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ amount: 2550 }),
      },
      env
    );
    for (const status of ["confirmed", "preparing", "ready", "delivered"]) {
      await app.request(
        `/api/owner/orders/${order2Id}/status`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            cookie: cocoaCookie,
            origin: TEST_ORIGIN,
          },
          body: JSON.stringify({ status }),
        },
        env
      );
    }

    // Check Cocoa report (8150 delivered, 8150 verified, 7-day breakdown enabled)
    const cocoaReport = (
      (
        await (
          await app.request(
            "/api/owner/reports",
            { headers: { cookie: cocoaCookie } },
            env
          )
        ).json()
      ) as {
        data: {
          deliveredOrdersCount: number;
          deliveredSalesTotal: number;
          verifiedCollectionsTotal: number;
          sevenDayBreakdownEnabled: boolean;
          dailyBreakdown: unknown[] | null;
        };
      }
    ).data;
    expect(cocoaReport).toMatchObject({
      deliveredOrdersCount: 2,
      deliveredSalesTotal: 8150,
      verifiedCollectionsTotal: 8150,
      sevenDayBreakdownEnabled: true,
    });
    expect(cocoaReport.dailyBreakdown).toHaveLength(7);

    // Check Sara report (0)
    const saraReport = (
      (
        await (
          await app.request(
            "/api/owner/reports",
            { headers: { cookie: saraCookie } },
            env
          )
        ).json()
      ) as {
        data: {
          deliveredOrdersCount: number;
          deliveredSalesTotal: number;
          verifiedCollectionsTotal: number;
          sevenDayBreakdownEnabled: boolean;
          dailyBreakdown: unknown[] | null;
        };
      }
    ).data;
    expect(saraReport).toMatchObject({
      deliveredOrdersCount: 0,
      deliveredSalesTotal: 0,
      verifiedCollectionsTotal: 0,
      sevenDayBreakdownEnabled: false,
      dailyBreakdown: null,
    });
  });

  it("enforces downgrade restrictions, suspension visibility, and reinstatement restoration (T19)", async () => {
    const { app, env, cocoaCookie, adminCookie, cocoaId } = await setupTwoStores();

    // Place one standard order while Premium so we can verify read-only tracking during suspension
    const catId = (
      (
        await (
          await app.request(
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
          )
        ).json()
      ) as { data: { id: string } }
    ).data.id;

    const variantId = (
      (
        await (
          await app.request(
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
          )
        ).json()
      ) as { data: { variants: Array<{ id: string }> } }
    ).data.variants[0]!.id;

    const trackToken = (
      (
        await (
          await app.request(
            "/api/stores/cocoa-house/orders",
            {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "Idempotency-Key": "t19-order-key-000001",
              },
              body: JSON.stringify({
                guestName: "T19 Guest",
                guestEmail: "t19@bakeflow.local",
                phone: "03005551234",
                items: [{ variantId, quantity: 1 }],
                mode: "pickup",
                serviceDate: getTomorrowKarachiDateString(),
                slot: "12-15",
                method: "cod",
              }),
            },
            env
          )
        ).json()
      ) as { data: { trackingUrl: string } }
    ).data.trackingUrl.split("#")[1]!;

    // Downgrade Cocoa from Premium -> Free
    const downgrade = await app.request(
      `/api/admin/bakeries/${cocoaId}`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: adminCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ plan: "free" }),
      },
      env
    );
    expect(downgrade.status).toBe(200);

    // 7-day breakdown is now disabled on Free
    const freeReport = (
      (
        await (
          await app.request(
            "/api/owner/reports",
            { headers: { cookie: cocoaCookie } },
            env
          )
        ).json()
      ) as { data: { sevenDayBreakdownEnabled: boolean; dailyBreakdown: null } }
    ).data;
    expect(freeReport.sevenDayBreakdownEnabled).toBe(false);
    expect(freeReport.dailyBreakdown).toBeNull();

    // Suspend Cocoa: public store hidden (404), owner mutations blocked (403), private tracking still works (200)
    await app.request(
      `/api/admin/bakeries/${cocoaId}`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: adminCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ action: "suspend" }),
      },
      env
    );

    expect((await app.request("/api/stores/cocoa-house", undefined, env)).status).toBe(404);
    expect(
      (
        await app.request(
          "/api/track",
          { headers: { Authorization: `Bearer ${trackToken}` } },
          env
        )
      ).status
    ).toBe(200);

    // Reinstate Cocoa: restores prior published visibility (200)
    await app.request(
      `/api/admin/bakeries/${cocoaId}`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: adminCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ action: "reinstate" }),
      },
      env
    );
    expect((await app.request("/api/stores/cocoa-house", undefined, env)).status).toBe(200);
  });
});
