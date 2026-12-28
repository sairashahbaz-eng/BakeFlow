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

describe("Phase 09 Manual receipts, deposits, and cash collection (T16, T17)", () => {
  let closeDb: (() => void) | null = null;

  afterEach(() => {
    closeDb?.();
    closeDb = null;
  });

  async function setupQuotedOrder() {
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
      .run("adm_pay_1", adminRow.id);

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
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ published: true }),
      },
      env
    );

    const form = new FormData();
    form.append("guestName", "Custom Guest");
    form.append("guestEmail", "guest@bakeflow.local");
    form.append("phone", "03005556666");
    form.append("occasion", "Anniversary");
    form.append("weight", "3 lb");
    form.append("flavor", "Fudge");
    form.append("shape", "Round");
    form.append("frosting", "Ganache");
    form.append("budget", "5000");
    form.append("serviceDate", getTomorrowKarachiDateString());
    form.append("slot", "16-19");
    form.append("mode", "pickup");

    const reqRes = await app.request(
      "/api/stores/cocoa-house/requests",
      { method: "POST", body: form },
      env
    );
    const reqToken = (
      (await reqRes.json()) as { data: { requestUrl: string } }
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

    const acceptRes = await app.request(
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
    );
    const trackToken = (
      (await acceptRes.json()) as { data: { orderTrackingUrl: string } }
    ).data.orderTrackingUrl.split("#")[1]!;

    const orderId = (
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

    return { app, env, cocoaCookie, saraCookie, orderId, trackToken };
  }

  function buildProofForm(method: string, amount: number) {
    const form = new FormData();
    const copy = new Uint8Array(PNG_BYTES.byteLength);
    copy.set(PNG_BYTES);
    form.append("method", method);
    form.append("amount", String(amount));
    form.append("file", new File([copy.buffer], "receipt.png", { type: "image/png" }));
    return form;
  }

  it("keeps due at 5100 on pending/rejected proof, then drops to 2550 on single verify (T16)", async () => {
    const { app, env, cocoaCookie, saraCookie, orderId, trackToken } =
      await setupQuotedOrder();

    // 1. Upload proof #1 (2550) — pending proof has zero financial effect
    const upload1 = await app.request(
      "/api/track/proofs",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${trackToken}`,
          "Idempotency-Key": "proof-key-0000000001",
        },
        body: buildProofForm("jazzcash", 2550),
      },
      env
    );
    expect(upload1.status).toBe(201);
    const pay1 = ((await upload1.json()) as { data: { id: string; proofId: string } }).data;

    // Private proof is readable by Cocoa owner, NOT by Sara or public
    expect(
      (
        await app.request(
          `/api/owner/media/${pay1.proofId}`,
          { headers: { cookie: cocoaCookie } },
          env
        )
      ).status
    ).toBe(200);
    expect(
      (
        await app.request(
          `/api/owner/media/${pay1.proofId}`,
          { headers: { cookie: saraCookie } },
          env
        )
      ).status
    ).toBe(404);
    expect(
      (
        await app.request(
          `/api/stores/cocoa-house/images/${pay1.proofId}`,
          undefined,
          env
        )
      ).status
    ).toBe(404);

    // Due remains 5100 while pending, and confirmation is blocked
    const trackPending = (await (
      await app.request(
        "/api/track",
        { headers: { Authorization: `Bearer ${trackToken}` } },
        env
      )
    ).json()) as { data: { amountDue: number; paymentStatus: string } };
    expect(trackPending.data).toMatchObject({ amountDue: 5100, paymentStatus: "unpaid" });

    const confirmBlocked = await app.request(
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
    expect(confirmBlocked.status).toBe(409);

    // 2. Reject proof #1, upload proof #2, verify once
    const reject1 = await app.request(
      `/api/owner/payments/${pay1.id}`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ action: "reject" }),
      },
      env
    );
    expect(reject1.status).toBe(200);

    const upload2 = await app.request(
      "/api/track/proofs",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${trackToken}`,
          "Idempotency-Key": "proof-key-0000000002",
        },
        body: buildProofForm("bank", 2550),
      },
      env
    );
    expect(upload2.status).toBe(201);
    const pay2Id = ((await upload2.json()) as { data: { id: string } }).data.id;

    const verify2 = await app.request(
      `/api/owner/payments/${pay2Id}`,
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
    expect(verify2.status).toBe(200);

    // Duplicate verify is rejected (409)
    const verifyDup = await app.request(
      `/api/owner/payments/${pay2Id}`,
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
    expect(verifyDup.status).toBe(409);

    // Due is now 2550 (partial)
    const trackPartial = (await (
      await app.request(
        "/api/track",
        { headers: { Authorization: `Bearer ${trackToken}` } },
        env
      )
    ).json()) as { data: { amountDue: number; verifiedPaid: number; paymentStatus: string } };
    expect(trackPartial.data).toMatchObject({
      verifiedPaid: 2550,
      amountDue: 2550,
      paymentStatus: "partial",
    });
  });

  it("blocks unpaid delivery, collects remaining 2550 cash, blocks extra payment, and completes (T17)", async () => {
    const { app, env, cocoaCookie, orderId, trackToken } = await setupQuotedOrder();

    // Verify 2550 advance first
    const upload = await app.request(
      "/api/track/proofs",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${trackToken}`,
          "Idempotency-Key": "proof-key-0000000003",
        },
        body: buildProofForm("easypaisa", 2550),
      },
      env
    );
    const payId = ((await upload.json()) as { data: { id: string } }).data.id;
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

    // Move confirmed -> preparing -> ready
    for (const status of ["confirmed", "preparing", "ready"]) {
      const r = await app.request(
        `/api/owner/orders/${orderId}/status`,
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
      expect(r.status).toBe(200);
    }

    // Attempt unpaid delivery -> blocked (409)
    const unpaidDeliver = await app.request(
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
    expect(unpaidDeliver.status).toBe(409);

    // Collect remaining 2550 cash
    const cashRes = await app.request(
      `/api/owner/orders/${orderId}/cash`,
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
    expect(cashRes.status).toBe(201);

    // Extra payment is blocked (409)
    const extraCash = await app.request(
      `/api/owner/orders/${orderId}/cash`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ amount: 100 }),
      },
      env
    );
    expect(extraCash.status).toBe(409);

    // Now delivery succeeds (200) and verifiedPaid is 5100
    const deliverOk = await app.request(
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
    expect(deliverOk.status).toBe(200);
    const deliverData = ((await deliverOk.json()) as {
      data: { status: string; verifiedPaid: number; amountDue: number; paymentStatus: string };
    }).data;
    expect(deliverData).toMatchObject({
      status: "delivered",
      verifiedPaid: 5100,
      amountDue: 0,
      paymentStatus: "paid",
    });
  });
});
