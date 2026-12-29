import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Award,
  CakeSlice,
  Check,
  ChefHat,
  ChevronDown,
  CircleDot,
  ClipboardList,
  Clock,
  Cookie,
  Croissant,
  Gift,
  MapPin,
  MessageCircle,
  Palette,
  Radar,
  ShieldCheck,
  Sparkles,
  Store,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import type { PublicBakerySummary } from "../../shared/bakery.ts";
import { PLAN_LIST, formatPkr, type PlanId } from "../../shared/plans.ts";
const CakeCanvas3D = lazy(() =>
  import("../components/CakeCanvas3D.tsx").then((m) => ({ default: m.CakeCanvas3D }))
);
import { fetchPublicStores } from "../lib/api.ts";
import { useAuth } from "../lib/auth-hook.ts";
import {
  CAKE_CHAPTERS,
  computeStoryScrollState,
  createInitialStoryState,
  type ChapterHighlightIcon,
  type StoryScrollState,
} from "../lib/cakeChoreography.ts";

type StoresState =
  | { status: "loading" }
  | { status: "ready"; stores: PublicBakerySummary[] }
  | { status: "error"; message: string };

interface ShowcaseItem {
  name: string;
  image: string;
  alt: string;
  desc: string;
  icon: LucideIcon;
}

const SHOWCASE_ITEMS: readonly ShowcaseItem[] = [
  {
    name: "Signature Cakes",
    image: "/images/cakes-hero.jpg",
    alt: "Frosted chocolate celebration cake",
    desc: "Layered fudge, Oreo, and custom tiered celebration cakes with live weight pricing.",
    icon: CakeSlice,
  },
  {
    name: "Cupcakes & Boxes",
    image: "/images/cupcakes-hero.jpg",
    alt: "Assorted buttercream frosted cupcakes",
    desc: "Swirled buttercream assortments and event packs ready for pickup or delivery.",
    icon: Sparkles,
  },
  {
    name: "Artisan Pastries",
    image: "/images/croissants-cat.jpg",
    alt: "Golden freshly baked croissants",
    desc: "Flaky morning croissants and studio pastries baked fresh for daily slots.",
    icon: Croissant,
  },
  {
    name: "Cookies & Brownies",
    image: "/images/cookies-cat.jpg",
    alt: "Chocolate chip cookies and rich brownies",
    desc: "Chunky cookies, gooey fudge brownies, and snack boxes for everyday orders.",
    icon: Cookie,
  },
  {
    name: "Glazed Donuts",
    image: "/images/donuts-hero.jpg",
    alt: "Assorted glazed donuts with toppings",
    desc: "Classic glazed, filled, and sprinkle donut boxes built for quick ordering.",
    icon: CircleDot,
  },
  {
    name: "Festive Gift Hampers",
    image: "/images/giftbox-cat.jpg",
    alt: "Curated bakery gift box assortment",
    desc: "Birthday, Eid, wedding, and corporate gifting boxes wrapped with care.",
    icon: Gift,
  },
];

const PLAN_ICONS: Record<PlanId, LucideIcon> = {
  free: Store,
  pro: ChefHat,
  premium: Award,
};

const HIGHLIGHT_ICONS: Record<ChapterHighlightIcon, LucideIcon> = {
  store: Store,
  palette: Palette,
  sparkles: Sparkles,
  clipboard: ClipboardList,
  shield: ShieldCheck,
  wallet: Wallet,
  radar: Radar,
  message: MessageCircle,
  award: Award,
  clock: Clock,
};

function EditorialPatisserieSeal() {
  return (
    <div className="bf-editorial-seal" aria-hidden="true">
      <svg viewBox="0 0 180 180" className="bf-seal-svg">
        <defs>
          <path
            id="bfSealPath"
            d="M 90, 90 m -66, 0 a 66,66 0 1,1 132,0 a 66,66 0 1,1 -132,0"
          />
        </defs>
        <circle cx="90" cy="90" r="84" fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="1.2" />
        <circle cx="90" cy="90" r="52" fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="1.2" />
        <text className="bf-seal-text" fill="currentColor">
          <textPath href="#bfSealPath" startOffset="0%">
            HANDCRAFTED DAILY &bull; DIRECT FROM LOCAL BAKERIES &bull;
          </textPath>
        </text>
      </svg>
      <CakeSlice size={28} className="bf-seal-icon" />
    </div>
  );
}

