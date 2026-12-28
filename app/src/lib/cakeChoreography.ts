export type StoryTheme = "cream" | "cocoa" | "caramel" | "plum" | "ivory";

export type ChapterHighlightIcon =
  | "store"
  | "palette"
  | "sparkles"
  | "clipboard"
  | "shield"
  | "wallet"
  | "radar"
  | "message"
  | "award"
  | "clock";

export interface ChapterHighlight {
  title: string;
  detail: string;
  icon: ChapterHighlightIcon;
}

export interface CakeChapter {
  id: string;
  number: string;
  shortLabel: string;
  theme: StoryTheme;
  eyebrow: string;
  title: string;
  description: string;
  highlights: readonly ChapterHighlight[];
  ctaLabel?: string;
  ctaTo?: string;
}

export const CAKE_CHAPTERS: readonly CakeChapter[] = [
  {
    id: "hero",
    number: "01",
    shortLabel: "Sponge",
    theme: "cream",
    eyebrow: "Built for Independent Bakeries",
    title: "Launch Your Bakery Storefront. Keep Every Rupee.",
    description:
      "Give your bakery a refined online menu, structured custom cake quotes, verified deposit tracking, and live order updates — with zero marketplace commission.",
    highlights: [
      {
        title: "Zero Commission",
        detail: "Direct orders straight to your kitchen.",
        icon: "shield",
      },
      {
        title: "Built For Pakistan",
        detail: "PKR pricing, local areas & WhatsApp.",
        icon: "store",
      },
    ],
    ctaLabel: "Get Your Store Running",
    ctaTo: "/register",
  },
  {
    id: "storefront",
    number: "02",
    shortLabel: "Ganache",
    theme: "cocoa",
    eyebrow: "Rich Branded Storefronts",
    title: "Menu Pages That Look As Good As You Bake.",
    description:
      "Pour your signature brand identity into one crisp online menu. Showcase cakes, pastries, and gift boxes with live weight pricing and delivery zones.",
    highlights: [
      {
        title: "Brand Accent & Logo",
        detail: "Your colors, story, FAQ, and photo gallery.",
        icon: "palette",
      },
      {
        title: "Weights & Delivery Zones",
        detail: "Automatic PKR totals for every cake size.",
        icon: "sparkles",
      },
    ],
    ctaLabel: "See Live Bakeries",
    ctaTo: "#live-bakeries",
  },
  {
    id: "quotes",
    number: "03",
    shortLabel: "Buttercream",
    theme: "caramel",
    eyebrow: "Custom Cake Quotes",
    title: "Turn Inspiration Briefs Into Confirmed Orders.",
    description:
      "Stop losing orders in crowded chat threads. Customers share occasion details, flavors, weight, and reference photos — you reply with one clear quote.",
    highlights: [
      {
        title: "Structured Cake Briefs",
        detail: "Flavors, shape, frosting, message & budget.",
        icon: "clipboard",
      },
      {
        title: "Instant Advance Quotes",
        detail: "One-tap accept converts quotes into orders.",
        icon: "message",
      },
    ],
    ctaLabel: "Compare Plans",
    ctaTo: "#pricing",
  },
  {
    id: "deposits",
    number: "04",
    shortLabel: "Garnish",
    theme: "plum",
    eyebrow: "Verified Payments",
    title: "Every Deposit & Balance Accounted For.",
    description:
      "Accept bank transfers, JazzCash, Easypaisa receipts, or cash on delivery. Only owner-verified payments reduce the balance due, keeping your books spotless.",
    highlights: [
      {
        title: "Manual Receipt Proofs",
        detail: "Private uploads reviewed in one queue.",
        icon: "shield",
      },
      {
        title: "Verified Balance Ledger",
        detail: "Unpaid, partial & paid statuses stay exact.",
        icon: "wallet",
      },
    ],
    ctaLabel: "Explore Plans",
    ctaTo: "#pricing",
  },
  {
    id: "tracking",
    number: "05",
    shortLabel: "Served",
    theme: "ivory",
    eyebrow: "Live Order Tracking",
    title: "Customers Always Know When It’s Ready.",
    description:
      "Share a private tracking link so buyers follow every phase from Order Placed to Baking, Waiting for Rider, Dispatched, and Delivered — without repeated calls.",
    highlights: [
      {
        title: "Live Route Milestones",
        detail: "Visual progress bar for delivery & pickup.",
        icon: "radar",
      },
      {
        title: "Private Guest Tracking",
        detail: "Protected links keep contact info safe.",
        icon: "clock",
      },
    ],
    ctaLabel: "Preview Live Tracking",
    ctaTo: "/track",
  },
] as const;

