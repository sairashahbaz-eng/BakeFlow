import { describe, expect, it } from "vitest";
import type { WorkerBindings } from "../worker/auth/index.ts";
import { createApp } from "../worker/index.ts";
import { createTestD1 } from "./helpers/mock-d1.ts";
import { createTestR2 } from "./helpers/mock-r2.ts";

const TEST_ORIGIN = "http://localhost:5173";
const TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

function extractCookies(res: Response): string {
  const headersObj = res.headers as Headers & { getSetCookie?: () => string[] };
  const rawList =
    typeof headersObj.getSetCookie === "function"
      ? headersObj.getSetCookie()
      : res.headers.get("set-cookie")
        ? [res.headers.get("set-cookie")!]
        : [];
  return rawList.map((cookie) => cookie.split(";")[0]).join("; ");
}

describe("Subscription Payment, PayFast Webhook & Admin Approval Workflow", () => {
  it("blocks pending/paid-unapproved owner from catalog (403), then unlocks after admin approves verified payment", async () => {
    const { db, sqlite } = await createTestD1();
    const { bucket } = createTestR2();
    const env: WorkerBindings = {
      DB: db,
      MEDIA: bucket,
      BETTER_AUTH_URL: TEST_ORIGIN,
      BETTER_AUTH_SECRET: TEST_SECRET,
      PAYFAST_MERCHANT_ID: "test-merchant",
      PAYFAST_SECURED_KEY: "test-secured-key",
      PAYFAST_SANDBOX: "true",
    };
    const app = createApp();

    // 1. Register Owner & Admin
    const ownerSignup = await app.request(
      "/api/auth/sign-up/email",
      {
        method: "POST",
        headers: { "content-type": "application/json", origin: TEST_ORIGIN },
        body: JSON.stringify({
          name: "New Bakery Owner",
          email: "newowner@bakeflow.local",
          password: "Password123!",
        }),
      },
      env
    );
    expect(ownerSignup.status).toBe(200);
    const ownerCookie = extractCookies(ownerSignup);

    const adminSignup = await app.request(
      "/api/auth/sign-up/email",
      {
        method: "POST",
        headers: { "content-type": "application/json", origin: TEST_ORIGIN },
        body: JSON.stringify({
          name: "Admin User",
          email: "admin@bakeflow.local",
          password: "AdminPassword123!",
        }),
      },
      env
    );
    expect(adminSignup.status).toBe(200);
    const adminCookie = extractCookies(adminSignup);
    const adminRow = sqlite
      .prepare(`SELECT id FROM "user" WHERE email = ?`)
      .get("admin@bakeflow.local") as { id: string };
    sqlite.prepare(`INSERT INTO admins (id, user_id) VALUES (?, ?)`).run("adm_sub_1", adminRow.id);

    // 2. Owner submits pending bakery registration
    const createBakeryRes = await app.request(
      "/api/bakery",
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: ownerCookie },
        body: JSON.stringify({
          name: "Rose Petal Bakery",
          slug: "rose-petal",
          city: "Karachi",
          phone: "03001234567",
          about: "Artisan cakes",
          faq: "Order 24h ahead",
          accent: "#D96C89",
        }),
      },
      env
    );
    expect(createBakeryRes.status).toBe(201);

    // 3. Before payment: direct catalog API returns 403
    const blockedBeforePay = await app.request(
      "/api/owner/categories",
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: ownerCookie },
        body: JSON.stringify({ name: "Cakes" }),
      },
      env
    );
    expect(blockedBeforePay.status).toBe(403);

    // 4. Owner initiates PayFast checkout for Pro plan
    const checkoutRes = await app.request(
      "/api/owner/subscription/checkout",
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: ownerCookie },
        body: JSON.stringify({ plan: "pro" }),
      },
      env
    );
    if (checkoutRes.status !== 200) {
      throw new Error(`checkout failed ${checkoutRes.status}: ${await checkoutRes.text()}`);
    }
    expect(checkoutRes.status).toBe(200);
    const checkoutData = (await checkoutRes.json()) as {
      data: { paymentId: string; basketId: string };
    };

    // 5. Pending payment cannot be approved by admin
    const earlyApproveRes = await app.request(
      `/api/admin/subscription-payments/${checkoutData.data.paymentId}/approve`,
      { method: "POST", headers: { cookie: adminCookie } },
      env
    );
    expect(earlyApproveRes.status).toBe(409);

    // 6. Forged PayFast webhook is rejected with 403
    const forgedRes = await app.request(
      "/api/webhooks/payfast",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          basket_id: checkoutData.data.basketId,
          transaction_id: "PF-TXN-9991",
          err_code: "000",
          validation_hash: "forged-hash",
        }),
      },
      env
    );
    expect(forgedRes.status).toBe(403);

    // Valid PayFast webhook verifies successful payment -> status becomes successful, but admin_status is still pending
    const hashBytes = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`${checkoutData.data.basketId}|test-secured-key|PF-TXN-9991|000`)
    );
    const validHash = Array.from(new Uint8Array(hashBytes))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    const webhookRes = await app.request(
      "/api/webhooks/payfast",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          basket_id: checkoutData.data.basketId,
          transaction_id: "PF-TXN-9991",
          err_code: "000",
          validation_hash: validHash,
        }),
      },
      env
    );
    expect(webhookRes.status).toBe(200);

    // Duplicate webhook is idempotent
    const dupWebhookRes = await app.request(
      "/api/webhooks/payfast",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          basket_id: checkoutData.data.basketId,
          transaction_id: "PF-TXN-9991",
          err_code: "000",
          validation_hash: validHash,
        }),
      },
      env
    );
    expect(dupWebhookRes.status).toBe(200);
    const dupBody = (await dupWebhookRes.json()) as { data: { alreadyProcessed: boolean } };
    expect(dupBody.data.alreadyProcessed).toBe(true);

    // 7. After PayFast success but BEFORE admin approval: owner still gets 403 on catalog
    const blockedBeforeAdmin = await app.request(
      "/api/owner/categories",
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: ownerCookie },
        body: JSON.stringify({ name: "Cakes" }),
      },
      env
    );
    expect(blockedBeforeAdmin.status).toBe(403);

    // 8. Admin approves payment -> activates Pro plan & approves bakery
    const approveRes = await app.request(
      `/api/admin/subscription-payments/${checkoutData.data.paymentId}/approve`,
      { method: "POST", headers: { cookie: adminCookie } },
      env
    );
    expect(approveRes.status).toBe(200);

    // Duplicate admin approval is idempotent
    const dupApproveRes = await app.request(
      `/api/admin/subscription-payments/${checkoutData.data.paymentId}/approve`,
      { method: "POST", headers: { cookie: adminCookie } },
      env
    );
    expect(dupApproveRes.status).toBe(200);

    // 9. After admin approval: owner can now create categories/products
    const unlockedRes = await app.request(
      "/api/owner/categories",
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: ownerCookie },
        body: JSON.stringify({ name: "Cakes" }),
      },
      env
    );
    expect(unlockedRes.status).toBe(201);

    // 10. Demo checkout endpoint records gateway='demo' with pending admin_status
    const demoDeclineRes = await app.request(
      "/api/owner/subscription/demo-checkout",
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: ownerCookie },
        body: JSON.stringify({ plan: "premium", outcome: "failed" }),
      },
      env
    );
    expect(demoDeclineRes.status).toBe(200);
    const demoDeclineBody = (await demoDeclineRes.json()) as {
      data: { gateway: string; status: string };
    };
    expect(demoDeclineBody.data.gateway).toBe("demo");
    expect(demoDeclineBody.data.status).toBe("failed");

    const demoSuccessRes = await app.request(
      "/api/owner/subscription/demo-checkout",
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: ownerCookie },
        body: JSON.stringify({ plan: "premium", outcome: "successful" }),
      },
      env
    );
    expect(demoSuccessRes.status).toBe(200);
    const demoSuccessBody = (await demoSuccessRes.json()) as {
      data: { gateway: string; status: string };
    };
    expect(demoSuccessBody.data.gateway).toBe("demo");
    expect(demoSuccessBody.data.status).toBe("successful");
    const demoPayId = (demoSuccessBody as unknown as { data: { paymentId: string } }).data.paymentId;

    // 10b. Owner uploads a real receipt file -> Admin retrieves it
    const proofForm = new FormData();
    proofForm.append("file", new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "receipt.png", { type: "image/png" }));
    const uploadProofRes = await app.request(
      "/api/owner/subscription/proof",
      { method: "POST", headers: { cookie: ownerCookie }, body: proofForm },
      env
    );
    expect(uploadProofRes.status).toBe(201);

    const adminProofRes = await app.request(
      `/api/admin/subscription-payments/${demoPayId}/proof`,
      { method: "GET", headers: { cookie: adminCookie } },
      env
    );
    expect(adminProofRes.status).toBe(200);

    // 11. Recurring renewal webhook: successful renewal, duplicate protection, failed renewal -> past_due, and cancel stops renewals
    const bakeryRow = sqlite.prepare(`SELECT id FROM bakeries WHERE slug = 'rose-petal'`).get() as { id: string };
    const renOk = await app.request(
      "/api/webhooks/subscription-renewal",
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-webhook-secret": "test-secured-key" },
        body: JSON.stringify({
          bakeryId: bakeryRow.id,
          transactionId: "REN-TXN-1001",
          plan: "pro",
          amount: 1500,
          outcome: "successful",
        }),
      },
      env
    );
    expect(renOk.status).toBe(200);

    const renDup = await app.request(
      "/api/webhooks/subscription-renewal",
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-webhook-secret": "test-secured-key" },
        body: JSON.stringify({
          bakeryId: bakeryRow.id,
          transactionId: "REN-TXN-1001",
          plan: "pro",
          amount: 1500,
          outcome: "successful",
        }),
      },
      env
    );
    expect(renDup.status).toBe(200);
    expect(((await renDup.json()) as { data: { alreadyProcessed: boolean } }).data.alreadyProcessed).toBe(true);

    const renFail = await app.request(
      "/api/webhooks/subscription-renewal",
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-webhook-secret": "test-secured-key" },
        body: JSON.stringify({
          bakeryId: bakeryRow.id,
          transactionId: "REN-TXN-1002",
          plan: "pro",
          amount: 1500,
          outcome: "failed",
        }),
      },
      env
    );
    expect(renFail.status).toBe(200);
    const pastDueRow = sqlite.prepare(`SELECT subscription_status FROM bakeries WHERE id = ?`).get(bakeryRow.id) as { subscription_status: string };
    expect(pastDueRow.subscription_status).toBe("past_due");

    const cancelRes = await app.request(
      "/api/owner/subscription/cancel",
      { method: "POST", headers: { cookie: ownerCookie } },
      env
    );
    expect(cancelRes.status).toBe(200);

    const renAfterCancel = await app.request(
      "/api/webhooks/subscription-renewal",
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-webhook-secret": "test-secured-key" },
        body: JSON.stringify({
          bakeryId: bakeryRow.id,
          transactionId: "REN-TXN-1003",
          plan: "pro",
          amount: 1500,
          outcome: "successful",
        }),
      },
      env
    );
    expect(renAfterCancel.status).toBe(409);
  });
});