export function HomePage() {
  const { me } = useAuth();
  const [storesState, setStoresState] = useState<StoresState>({ status: "loading" });
  const [activeChapter, setActiveChapter] = useState(0);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false
  );

  const storyRef = useRef<HTMLDivElement>(null);
  const chapterRefs = useRef<Array<HTMLElement | null>>([]);
  const storyStateRef = useRef<StoryScrollState>(createInitialStoryState());

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const updateScroll = () => {
      const rects = CAKE_CHAPTERS.map((_, i) => {
        const el = chapterRefs.current[i];
        if (!el) return { top: 0, height: window.innerHeight };
        const r = el.getBoundingClientRect();
        return { top: r.top, height: r.height };
      });
      const nextState = computeStoryScrollState(rects, window.innerHeight);
      storyStateRef.current = nextState;
      setActiveChapter((prev) =>
        prev === nextState.activeChapterIndex ? prev : nextState.activeChapterIndex
      );
    };

    updateScroll();
    window.addEventListener("scroll", updateScroll, { passive: true });
    window.addEventListener("resize", updateScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", updateScroll);
      window.removeEventListener("resize", updateScroll);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchPublicStores(controller.signal)
      .then((stores) => {
        if (!controller.signal.aborted) {
          setStoresState({ status: "ready", stores });
        }
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setStoresState({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "Could not load published bakeries.",
        });
      });
    return () => controller.abort();
  }, []);

  function getPlanCtaTarget(planId: PlanId): string {
    if (!me) {
      return `/register?plan=${planId}`;
    }
    if (planId === "free") {
      return "/setup";
    }
    return `/setup?plan=${planId}`;
  }

  function scrollToChapter(index: number) {
    const target = document.getElementById(`bf-chapter-${index}`);
    if (target) {
      target.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
    }
  }

  const currentChapter = CAKE_CHAPTERS[activeChapter] ?? CAKE_CHAPTERS[0]!;
  const activeTheme = currentChapter.theme;
  const isDarkStage =
    activeTheme === "cocoa" ||
    activeTheme === "caramel" ||
    activeTheme === "plum";

  return (
    <div className="bf-landing">
      {/* Scroll-Driven 3D Cake Assembly Story */}
      <div ref={storyRef} className="bf-story-wrapper">
        {/* Sticky 3D Stage pinned cleanly on right (desktop) / top (mobile) */}
        <div className="bf-story-canvas-track" aria-hidden="false">
          <div className="bf-story-stage">
            <div className="bf-story-stage-inner">
              <div
                className={`bf-story-halo bf-story-halo--${activeTheme}`}
                aria-hidden="true"
              />
              <Suspense fallback={null}>
                <CakeCanvas3D
                  storyStateRef={storyStateRef}
                  reducedMotion={reducedMotion}
                />
              </Suspense>

              {/* Sleek Bottom Chapter Pill Bar (echoing reference video) */}
              <div
                className={`bf-story-progress${isDarkStage ? " is-dark" : ""}`}
                role="tablist"
                aria-label="Cake story chapters"
              >
                <span className="bf-story-progress-label">
                  {currentChapter.number} &bull; {currentChapter.shortLabel}
                </span>
                <div className="bf-story-dots-row">
                  {CAKE_CHAPTERS.map((chapter, idx) => (
                    <button
                      key={chapter.id}
                      type="button"
                      role="tab"
                      aria-selected={idx === activeChapter}
                      aria-label={`Jump to chapter ${idx + 1}: ${chapter.shortLabel}`}
                      className={`bf-story-dot${idx === activeChapter ? " is-active" : ""}`}
                      onClick={() => scrollToChapter(idx)}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 5 Rich Full-Bleed Alternating Editorial Color Bands */}
        <div className="bf-story-bands">
          {CAKE_CHAPTERS.map((chapter, idx) => {
            const isHero = idx === 0;
            const isFinal = idx === CAKE_CHAPTERS.length - 1;
            const isDark =
              chapter.theme === "cocoa" ||
              chapter.theme === "caramel" ||
              chapter.theme === "plum";
            const ctaIsHash = chapter.ctaTo?.startsWith("#");

            return (
              <section
                key={chapter.id}
                id={`bf-chapter-${idx}`}
                ref={(el) => {
                  chapterRefs.current[idx] = el;
                }}
                className={`bf-story-band bf-story-band--${chapter.theme}${isHero ? " is-hero" : ""}`}
                aria-labelledby={`chapter-heading-${idx}`}
              >
                <div className="bf-story-band-sticky">
                  <div className="bf-band-bg-clip" aria-hidden="true">
                    <div className="bf-band-depth-shape" />
                    <span className="bf-chapter-num">{chapter.number}</span>
                  </div>

                  <div className="bf-container bf-story-band-inner">
                  <div className="bf-story-copy">
                    <span
                      className={`bf-story-eyebrow${isDark ? " is-dark" : ""}`}
                    >
                      {chapter.eyebrow}
                    </span>

                    {isHero ? (
                      <h1
                        id={`chapter-heading-${idx}`}
                        className="bf-hero-title"
                      >
                        {chapter.title}
                      </h1>
                    ) : (
                      <h2
                        id={`chapter-heading-${idx}`}
                        className="bf-story-title"
                      >
                        {chapter.title}
                      </h2>
                    )}

                    <p
                      className={
                        isHero ? "bf-hero-lead" : "bf-story-desc"
                      }
                    >
                      {chapter.description}
                    </p>

                    {/* Structured Value Highlights — fills every band with clear visual harmony */}
                    <div
                      className={`bf-chapter-highlights${isDark ? " is-dark" : ""}`}
                    >
                      {chapter.highlights.map((item) => {
                        const HIcon = HIGHLIGHT_ICONS[item.icon];
                        return (
                          <div key={item.title} className="bf-highlight-card">
                            <span className="bf-highlight-icon" aria-hidden="true">
                              <HIcon size={17} />
                            </span>
                            <div>
                              <strong>{item.title}</strong>
                              <span>{item.detail}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {isHero ? (
                      <>
                        <div className="bf-hero-cta-row">
                          <Link
                            to={me ? "/setup" : "/register"}
                            className="bf-btn bf-btn-primary bf-btn-lg"
                          >
                            <span>Get Your Store Running</span>
                            <ArrowRight size={18} aria-hidden="true" />
                          </Link>
                          <a
                            href="#live-bakeries"
                            className="bf-btn bf-btn-secondary bf-btn-lg"
                          >
                            <Store size={18} aria-hidden="true" />
                            <span>Explore Local Bakeries</span>
                          </a>
                        </div>

                        <button
                          type="button"
                          className="bf-scroll-cue"
                          onClick={() => scrollToChapter(1)}
                        >
                          <ChevronDown size={16} aria-hidden="true" />
                          <span>Scroll to drop each layer</span>
                        </button>
                      </>
                    ) : (
                      chapter.ctaLabel &&
                      chapter.ctaTo && (
                        <div className="bf-hero-cta-row">
                          {ctaIsHash ? (
                            <a
                              href={chapter.ctaTo}
                              className={`bf-btn ${isDark ? "bf-btn-light" : "bf-btn-primary"}`}
                            >
                              <span>{chapter.ctaLabel}</span>
                              <ArrowRight size={16} aria-hidden="true" />
                            </a>
                          ) : (
                            <Link
                              to={chapter.ctaTo}
                              className={`bf-btn ${isDark ? "bf-btn-light" : "bf-btn-primary"}`}
                            >
                              <span>{chapter.ctaLabel}</span>
                              <ArrowRight size={16} aria-hidden="true" />
                            </Link>
                          )}
                        </div>
                      )
                    )}

                    {isFinal && <EditorialPatisserieSeal />}
                  </div>
                </div>
                </div>
              </section>
            );
          })}
        </div>
      </div>

      {/* Band 6: What Bakeries Sell (Uncropped Studio-Matted Editorial Cards) */}
      <section
        id="specialties"
        className="bf-section-band bf-section-band--surface"
        aria-labelledby="specialties-heading"
      >
        <div className="bf-container">
          <div className="bf-section-head">
            <span className="bf-eyebrow">Made For Every Menu</span>
            <h2 id="specialties-heading" className="bf-band-heading">
              Built For Every Sweet Creation
            </h2>
            <p className="bf-band-sub">
              Whether you bake tiered celebration cakes or morning pastry boxes, BakeFlow frames every item cleanly and prices every weight automatically.
            </p>
          </div>

          <div className="bf-showcase-grid">
            {SHOWCASE_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <article key={item.name} className="bf-patisserie-card">
                  <div className="bf-card-media-frame">
                    <img
                      src={item.image}
                      alt={item.alt}
                      loading="lazy"
                      className="bf-card-media-img"
                    />
                  </div>
                  <div className="bf-patisserie-card-body">
                    <div className="bf-card-icon-row">
                      <span className="bf-card-icon-badge" aria-hidden="true">
                        <Icon size={18} />
                      </span>
                      <h3 className="bf-card-title">{item.name}</h3>
                    </div>
                    <p className="bf-card-copy">{item.desc}</p>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Band 7: Live Published Bakeries */}
      <section
        id="live-bakeries"
        className="bf-section-band bf-section-band--blush"
        aria-labelledby="live-bakeries-heading"
      >
        <div className="bf-container">
          <div className="bf-section-head">
            <span className="bf-eyebrow">Open Now</span>
            <h2 id="live-bakeries-heading" className="bf-band-heading">
              Discover Live Bakeries On BakeFlow
            </h2>
            <p className="bf-band-sub">
              Browse verified independent bakeries accepting orders and custom cake requests right now.
            </p>
          </div>

          {storesState.status === "loading" && (
            <div className="bf-status" role="status">
              <span>Loading published bakeries...</span>
            </div>
          )}

          {storesState.status === "error" && (
            <div className="bf-status bf-status-error" role="alert">
              <span>{storesState.message}</span>
            </div>
          )}

          {storesState.status === "ready" && storesState.stores.length === 0 && (
            <div className="bf-patisserie-card bf-empty-card">
              <Store size={28} aria-hidden="true" />
              <h3 className="bf-card-title">First bakeries arriving soon</h3>
              <p className="bf-card-copy">
                Create your account to launch your bakery storefront and appear right here once approved and published.
              </p>
              <Link to={me ? "/setup" : "/register"} className="bf-btn bf-btn-primary">
                <span>Get Your Store Running</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          )}

          {storesState.status === "ready" && storesState.stores.length > 0 && (
            <div className="bf-bakeries-grid">
              {storesState.stores.map((shop) => (
                <article
                  key={shop.slug}
                  className="bf-patisserie-card bf-bakery-card"
                >
                  <div
                    className="bf-bakery-accent-bar"
                    style={{ background: shop.accent }}
                    aria-hidden="true"
                  />
                  <div className="bf-patisserie-card-body">
                    <div className="bf-bakery-card-top">
                      <span
                        className="bf-bakery-monogram"
                        style={{ background: shop.accent }}
                        aria-hidden="true"
                      >
                        {shop.name.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="bf-plan-pill">
                        {shop.plan.toUpperCase()}
                      </span>
                    </div>

                    <h3 className="bf-card-title bf-store-heading">
                      {shop.name}
                    </h3>
                    <p className="bf-bakery-city">
                      <MapPin size={14} aria-hidden="true" />
                      <span>{shop.city}</span>
                    </p>
                    <p className="bf-card-copy">{shop.about}</p>

                    <div className="bf-card-footer">
                      <Link
                        to={`/store/${shop.slug}`}
                        className="bf-btn bf-btn-secondary bf-btn-block"
                      >
                        <span>Visit Bakery</span>
                        <ArrowRight size={16} aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Band 8: Pricing Section with Prominent Action Buttons */}
      <section
        id="pricing"
        className="bf-section-band bf-section-band--cream"
        aria-labelledby="pricing-heading"
      >
        <div className="bf-container">
          <div className="bf-section-head">
            <span className="bf-eyebrow">Simple Pricing</span>
            <h2 id="pricing-heading" className="bf-band-heading">
              Choose The Right Plan For Your Kitchen
            </h2>
            <p className="bf-band-sub">
              Clear monthly pricing in PKR with zero commission per order. Every plan includes your branded storefront, WhatsApp contact button, about story, and FAQs.
            </p>
          </div>

          <div className="bf-pricing-grid">
            {PLAN_LIST.map((plan) => {
              const Icon = PLAN_ICONS[plan.id];
              const isFeatured = plan.id === "pro";
              return (
                <article
                  key={plan.id}
                  className={`bf-patisserie-card bf-plan-card${isFeatured ? " is-featured" : ""}`}
                >
                  <div className="bf-plan-card-head">
                    <div className="bf-card-icon-row">
                      <span
                        className={`bf-card-icon-badge${isFeatured ? " is-featured" : ""}`}
                        aria-hidden="true"
                      >
                        <Icon size={20} />
                      </span>
                      <span className="bf-plan-name">{plan.name}</span>
                    </div>
                    {isFeatured && (
                      <span className="bf-popular-tag">Most Popular</span>
                    )}
                  </div>

                  <p className="bf-plan-price">
                    <span>{formatPkr(plan.monthlyPricePkr)}</span>
                    <small>/ month</small>
                  </p>

                  <p className="bf-card-copy">{plan.highlight}</p>

                  <ul className="bf-plan-features">
                    <li>
                      <Check size={16} className="bf-feat-yes" aria-hidden="true" />
                      <span>
                        <strong>
                          {plan.activeProductLimit === null
                            ? "Unlimited"
                            : plan.activeProductLimit}
                        </strong>{" "}
                        active menu items
                      </span>
                    </li>
                    <li>
                      {plan.customRequestsEnabled ? (
                        <Check size={16} className="bf-feat-yes" aria-hidden="true" />
                      ) : (
                        <X size={16} className="bf-feat-no" aria-hidden="true" />
                      )}
                      <span>Custom cake briefs &amp; quotes</span>
                    </li>
                    <li>
                      {plan.galleryEnabled ? (
                        <Check size={16} className="bf-feat-yes" aria-hidden="true" />
                      ) : (
                        <X size={16} className="bf-feat-no" aria-hidden="true" />
                      )}
                      <span>Photo gallery showcase</span>
                    </li>
                    <li>
                      <Check size={16} className="bf-feat-yes" aria-hidden="true" />
                      <span>Sales reports: {plan.reportsSummary}</span>
                    </li>
                  </ul>

                  <div className="bf-card-footer">
                    <Link
                      to={getPlanCtaTarget(plan.id)}
                      className={`bf-btn ${isFeatured ? "bf-btn-primary" : "bf-btn-secondary"} bf-btn-block`}
                    >
                      <span>Get Your Store Running</span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Band 9: Closing Call To Action */}
      <section className="bf-section-band bf-section-band--plum" aria-labelledby="closing-cta-heading">
        <div className="bf-container bf-closing-band">
          <div>
            <span className="bf-story-eyebrow is-dark">Ready To Bake Smarter?</span>
            <h2 id="closing-cta-heading" className="bf-closing-title">
              Start Taking Direct Orders Today.
            </h2>
            <p className="bf-closing-sub">
              Set up your bakery profile in minutes, share your link with customers, and track every order from oven to doorstep.
            </p>
          </div>
          <div className="bf-hero-cta-row">
            <Link
              to={me ? "/setup" : "/register"}
              className="bf-btn bf-btn-light bf-btn-lg"
            >
              <span>Get Your Store Running</span>
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
            <Link to="/track" className="bf-btn bf-btn-outline-light bf-btn-lg">
              <Radar size={18} aria-hidden="true" />
              <span>Track An Order</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
