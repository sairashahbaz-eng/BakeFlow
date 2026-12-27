import { describe, expect, it } from "vitest";
import type { WorkerBindings } from "../worker/auth/index.ts";
import { createApp } from "../worker/index.ts";
import { createEmailToken, sendBakeFlowEmail } from "../worker/lib/email.ts";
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

describe("BakeFlow Email System, Verification, Forgot Password & Owner Email Settings", () => {
  it("supports forgot-password end-to-end, email verification, owner email settings, and duplicate prevention", async () => {
    const { db, sqlite } = await createTestD1();
    const { bucket } = createTestR2();
    const env: WorkerBindings = {
      DB: db,
      MEDIA: bucket,
      BETTER_AUTH_URL: TEST_ORIGIN,
      BETTER_AUTH_SECRET: TEST_SECRET,
      SUPER_ADMIN_EMAIL: "superadmin@bakeflow.local",
    };
    const app = createApp();

    // 1. Register owner
    const signupRes = await app.request(
      "/api/auth/sign-up/email",
      {
        method: "POST",
        headers: { "content-type": "application/json", origin: TEST_ORIGIN },
        body: JSON.stringify({
          name: "Email Test Owner",
          email: "emailowner@bakeflow.local",
          password: "OldPassword123!",
        }),
      },
      env
    );
    expect(signupRes.status).toBe(200);
    const ownerCookie = extractCookies(signupRes);

    // 2. Create approved bakery
    const bakeryRes = await app.request(
      "/api/bakery",
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: ownerCookie },
        body: JSON.stringify({
          name: "Sweet Oven",
          slug: "sweet-oven",
          city: "Karachi",
          phone: "03001234567",
          about: "Fresh bakes",
          faq: "Order ahead",
          accent: "#D96C89",
        }),
      },
      env
    );
    expect(bakeryRes.status).toBe(201);
    sqlite.prepare(`UPDATE bakeries SET status = 'approved' WHERE slug = 'sweet-oven'`).run();

    // 3. Owner updates business email & public visibility
    const patchEmailRes = await app.request(
      "/api/owner/email-settings",
      {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie: ownerCookie },
        body: JSON.stringify({
          businessEmail: "hello@sweetoven.pk",
          businessEmailPublic: true,
          notificationEmail: "alerts@sweetoven.pk",
        }),
      },
      env
    );
    expect(patchEmailRes.status).toBe(200);

    const getSettingsRes = await app.request(
      "/api/owner/email-settings",
      { method: "GET", headers: { cookie: ownerCookie } },
      env
    );
    expect(getSettingsRes.status).toBe(200);
    const settingsJson = (await getSettingsRes.json()) as {
      data: { businessEmail: string; businessEmailVerified: boolean; notificationEmail: string };
    };
    expect(settingsJson.data.businessEmail).toBe("hello@sweetoven.pk");
    expect(settingsJson.data.businessEmailVerified).toBe(false);
    expect(settingsJson.data.notificationEmail).toBe("alerts@sweetoven.pk");

    // 4. Forgot password -> reset password -> login with new password
    const forgotRes = await app.request(
      "/api/auth/forgot-password",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "emailowner@bakeflow.local" }),
      },
      env
    );
    expect(forgotRes.status).toBe(200);

    const userRow = sqlite
      .prepare(`SELECT id FROM "user" WHERE email = 'emailowner@bakeflow.local'`)
      .get() as { id: string };
    const resetToken = await createEmailToken(db, {
      userId: userRow.id,
      email: "emailowner@bakeflow.local",
      purpose: "password_reset",
      ttlMinutes: 30,
    });

    const resetRes = await app.request(
      "/api/auth/reset-password",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: resetToken, password: "NewPassword123!" }),
      },
      env
    );
    expect(resetRes.status).toBe(200);

    // Single-use token: second attempt fails
    const reuseRes = await app.request(
      "/api/auth/reset-password",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: resetToken, password: "AnotherPassword123!" }),
      },
      env
    );
    expect(reuseRes.status).toBe(400);

    // Login with new password succeeds
    const loginNewRes = await app.request(
      "/api/auth/sign-in/email",
      {
        method: "POST",
        headers: { "content-type": "application/json", origin: TEST_ORIGIN },
        body: JSON.stringify({ email: "emailowner@bakeflow.local", password: "NewPassword123!" }),
      },
      env
    );
    expect(loginNewRes.status).toBe(200);

    // 5. Duplicate email prevention by event_key
    const firstSend = await sendBakeFlowEmail(
      { DB: db },
      {
        eventKey: "order-confirm-123",
        to: "customer@example.com",
        role: "customer",
        subject: "Order Confirmed",
        greeting: "Hi Customer,",
        heading: "Order Confirmed",
        bodyLines: ["Your order is confirmed."],
      }
    );
    expect(firstSend.status).toBe("skipped_unconfigured");

    const dupSend = await sendBakeFlowEmail(
      { DB: db },
      {
        eventKey: "order-confirm-123",
        to: "customer@example.com",
        role: "customer",
        subject: "Order Confirmed",
        greeting: "Hi Customer,",
        heading: "Order Confirmed",
        bodyLines: ["Your order is confirmed."],
      }
    );
    expect(dupSend.status).toBe("duplicate");

    // 6. Verify bakery creation triggered owner welcome + super_admin notification in email_deliveries
    const deliveries = sqlite
      .prepare(`SELECT event_key, recipient_email, recipient_role FROM email_deliveries`)
      .all() as Array<{ event_key: string; recipient_email: string; recipient_role: string }>;
    expect(deliveries.some((d) => d.event_key.startsWith("owner-welcome-") && d.recipient_email === "emailowner@bakeflow.local")).toBe(true);
    expect(deliveries.some((d) => d.event_key.startsWith("admin-new-bakery-") && d.recipient_email === "superadmin@bakeflow.local")).toBe(true);

    // 7. Gmail API failure is recorded as 'failed' without throwing
    const gmailFail = await sendBakeFlowEmail(
      {
        DB: db,
        GMAIL_CLIENT_ID: "test-client-id",
        GMAIL_CLIENT_SECRET: "test-client-secret",
        GMAIL_REFRESH_TOKEN: "invalid-refresh-token",
        EMAIL_FROM: "shahbazsaira7@gmail.com",
      },
      {
        eventKey: "gmail-fail-test-1",
        to: "customer@gmail.com",
        role: "customer",
        subject: "Test Gmail Failure",
        greeting: "Hi Customer,",
        heading: "Test",
        bodyLines: ["Testing Gmail API failure logging."],
      }
    );
    expect(gmailFail.status).toBe("failed");
  });
});
