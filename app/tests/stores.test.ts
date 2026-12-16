import { afterEach, describe, expect, it } from "vitest";
import { normalizeSlug } from "../shared/bakery.ts";
import type { WorkerBindings } from "../worker/auth/index.ts";
import { createApp } from "../worker/index.ts";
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

describe("Phase 03 Bakery onboarding, approval, publication, and isolation (T03, T04)", () => {
  let closeDb: (() => void) | null = null;

  afterEach(() => {
    closeDb?.();
    closeDb = null;
  });

  async function setupActors() {
    const { db, sqlite } = createTestD1();
    closeDb = () => sqlite.close();
    const env: WorkerBindings = {
      DB: db,
      MEDIA: {} as R2Bucket,
      BETTER_AUTH_URL: TEST_ORIGIN,
      BETTER_AUTH_SECRET: TEST_SECRET,
      ENVIRONMENT: "local",
    };
    const app = createApp();

    async function registerAndCookie(user: {
      name: string;
      email: string;
      password: string;
    }) {
      const signup = await app.request(
        "/api/auth/sign-up/email",
        {
          method: "POST",
          headers: { "content-type": "application/json", origin: TEST_ORIGIN },
          body: JSON.stringify(user),
        },
        env
      );
      expect(signup.status).toBe(200);

      const login = await app.request(
        "/api/auth/sign-in/email",
        {
          method: "POST",
          headers: { "content-type": "application/json", origin: TEST_ORIGIN },
          body: JSON.stringify({ email: user.email, password: user.password }),
        },
        env
      );
      expect(login.status).toBe(200);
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
      .run("adm_test_1", adminRow.id);

    return { app, env, saraCookie, cocoaCookie, adminCookie };
  }

  it("normalizes slugs to lowercase internal hyphens with 40-char cap", () => {
    expect(normalizeSlug("  Sara's Bakes!!  ")).toBe("sara-s-bakes");
    expect(normalizeSlug("A---B---C")).toBe("a-b-c");
    expect(normalizeSlug("long-bakery-name-with-lots-of-characters-here-extra")).toHaveLength(
      40
    );
  });

  it("enforces duplicate slug 409, second-shop 409, hidden pending, independent publish, and suspension (T03)", async () => {
    const { app, env, saraCookie, cocoaCookie, adminCookie } = await setupActors();

    // Sara creates sara-bakes
    const createSara = await app.request(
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
          slug: "Sara-Bakes",
          city: "Lahore",
          phone: "0300-1111111",
          accent: "#8A3B63",
          about: "Home-baked cupcakes, tea cakes, and brownies in Lahore.",
        }),
      },
      env
    );
    expect(createSara.status).toBe(201);
    const saraBody = (await createSara.json()) as {
      data: { id: string; slug: string; status: string; published: boolean; plan: string };
    };
    expect(saraBody.data).toMatchObject({
      slug: "sara-bakes",
      status: "pending",
      published: false,
      plan: "free",
    });

    // Sara cannot create a second shop
    const secondShop = await app.request(
      "/api/bakery",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: saraCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({
          name: "Sara Second",
          slug: "sara-second",
          city: "Lahore",
          phone: "0300-1111111",
          accent: "#633054",
          about: "Another bakery that should be blocked.",
        }),
      },
      env
    );
    expect(secondShop.status).toBe(409);

    // Cocoa submitting duplicate slug sara-bakes gets 409
    const dupSlug = await app.request(
      "/api/bakery",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({
          name: "Fake Sara",
          slug: "SARA BAKES",
          city: "Karachi",
          phone: "0300-2222222",
          accent: "#4B2C20",
          about: "Attempting to reuse an already registered slug.",
        }),
      },
      env
    );
    expect(dupSlug.status).toBe(409);
    const dupBody = (await dupSlug.json()) as { error: { code: string } };
    expect(dupBody.error.code).toBe("DUPLICATE_SLUG");

    // Pending store cannot be published and stays hidden from public endpoints
    const earlyPublish = await app.request(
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
    expect(earlyPublish.status).toBe(403);

    const hiddenPublic = await app.request("/api/stores/sara-bakes", undefined, env);
    expect(hiddenPublic.status).toBe(404);

    // Slug is frozen after creation
    const changeSlug = await app.request(
      "/api/owner/store",
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: saraCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ slug: "sara-renamed" }),
      },
      env
    );
    expect(changeSlug.status).toBe(409);

    // Admin approves sara-bakes; publication remains independent (still hidden!)
    const approveSara = await app.request(
      `/api/admin/bakeries/${saraBody.data.id}`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: adminCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ action: "approve" }),
      },
      env
    );
    expect(approveSara.status).toBe(200);
    const approvedData = (await approveSara.json()) as {
      data: { status: string; published: boolean };
    };
    expect(approvedData.data).toMatchObject({ status: "approved", published: false });
    expect((await app.request("/api/stores/sara-bakes", undefined, env)).status).toBe(404);

    // Approved owner publishes their own store
    const publishSara = await app.request(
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
    expect(publishSara.status).toBe(200);

    const publicSara = await app.request("/api/stores/sara-bakes", undefined, env);
    expect(publicSara.status).toBe(200);
    const publicJson = (await publicSara.json()) as {
      data: { name: string; slug: string; accent: string };
    };
    expect(publicJson.data).toMatchObject({
      name: "Sara Bakes",
      slug: "sara-bakes",
      accent: "#8A3B63",
    });

    // Suspension removes store from public browsing and blocks owner edits
    const suspendSara = await app.request(
      `/api/admin/bakeries/${saraBody.data.id}`,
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
    expect(suspendSara.status).toBe(200);
    expect((await app.request("/api/stores/sara-bakes", undefined, env)).status).toBe(404);

    const suspendedEdit = await app.request(
      "/api/owner/store",
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: saraCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ city: "Islamabad" }),
      },
      env
    );
    expect(suspendedEdit.status).toBe(403);

    // Reinstatement restores prior publication flag
    const reinstateSara = await app.request(
      `/api/admin/bakeries/${saraBody.data.id}`,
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
    expect(reinstateSara.status).toBe(200);
    expect((await app.request("/api/stores/sara-bakes", undefined, env)).status).toBe(200);
  });

  it("isolates Sara and Cocoa owner endpoints and supports rejection + resubmission (T04)", async () => {
    const { app, env, saraCookie, cocoaCookie, adminCookie } = await setupActors();

    // Sara creates sara-bakes; Cocoa creates cocoa-house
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
          phone: "0300-1111111",
          accent: "#8A3B63",
          about: "Sara Bakes handcrafted cupcakes and tea cakes.",
        }),
      },
      env
    );

    const createCocoa = await app.request(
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
          phone: "0300-2222222",
          accent: "#4E2A1E",
          about: "Cocoa House signature fudge cakes and celebration orders.",
        }),
      },
      env
    );
    expect(createCocoa.status).toBe(201);
    const cocoaBody = (await createCocoa.json()) as { data: { id: string } };

    // Admin rejects Cocoa first, Cocoa revises & resubmits, then Admin approves + upgrades plan
    const rejectCocoa = await app.request(
      `/api/admin/bakeries/${cocoaBody.data.id}`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: adminCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({
          action: "reject",
          rejectionReason: "Add delivery city details in about text.",
        }),
      },
      env
    );
    expect(rejectCocoa.status).toBe(200);

    const cocoaResubmit = await app.request(
      "/api/owner/store",
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: cocoaCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({
          about: "Cocoa House signature fudge cakes across Karachi neighborhoods.",
          resubmit: true,
        }),
      },
      env
    );
    expect(cocoaResubmit.status).toBe(200);
    expect(
      ((await cocoaResubmit.json()) as { data: { status: string } }).data.status
    ).toBe("pending");

    // Admin approves Cocoa (and sets Premium) and approves Sara
    const adminList = (await (
      await app.request(
        "/api/admin/bakeries",
        { headers: { cookie: adminCookie } },
        env
      )
    ).json()) as { data: Array<{ id: string; slug: string }> };

    const saraId = adminList.data.find((b) => b.slug === "sara-bakes")!.id;
    await app.request(
      `/api/admin/bakeries/${saraId}`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: adminCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ action: "approve" }),
      },
      env
    );
    await app.request(
      `/api/admin/bakeries/${cocoaBody.data.id}`,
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

    // Sara session reads/edits ONLY Sara Bakes; strict schema rejects smuggling bakeryId
    const smuggledUpdate = await app.request(
      "/api/owner/store",
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: saraCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({
          id: cocoaBody.data.id,
          name: "Hijacked Cocoa",
        }),
      },
      env
    );
    expect(smuggledUpdate.status).toBe(422);

    const saraOwn = (await (
      await app.request(
        "/api/owner/store",
        { headers: { cookie: saraCookie } },
        env
      )
    ).json()) as { data: { slug: string } };
    expect(saraOwn.data.slug).toBe("sara-bakes");

    // Both owners independently publish their own stores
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

    const publicList = (await (
      await app.request("/api/stores", undefined, env)
    ).json()) as { data: Array<{ slug: string; name: string; plan: string }> };
    expect(publicList.data.map((s) => s.slug)).toEqual(["sara-bakes", "cocoa-house"]);

    const cocoaPublic = (await (
      await app.request("/api/stores/cocoa-house", undefined, env)
    ).json()) as { data: { name: string; city: string; plan: string } };
    expect(cocoaPublic.data).toMatchObject({
      name: "Cocoa House",
      city: "Karachi",
      plan: "premium",
    });
  });
});
