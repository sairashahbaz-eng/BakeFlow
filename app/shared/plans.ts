export type PlanId = "free" | "pro" | "premium";

export interface PlanDefinition {
  id: PlanId;
  name: string;
  monthlyPricePkr: number;
  activeProductLimit: number | null;
  customRequestsEnabled: boolean;
  galleryEnabled: boolean;
  reportsSummary: string;
  highlight: string;
}

export const PLAN_LIST: readonly PlanDefinition[] = [
  {
    id: "free",
    name: "Free",
    monthlyPricePkr: 0,
    activeProductLimit: 5,
    customRequestsEnabled: false,
    galleryEnabled: false,
    reportsSummary: "Totals only",
    highlight: "Start a local bakery page with up to 5 active items.",
  },
  {
    id: "pro",
    name: "Pro",
    monthlyPricePkr: 1499,
    activeProductLimit: 30,
    customRequestsEnabled: true,
    galleryEnabled: true,
    reportsSummary: "Totals only",
    highlight: "Unlock custom cake briefs, quotes, and a photo gallery.",
  },
  {
    id: "premium",
    name: "Premium",
    monthlyPricePkr: 2999,
    activeProductLimit: null,
    customRequestsEnabled: true,
    galleryEnabled: true,
    reportsSummary: "Totals and 7-day breakdown",
    highlight: "Unlimited active menu items plus 7-day sales reconciliation.",
  },
] as const;

export interface DemoBakeryPreview {
  slug: string;
  name: string;
  city: string;
  plan: PlanId;
  specialty: string;
  sampleItem: string;
  samplePricePkr: number;
  phaseStatus: string;
}

export const DEMO_BAKERIES: readonly DemoBakeryPreview[] = [
  {
    slug: "sara-bakes",
    name: "Sara Bakes",
    city: "Lahore",
    plan: "free",
    specialty: "Everyday cupcakes, tea cakes, and brownies",
    sampleItem: "Classic Brownie Box",
    samplePricePkr: 1200,
    phaseStatus: "Preview fixture — live store opens in Phase 05",
  },
  {
    slug: "cocoa-house",
    name: "Cocoa House",
    city: "Karachi",
    plan: "premium",
    specialty: "Celebration fudge cakes and custom tiered orders",
    sampleItem: "2 lb Signature Fudge Cake",
    samplePricePkr: 2800,
    phaseStatus: "Preview fixture — live store opens in Phase 05",
  },
] as const;

const pkrFormatter = new Intl.NumberFormat("en-PK", {
  style: "currency",
  currency: "PKR",
  maximumFractionDigits: 0,
});

/** Format an integer rupee amount using Pakistani locale conventions. */
export function formatPkr(amount: number): string {
  return pkrFormatter.format(Math.trunc(amount));
}

/** Normalize a bakery name into a lowercase URL-safe slug preview. */
export function toSlugPreview(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}