export interface CakeLayerPose {
  y: number;
  originY: number;
  scale: number;
  visible: boolean;
  spin: number;
}

export interface ChapterScrollSnapshot {
  /** Normalized viewport-height offset: <0 entering from below, 0 pinned STILL, >0 exiting up. */
  sceneOffsetNorm: number;
  /** Dwell progress [0, 1] strictly while this section is pinned stationary on screen. */
  dwellProgress: number;
}

export interface StoryScrollState {
  overallProgress: number;
  activeChapterIndex: number;
  chapters: ChapterScrollSnapshot[];
}

export interface CakePose {
  progress: number;
  activeChapterIndex: number;
  groupRotation: [number, number, number];
  /** Smooth camera elevation angle in radians (high-angle Hero -> 3/4 chapters -> served finale). */
  cameraElevation: number;
  groupY: number;
  landingSquashY: number;
  landingDipY: number;
  ganachePourProgress: number;
  /** Per-chapter normalized viewport offsets (length 5) for 1:1 pixel-locked scene pinning. */
  sceneOffsetsNorm: readonly number[];
  baseTier: CakeLayerPose;
  fillingAndDrip: CakeLayerPose;
  upperTier: CakeLayerPose;
  toppings: CakeLayerPose;
  cakeStand: CakeLayerPose;
}

// Strictly off-screen vertical drop/rise origins outside full 100vh frustum
// (camera z = 8.6, fov = 35, root scale = 0.88)
export const DROP_ORIGIN_UPPER_TIER = 5.4;
export const DROP_ORIGIN_TOPPINGS = 5.6;
export const RISE_ORIGIN_STAND = -5.2;

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Smooth linear-blended scroll curve so layers travel visibly across full screen height. */
function scrollTravelCurve(t: number): number {
  const c = clamp01(t);
  const s = c * c * (3 - 2 * c);
  return c + (s - c) * 0.35;
}

/**
 * Compute normalized [0, 1] scroll progress for a story container relative to viewport.
 */
