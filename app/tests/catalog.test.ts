import { afterEach, describe, expect, it } from "vitest";
import { MAX_IMAGE_BYTES } from "../shared/catalog.ts";
import type { WorkerBindings } from "../worker/auth/index.ts";
import { createApp } from "../worker/index.ts";
import { createTestD1 } from "./helpers/mock-d1.ts";
import { createTestR2 } from "./helpers/mock-r2.ts";

const TEST_ORIGIN = "http://localhost:5173";
const TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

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

describe("Phase 04 Catalog limits (T05) and R2 Media security (T06)", () => {
  let closeDb: (() => void) | null = null;

  afterEach(() => {
    closeDb?.();
    closeDb = null;
  });

  async function setupBakeries() {
    const { db, sqlite } = createTestD1();
    const { bucket, objects } = createTestR2();
    closeDb = () => sqlite.close();

    const env: WorkerBindings = {
      DB: db,
      MEDIA: bucket,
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

    // Create Sara Bakes (Free) and Cocoa House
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
          phone: "0300-2222222",
          accent: "#4E2A1E",
          about: "Cocoa House signature chocolate fudge cakes.",
        }),
      },
      env
    );

    sqlite.prepare(`UPDATE bakeries SET status = 'approved' WHERE slug IN ('sara-bakes', 'cocoa-house')`).run();

    // Create one category for Sara
    const catRes = await app.request(
      "/api/owner/categories",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: saraCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ name: "Cakes" }),
      },
      env
    );
    expect(catRes.status).toBe(201);
    const saraCatId = ((await catRes.json()) as { data: { id: string } }).data.id;

    return { app, env, saraCookie, cocoaCookie, saraCatId, objects };
  }

  it("enforces Free plan 5-active-product cap on creation and reactivation (T05)", async () => {
    const { app, env, saraCookie, saraCatId } = await setupBakeries();

    const createdIds: string[] = [];
    for (let i = 1; i <= 5; i += 1) {
      const res = await app.request(
        "/api/owner/products",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            cookie: saraCookie,
            origin: TEST_ORIGIN,
          },
          body: JSON.stringify({
            categoryId: saraCatId,
            name: `Free Cake ${i}`,
            variants: [{ label: "1 lb", price: 1000 + i * 100 }],
          }),
        },
        env
      );
      expect(res.status).toBe(201);
      createdIds.push(((await res.json()) as { data: { id: string } }).data.id);
    }

    // 6th active product must be rejected with 403 PLAN_LIMIT_REACHED
    const sixth = await app.request(
      "/api/owner/products",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: saraCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({
          categoryId: saraCatId,
          name: "Sixth Cake",
          variants: [{ label: "1 lb", price: 1800 }],
        }),
      },
      env
    );
    expect(sixth.status).toBe(403);
    const sixthBody = (await sixth.json()) as { error: { code: string } };
    expect(sixthBody.error.code).toBe("PLAN_LIMIT_REACHED");

    // Archive one product, then create an inactive 6th product
    const archiveRes = await app.request(
      `/api/owner/products/${createdIds[0]}`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: saraCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ active: false }),
      },
      env
    );
    expect(archiveRes.status).toBe(200);

    // Creating a new active product now succeeds (5 active total)
    const replacementRes = await app.request(
      "/api/owner/products",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: saraCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({
          categoryId: saraCatId,
          name: "Replacement Cake",
          variants: [{ label: "1 lb", price: 1900 }],
        }),
      },
      env
    );
    expect(replacementRes.status).toBe(201);

    // Reactivating the archived product while at 5/5 must be rejected
    const reactivateRes = await app.request(
      `/api/owner/products/${createdIds[0]}`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: saraCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({ active: true }),
      },
      env
    );
    expect(reactivateRes.status).toBe(403);
    const reactivateBody = (await reactivateRes.json()) as { error: { code: string } };
    expect(reactivateBody.error.code).toBe("PLAN_LIMIT_REACHED");
  });

  it("validates JPEG/PNG/WebP signatures, 3 MiB limit, and blocks foreign media attachment (T06)", async () => {
    const { app, env, saraCookie, cocoaCookie, saraCatId, objects } = await setupBakeries();

    async function upload(
      cookie: string,
      bytes: Uint8Array,
      filename: string,
      mime: string,
      kind = "product"
    ) {
      const form = new FormData();
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      form.append("file", new File([copy.buffer], filename, { type: mime }));
      form.append("kind", kind);
      return app.request(
        "/api/owner/media",
        {
          method: "POST",
          headers: { cookie, origin: TEST_ORIGIN },
          body: form,
        },
        env
      );
    }

    // 1. Valid JPEG, PNG, WebP uploads succeed
    const jpegRes = await upload(saraCookie, JPEG_BYTES, "cake.jpg", "image/jpeg");
    expect(jpegRes.status).toBe(201);
    const pngRes = await upload(saraCookie, PNG_BYTES, "cake.png", "image/png");
    expect(pngRes.status).toBe(201);
    const webpRes = await upload(saraCookie, WEBP_BYTES, "cake.webp", "image/webp");
    expect(webpRes.status).toBe(201);
    expect(objects.size).toBe(3);

    // 2. Invalid file signature is rejected (422 INVALID_FILE_SIGNATURE)
    const badBytes = new TextEncoder().encode("not-a-real-image");
    const badRes = await upload(saraCookie, badBytes, "fake.jpg", "image/jpeg");
    expect(badRes.status).toBe(422);
    const badBody = (await badRes.json()) as { error: { code: string } };
    expect(badBody.error.code).toBe("INVALID_FILE_SIGNATURE");

    // 3. Oversized file (> 3 MiB) is rejected (413 FILE_TOO_LARGE)
    const oversized = new Uint8Array(MAX_IMAGE_BYTES + 1);
    oversized.set(JPEG_BYTES, 0);
    const bigRes = await upload(saraCookie, oversized, "huge.jpg", "image/jpeg");
    expect(bigRes.status).toBe(413);
    const bigBody = (await bigRes.json()) as { error: { code: string } };
    expect(bigBody.error.code).toBe("FILE_TOO_LARGE");

    // 4. Cocoa uploads a product photo; Sara cannot attach Cocoa's media ID
    const cocoaMediaRes = await upload(cocoaCookie, PNG_BYTES, "cocoa.png", "image/png");
    expect(cocoaMediaRes.status).toBe(201);
    const cocoaMediaId = ((await cocoaMediaRes.json()) as { data: { id: string } }).data.id;

    const attachForeign = await app.request(
      "/api/owner/products",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: saraCookie,
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({
          categoryId: saraCatId,
          name: "Foreign Photo Cake",
          imageId: cocoaMediaId,
          variants: [{ label: "1 lb", price: 1500 }],
        }),
      },
      env
    );
    expect(attachForeign.status).toBe(404);
  });
});
