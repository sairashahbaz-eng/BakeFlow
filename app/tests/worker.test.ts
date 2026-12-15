import { describe, expect, it } from "vitest";
import worker, { createApp } from "../worker/index.ts";

describe("Worker API routes (Phase 01)", () => {
  it("returns ok JSON 200 on GET /api/health", async () => {
    const app = createApp();
    const res = await app.request("/api/health", undefined, {
      ENVIRONMENT: "local",
    } as never);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");

    const body = (await res.json()) as {
      data: { ok: boolean; service: string; phase: string; environment: string };
    };
    expect(body).toEqual({
      data: {
        ok: true,
        service: "bakeflow",
        phase: "02-identity",
        environment: "local",
      },
    });
  });

  it("defaults environment to local when binding is omitted", async () => {
    const res = await worker.fetch(
      new Request("http://127.0.0.1/api/health"),
      {} as never,
      {} as ExecutionContext
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { environment: string } };
    expect(body.data.environment).toBe("local");
  });

  it("returns JSON 404 for unknown /api/* paths", async () => {
    const app = createApp();

    const getRes = await app.request("/api/does-not-exist");
    expect(getRes.status).toBe(404);
    expect(getRes.headers.get("content-type")).toContain("application/json");
    const getBody = (await getRes.json()) as {
      error: { code: string; message: string };
    };
    expect(getBody.error.code).toBe("NOT_FOUND");
    expect(getBody.error.message).toContain("/api/does-not-exist");

    const postRes = await app.request("/api/orders", { method: "POST" });
    expect(postRes.status).toBe(404);
    const postBody = (await postRes.json()) as { error: { code: string } };
    expect(postBody.error.code).toBe("NOT_FOUND");
  });
});