export function computeScrollProgress(
  containerTop: number,
  containerHeight: number,
  viewportHeight: number
): number {
  const scrollable = containerHeight - viewportHeight;
  if (!Number.isFinite(containerTop) || !Number.isFinite(scrollable) || scrollable <= 0) {
    return 0;
  }
  return clamp01(-containerTop / scrollable);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function createInitialStoryState(): StoryScrollState {
  return {
    overallProgress: 0,
    activeChapterIndex: 0,
    chapters: CAKE_CHAPTERS.map((_, idx) => ({
      sceneOffsetNorm: idx === 0 ? 0 : -idx,
      dwellProgress: 0,
    })),
  };
}

/**
 * Two-phase pinned scroll snapshot for one chapter band:
 * - Entering (rectTop > 0): sceneOffsetNorm < 0 (1:1 locked to band rising from below), dwell = 0.
 * - Dwelling (0 <= -rectTop <= dwellSpan): sceneOffsetNorm = 0 (100% STILL!), dwell scrubs 0 -> 1.
 * - Exiting (-rectTop > dwellSpan): sceneOffsetNorm > 0 (1:1 locked to band exiting up), dwell = 1.
 */
export function computeChapterScrollSnapshot(
  rectTop: number,
  rectHeight: number,
  viewportHeight: number
): ChapterScrollSnapshot {
  const vh = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 800;
  const top = Number.isFinite(rectTop) ? rectTop : 0;
  const height = Number.isFinite(rectHeight) && rectHeight > 0 ? rectHeight : vh;
  const dwellSpan = Math.max(0, height - vh);

  if (top > 0) {
    return {
      sceneOffsetNorm: -(top / vh),
      dwellProgress: 0,
    };
  }

  const scrolledPast = -top;
  if (scrolledPast <= dwellSpan) {
    return {
      sceneOffsetNorm: 0,
      dwellProgress: dwellSpan > 0 ? clamp01(scrolledPast / dwellSpan) : 1,
    };
  }

  return {
    sceneOffsetNorm: (scrolledPast - dwellSpan) / vh,
    dwellProgress: 1,
  };
}

export function computeStoryScrollState(
  rects: ReadonlyArray<{ top: number; height: number }>,
  viewportHeight: number
): StoryScrollState {
  const count = CAKE_CHAPTERS.length;
  const chapters: ChapterScrollSnapshot[] = [];

  for (let i = 0; i < count; i++) {
    const r = rects[i];
    if (!r) {
      chapters.push({ sceneOffsetNorm: i === 0 ? 0 : -i, dwellProgress: 0 });
    } else {
      chapters.push(computeChapterScrollSnapshot(r.top, r.height, viewportHeight));
    }
  }

  // Active chapter is the deepest band whose top has crossed the vertical midpoint
  let activeChapterIndex = 0;
  for (let i = 0; i < count; i++) {
    const r = rects[i];
    if (r && r.top <= viewportHeight * 0.45) {
      activeChapterIndex = i;
    }
  }

  const first = rects[0];
  const last = rects[Math.min(count - 1, rects.length - 1)];
  let overallProgress = 0;
  if (first && last) {
    const totalSpan = last.top + last.height - first.top - viewportHeight;
    overallProgress = totalSpan > 0 ? clamp01(-first.top / totalSpan) : 0;
  }

  return {
    overallProgress,
    activeChapterIndex,
    chapters,
  };
}

function makeDropLayer(
  rawT: number,
  originY: number,
  startSpin: number
): CakeLayerPose {
  const travel = scrollTravelCurve(rawT);
  return {
    y: lerp(originY, 0, travel),
    originY,
    scale: 1, // Always 1:1 scale — true edge-to-edge drop/rise, zero spawning
    visible: rawT > 0.001,
    spin: lerp(startSpin, 0, travel),
  };
}

function impactPulse(t: number, center: number, halfWidth: number): number {
  const d = Math.abs(t - center) / halfWidth;
  if (d >= 1) return 0;
  return Math.pow(Math.cos(d * Math.PI * 0.5), 2);
}

/**
 * Compute deterministic cake & scene poses using strict SETTLE-THEN-DROP sequencing:
 * Inside each chapter's stationary dwell [0..1]:
 *   - 0.00 -> 0.18: cake settles gently onto the stationary tabletop (next drop has NOT started!)
 *   - 0.18 -> 0.92: with scene props 100% STILL and cake settled, the ingredient pours/drops from top.
 */
export function computeCakePoseFromStory(
  story: StoryScrollState,
  reducedMotion = false
): CakePose {
  const chapters = story.chapters;
  const activeChapterIndex = Math.max(
    0,
    Math.min(CAKE_CHAPTERS.length - 1, story.activeChapterIndex)
  );
  const progress = clamp01(story.overallProgress);

  if (reducedMotion) {
    return {
      progress,
      activeChapterIndex,
      groupRotation: [0, 0.35, 0],
      cameraElevation: 0.26,
      groupY: activeChapterIndex === 4 ? 0.42 : 0.12,
      landingSquashY: 1,
      landingDipY: 0,
      ganachePourProgress: 1,
      sceneOffsetsNorm: CAKE_CHAPTERS.map((_, i) => (i === activeChapterIndex ? 0 : -10)),
      baseTier: { y: 0, originY: 0, scale: 1, visible: true, spin: 0 },
      fillingAndDrip: { y: 0, originY: 0, scale: 1, visible: true, spin: 0 },
      upperTier: { y: 0, originY: DROP_ORIGIN_UPPER_TIER, scale: 1, visible: true, spin: 0 },
      toppings: { y: 0, originY: DROP_ORIGIN_TOPPINGS, scale: 1, visible: true, spin: 0 },
      cakeStand: { y: 0, originY: RISE_ORIGIN_STAND, scale: 1, visible: true, spin: 0 },
    };
  }

  const c1 = chapters[1] ?? { sceneOffsetNorm: -1, dwellProgress: 0 };
  const c2 = chapters[2] ?? { sceneOffsetNorm: -2, dwellProgress: 0 };
  const c3 = chapters[3] ?? { sceneOffsetNorm: -3, dwellProgress: 0 };
  const c4 = chapters[4] ?? { sceneOffsetNorm: -4, dwellProgress: 0 };

  // Clamp Chapter 5's scene offset <= 0 so once the Porcelain Ivory stand & counter lock
  // at 0, scrolling past Chapter 5 never pushes the plate upward through the cake.
  const c4ClampedOffset = Math.min(0, c4.sceneOffsetNorm);
  const sceneOffsetsNorm = CAKE_CHAPTERS.map((_, i) =>
    i === 4 ? c4ClampedOffset : (chapters[i]?.sceneOffsetNorm ?? -i)
  );

  // Strict Settle-Then-Drop inside each stationary chapter dwell [0.18 -> 0.92]
  const ganachePourProgress = clamp01((c1.dwellProgress - 0.18) / 0.74);
  const upperT = clamp01((c2.dwellProgress - 0.18) / 0.72);
  const toppingsT = clamp01((c3.dwellProgress - 0.18) / 0.72);
  const cakeLowerOnStandT = clamp01(c4.dwellProgress / 0.55);

  // Gentle vertical settle when entering each new stationary band (0.00 -> 0.18)
  const settleLift = (ch: ChapterScrollSnapshot): number => {
    if (ch.sceneOffsetNorm < 0 && ch.sceneOffsetNorm > -1.0) {
      // Slightly raised while next tabletop glides into frame
      return (1 - Math.abs(ch.sceneOffsetNorm)) * 0.34;
    }
    if (ch.sceneOffsetNorm === 0 && ch.dwellProgress < 0.18) {
      return (1 - scrollTravelCurve(ch.dwellProgress / 0.18)) * 0.34;
    }
    return 0;
  };

  // In Chapter 5 (Ivory), hold finished cake raised at 1.05 while the stationary plate
  // enters, then lower cleanly to 0.42 during dwell 0.00 -> 0.55 and stay seated after.
  let standLift = 0;
  if (c4ClampedOffset < 0 && c4ClampedOffset > -1.0) {
    standLift = (1 - Math.abs(c4ClampedOffset)) * 1.05;
  } else if (c4ClampedOffset === 0) {
    standLift = lerp(1.05, 0.42, scrollTravelCurve(cakeLowerOnStandT));
  }

  const groupY = Math.max(
    settleLift(c1),
    settleLift(c2),
    settleLift(c3),
    standLift
  );

  // Tactile weight cushion right as each dropped tier or cake-on-stand finishes landing
  const impact = Math.max(
    impactPulse(c1.dwellProgress, 0.18, 0.06) * 0.55,
    impactPulse(c2.dwellProgress, 0.18, 0.06) * 0.5,
    impactPulse(c2.dwellProgress, 0.9, 0.07) * 0.95,
    impactPulse(c3.dwellProgress, 0.18, 0.06) * 0.45,
    impactPulse(c3.dwellProgress, 0.9, 0.07) * 0.75,
    impactPulse(c4.dwellProgress, 0.55, 0.08) * 0.8
  );
  const landingSquashY = 1 - impact * 0.025;
  const landingDipY = impact === 0 ? 0 : -impact * 0.024;

  // Camera orbits elevation angle while cake, tabletop props & shadows stay 100% level!
  const tilt1 = c1.sceneOffsetNorm < 0 ? clamp01(1 + c1.sceneOffsetNorm) : 1;
  const tiltFinal = c4.sceneOffsetNorm < 0 ? 0 : scrollTravelCurve(cakeLowerOnStandT);
  const cameraElevation = lerp(lerp(0.62, 0.28, tilt1), 0.2, tiltFinal);
  const rotY = lerp(0.15, Math.PI * 1.55, progress);

  // Ceramic stand belongs to Scene 05 and stays locked <= 0 (never slides up past 0)
  const standVisible = c4ClampedOffset > -1.35;
  const standOffsetY = c4ClampedOffset === 0 ? 0 : c4ClampedOffset * 5.2;

  return {
    progress,
    activeChapterIndex,
    groupRotation: [0, rotY, 0],
    cameraElevation,
    groupY,
    landingSquashY,
    landingDipY,
    ganachePourProgress,
    sceneOffsetsNorm,
    baseTier: {
      y: 0,
      originY: 0,
      scale: 1,
      visible: true,
      spin: 0,
    },
    fillingAndDrip: {
      y: 0,
      originY: 0,
      scale: 1,
      visible: ganachePourProgress > 0.002,
      spin: 0,
    },
    upperTier: makeDropLayer(upperT, DROP_ORIGIN_UPPER_TIER, -0.45),
    toppings: makeDropLayer(toppingsT, DROP_ORIGIN_TOPPINGS, 0.5),
    cakeStand: {
      y: standOffsetY,
      originY: RISE_ORIGIN_STAND,
      scale: 1,
      visible: standVisible,
      spin: 0,
    },
  };
}

/**
 * Convenience wrapper mapping flat normalized progress [0, 1] into StoryScrollState
 * for legacy callers and simple monotonic choreography checks.
 */
export function computeCakePose(rawProgress: number, reducedMotion = false): CakePose {
  const progress = clamp01(rawProgress);
  const count = CAKE_CHAPTERS.length;
  const scaled = progress * (count - 1);
  const activeIdx = Math.min(count - 1, Math.floor(scaled + 0.0001));

  const chapters: ChapterScrollSnapshot[] = CAKE_CHAPTERS.map((_, i) => {
    const start = i === 0 ? 0 : (i - 0.5) / (count - 1);
    const enterEnd = i === 0 ? 0 : (i - 0.15) / (count - 1);
    const dwellEnd = i === count - 1 ? 1 : (i + 0.5) / (count - 1);

    if (i === 0) {
      return {
        sceneOffsetNorm: progress <= 0.125 ? 0 : (progress - 0.125) * 4,
        dwellProgress: clamp01(progress / 0.125),
      };
    }

    if (progress < start) {
      return { sceneOffsetNorm: -1.5, dwellProgress: 0 };
    }
    if (progress < enterEnd) {
      return {
        sceneOffsetNorm: -1 + (progress - start) / Math.max(0.001, enterEnd - start),
        dwellProgress: 0,
      };
    }
    if (progress <= dwellEnd) {
      return {
        sceneOffsetNorm: 0,
        dwellProgress: clamp01((progress - enterEnd) / Math.max(0.001, dwellEnd - enterEnd)),
      };
    }
    return {
      sceneOffsetNorm: Math.min(1.5, (progress - dwellEnd) * 4),
      dwellProgress: 1,
    };
  });

  return computeCakePoseFromStory(
    {
      overallProgress: progress,
      activeChapterIndex: activeIdx,
      chapters,
    },
    reducedMotion
  );
}
