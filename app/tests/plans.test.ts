import { describe, expect, it } from "vitest";
import { normalizeSlug } from "../shared/bakery.ts";
import { DEMO_BAKERIES, PLAN_LIST, formatPkr } from "../shared/plans.ts";

describe("BakeFlow shared plans and helpers", () => {
  it("matches the documented 3-tier plan matrix", () => {
    expect(PLAN_LIST).toHaveLength(3);

    const [free, pro, premium] = PLAN_LIST;
    expect(free).toMatchObject({
      id: "free",
      monthlyPricePkr: 0,
      activeProductLimit: 5,
      customRequestsEnabled: false,
      galleryEnabled: false,
    });
    expect(pro).toMatchObject({
      id: "pro",
      monthlyPricePkr: 1499,
      activeProductLimit: 30,
      customRequestsEnabled: true,
      galleryEnabled: true,
    });
    expect(premium).toMatchObject({
      id: "premium",
      monthlyPricePkr: 2999,
      activeProductLimit: null,
      customRequestsEnabled: true,
      galleryEnabled: true,
    });
  });

  it("formats PKR integers and normalizes bakery slugs", () => {
    expect(formatPkr(0)).toContain("0");
    expect(formatPkr(1499)).toMatch(/1,499/);
    expect(formatPkr(2800)).toMatch(/2,800/);

    expect(normalizeSlug("  Cocoa House! ")).toBe("cocoa-house");
    expect(normalizeSlug("Sara's Bakes & Cakes")).toBe("sara-s-bakes-cakes");
    expect(normalizeSlug("a".repeat(55))).toHaveLength(40);
  });

  it("exposes Sara Bakes and Cocoa House demo previews", () => {
    expect(DEMO_BAKERIES.map((shop) => shop.slug)).toEqual(["sara-bakes", "cocoa-house"]);
  });
});
