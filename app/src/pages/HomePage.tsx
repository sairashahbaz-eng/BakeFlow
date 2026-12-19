import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { PublicBakerySummary } from "../../shared/bakery.ts";
import { PLAN_LIST, formatPkr } from "../../shared/plans.ts";
import { fetchHealth, fetchPublicStores, type HealthData } from "../lib/api.ts";

type HealthState =
  | { status: "loading" }
  | { status: "ready"; data: HealthData }
  | { status: "error"; message: string };

type StoresState =
  | { status: "loading" }
  | { status: "ready"; stores: PublicBakerySummary[] }
  | { status: "error"; message: string };

const HERO_SLIDES = [
  {
    eyebrow: "Handcrafted Celebrations",
    title: "Signature Cakes & Berry Frosting.",
    subtitle:
      "Order directly from independent bakeries with zero marketplace commission and live PKR tracking.",
    image: "/images/slide-cake.jpg",
    alt: "Beautifully decorated chocolate celebration cake",
    badge: "Zero Commission",
    ctaLabel: "Shop Bakeries",
    ctaTo: "/demos",
  },
  {
    eyebrow: "Morning Pastries",
    title: "Freshly Baked Croissants & Pastries.",
    subtitle:
      "Flaky, buttery morning pastries and warm studio bakes prepared fresh every day.",
    image: "/images/slide-pastries.jpg",
    alt: "Freshly baked golden croissants and pastries",
    badge: "Freshly Baked",
    ctaLabel: "Explore Stores",
    ctaTo: "/demos",
  },
  {
    eyebrow: "Artisan Treats",
    title: "Glazed Donuts & Assorted Desserts.",
    subtitle:
      "Launch your own bakery storefront with custom cake quotes and private order tracking.",
    image: "/images/slide-donuts.jpg",
    alt: "Assorted glazed donuts with sprinkles",
    badge: "Live Tracking",
    ctaLabel: "Create My Bakery",
    ctaTo: "/register",
  },
];

const PHOTO_CATEGORIES = [
  { name: "Donuts", image: "/images/donuts-hero.jpg", desc: "Glazed, filled & sprinkle classics" },
  { name: "Signature Cakes", image: "/images/cakes-hero.jpg", desc: "Fudge, Oreo & celebration tiers" },
  { name: "Cupcakes", image: "/images/cupcakes-hero.jpg", desc: "Swirled buttercream & party boxes" },
  { name: "Croissants", image: "/images/croissants-cat.jpg", desc: "Flaky, buttery morning pastries" },
  { name: "Cookies & Brownies", image: "/images/cookies-cat.jpg", desc: "Chunky chocolate chip & fudge" },
  { name: "Gift Boxes", image: "/images/giftbox-cat.jpg", desc: "Curated bakery assortments" },
];

const NAVIGATION_SPACES = [
  {
    space: "Platform & Onboarding",
    phase: "Active in Phase 03",
    routes: ["/", "/demos", "/login", "/register", "/setup"],
    summary: "Landing page, live store directory, Better Auth login/signup, and bakery slug setup.",
  },
  {
    space: "Customer Storefront",
    phase: "Store hero live in Phase 03 (menu & cart in Phases 04–08)",
    routes: ["/store/:slug", "/store/:slug/cart", "/store/:slug/custom", "/track", "/request"],
    summary: "Approved, published storefront per slug with owner branding and upcoming checkout.",
  },
  {
    space: "Owner Dashboard & Admin",
    phase: "Store approvals & publication active in Phase 03",
    routes: ["/dashboard", "/setup", "/admin"],
    summary: "Owner store profile & publication toggle plus admin approve, reject, suspend, and reinstate.",
  },
] as const;

export function HomePage() {
  const [health, setHealth] = useState<HealthState>({ status: "loading" });
  const [storesState, setStoresState] = useState<StoresState>({ status: "loading" });
  const [slideIndex, setSlideIndex] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);

  useEffect(() => {
    if (carouselPaused) return;
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [carouselPaused]);

  const refreshHealth = useCallback(async () => {
    setHealth({ status: "loading" });
    try {
      const data = await fetchHealth();
      setHealth({ status: "ready", data });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not reach Worker API.";
      setHealth({ status: "error", message });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setHealth({ status: "ready", data });
        }
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        const message =
          error instanceof Error ? error.message : "Could not reach Worker API.";
        setHealth({ status: "error", message });
      });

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
            error instanceof Error ? error.message : "Could not load published stores.",
        });
      });
    return () => controller.abort();
  }, []);

  return (
    <>
      <section
        className="bf-slideshow"
        aria-label="Featured promotions"
        onMouseEnter={() => setCarouselPaused(true)}
        onMouseLeave={() => setCarouselPaused(false)}
      >
        <button
          type="button"
          className="bf-slide-arrow prev"
          aria-label="Previous slide"
          onClick={() =>
            setSlideIndex((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)
          }
        >
          &lsaquo;
        </button>

        <img
          src={HERO_SLIDES[slideIndex].image}
          alt={HERO_SLIDES[slideIndex].alt}
          className="bf-slide-bg"
        />
        <div className="bf-slide-scrim" aria-hidden="true" />

        <div className="bf-slide-content">
          <p className="bf-eyebrow" style={{ color: "#FCE4E8", margin: "0 0 8px", fontStyle: "italic" }}>
            {HERO_SLIDES[slideIndex].eyebrow} &bull; {HERO_SLIDES[slideIndex].badge}
          </p>
          <h1 id="hero-heading" className="bf-h1" style={{ color: "#FFFFFF", marginTop: 0 }}>
            {HERO_SLIDES[slideIndex].title}
          </h1>
          <p className="bf-lead" style={{ color: "#FFF8F1" }}>
            {HERO_SLIDES[slideIndex].subtitle}
          </p>
          <div className="bf-actions">
            <Link to={HERO_SLIDES[slideIndex].ctaTo} className="bf-btn bf-btn-primary">
              {HERO_SLIDES[slideIndex].ctaLabel}
            </Link>
            <Link to="/register" className="bf-btn bf-btn-secondary">
              Create my bakery
            </Link>
          </div>
        </div>

        <button
          type="button"
          className="bf-slide-arrow next"
          aria-label="Next slide"
          onClick={() => setSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length)}
        >
          &rsaquo;
        </button>

        <div className="bf-slide-dots" role="tablist" aria-label="Slideshow pagination">
          {HERO_SLIDES.map((slide, idx) => (
            <button
              key={slide.eyebrow}
              type="button"
              role="tab"
              aria-selected={idx === slideIndex}
              aria-label={`Go to slide ${idx + 1}`}
              className={`bf-slide-dot${idx === slideIndex ? " is-active" : ""}`}
              onClick={() => setSlideIndex(idx)}
            />
          ))}
        </div>
      </section>

      <section className="bf-hero" style={{ marginTop: "24px" }} aria-labelledby="worker-status-heading">
        <div>
          <p className="bf-eyebrow">Platform status</p>
          <h2 className="bf-h2" style={{ marginTop: 0 }}>
            Live Cloudflare Worker &amp; D1 Storefronts
          </h2>
          <p className="bf-hint">
            Every published bakery runs on isolated tenant data with instant PKR checkout and private fragment tracking.
          </p>
        </div>

        <aside className="bf-card" aria-labelledby="worker-status-heading">
          <h2 id="worker-status-heading" style={{ margin: 0, fontSize: "1.125rem" }}>
            Same-origin Worker API check
          </h2>
          <p className="bf-hint">
            Fetches <code className="bf-code">GET /api/health</code> from the Hono Worker
            serving this React app.
          </p>

          {health.status === "loading" && (
            <div className="bf-status" role="status" aria-live="polite">
              <span>Checking /api/health...</span>
            </div>
          )}

          {health.status === "ready" && (
            <div className="bf-status bf-status-success" role="status" aria-live="polite">
              <div>
                <strong>API Online</strong> ({health.data.service} &bull;{" "}
                {health.data.environment})
                <div className="bf-hint" style={{ color: "inherit" }}>
                  Phase: {health.data.phase}
                </div>
              </div>
              <button
                type="button"
                className="bf-btn bf-btn-secondary"
                onClick={() => void refreshHealth()}
              >
                Re-check
              </button>
            </div>
          )}

          {health.status === "error" && (
            <div className="bf-status bf-status-error" role="alert">
              <div>
                <strong>API Unavailable</strong>
                <div className="bf-hint" style={{ color: "inherit" }}>
                  {health.message}
                </div>
              </div>
              <button
                type="button"
                className="bf-btn bf-btn-secondary"
                onClick={() => void refreshHealth()}
              >
                Retry
              </button>
            </div>
          )}
        </aside>
      </section>

      <section className="bf-promo-strip bf-fade-up" aria-label="BakeFlow highlights">
        <span>🍩 Freshly Baked Daily &bull; Zero Marketplace Commission</span>
        <span>🎂 Instant PKR Checkout &bull; Custom Cake Quotes &bull; Live Order Tracking</span>
      </section>

      <nav
        aria-label="Product categories"
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "10px",
          justifyContent: "center",
          margin: "20px 0 8px",
        }}
      >
        {PHOTO_CATEGORIES.map((cat) => (
          <a
            key={cat.name}
            href="#categories-heading"
            className="bf-btn bf-btn-secondary"
            style={{ padding: "8px 16px", fontSize: "0.9rem" }}
          >
            {cat.name}
          </a>
        ))}
      </nav>

      <section aria-labelledby="categories-heading" className="bf-fade-up">
        <h2 id="categories-heading" className="bf-h2" style={{ marginBottom: "10px" }}>
          Popular Bakery Categories
        </h2>
        <div className="bf-cat-grid">
          {PHOTO_CATEGORIES.map((cat) => (
            <div key={cat.name} className="bf-cat-card" style={{ padding: 0, overflow: "hidden" }}>
              <img
                src={cat.image}
                alt={cat.name}
                loading="lazy"
                style={{ width: "100%", height: "160px", objectFit: "cover", display: "block" }}
              />
              <div style={{ padding: "16px" }}>
                <h3 style={{ margin: "0 0 6px" }}>{cat.name}</h3>
                <p className="bf-hint" style={{ margin: 0 }}>{cat.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="bf-combo-banner" aria-label="Custom cake & combo offers">
        <div>
          <p className="bf-eyebrow" style={{ color: "#FFE8D6", margin: "0 0 4px" }}>
            Special Offers &amp; Custom Cakes
          </p>
          <h2 style={{ color: "#FFFFFF", margin: "0 0 6px", fontSize: "1.5rem" }}>
            Planning a Birthday or Wedding Cake?
          </h2>
          <p style={{ margin: 0, color: "#FFE8D6", maxWidth: "560px" }}>
            Request a custom cake quote directly from Pro &amp; Premium bakeries, pay your advance deposit, and track every step.
          </p>
        </div>
        <Link to="/demos" className="bf-btn bf-btn-primary">
          Browse bakeries
        </Link>
      </section>

      <section aria-labelledby="gifting-heading" style={{ marginBottom: "28px" }}>
        <h2 id="gifting-heading" className="bf-h2" style={{ marginBottom: "6px" }}>
          Gifting Collection &amp; Occasions
        </h2>
        <p className="bf-hint" style={{ marginBottom: "14px" }}>
          Curated Gift Hampers, Chocolate Boxes, Brownie Boxes, Cookie Gift Boxes, Dessert Jars, Cupcake Boxes, Corporate Gift Boxes &amp; Custom Gift Boxes for Birthday, Anniversary, Wedding, Eid, Ramadan, Thank You, Congratulations &amp; Corporate Gifting.
        </p>
        <div className="bf-cat-grid">
          <div className="bf-cat-card" style={{ padding: 0, overflow: "hidden" }}>
            <img src="/images/giftbox-cat.jpg" alt="Gift Hampers and Chocolate Boxes" loading="lazy" style={{ width: "100%", height: "150px", objectFit: "cover", display: "block" }} />
            <div style={{ padding: "14px" }}>
              <h3 style={{ margin: "0 0 4px" }}>Gift Hampers &amp; Boxes</h3>
              <p className="bf-hint" style={{ margin: 0 }}>Chocolate, Brownie &amp; Cookie Gift Boxes</p>
            </div>
          </div>
          <div className="bf-cat-card" style={{ padding: 0, overflow: "hidden" }}>
            <img src="/images/cupcakes-hero.jpg" alt="Cupcake Boxes and Dessert Jars" loading="lazy" style={{ width: "100%", height: "150px", objectFit: "cover", display: "block" }} />
            <div style={{ padding: "14px" }}>
              <h3 style={{ margin: "0 0 4px" }}>Cupcake Boxes &amp; Jars</h3>
              <p className="bf-hint" style={{ margin: 0 }}>Dessert Jars &amp; Celebration Cupcakes</p>
            </div>
          </div>
          <div className="bf-cat-card" style={{ padding: 0, overflow: "hidden" }}>
            <img src="/images/cakes-hero.jpg" alt="Eid, Ramadan and Wedding Gifting" loading="lazy" style={{ width: "100%", height: "150px", objectFit: "cover", display: "block" }} />
            <div style={{ padding: "14px" }}>
              <h3 style={{ margin: "0 0 4px" }}>Festive &amp; Corporate</h3>
              <p className="bf-hint" style={{ margin: 0 }}>Eid, Ramadan, Wedding &amp; Corporate Gifting</p>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="reviews-heading" style={{ marginBottom: "28px" }}>
        <h2 id="reviews-heading" className="bf-h2" style={{ marginBottom: "12px" }}>
          Loved by Home &amp; Studio Bakeries
        </h2>
        <div className="bf-cat-grid">
          <article className="bf-card" style={{ textAlign: "left" }}>
            <p style={{ margin: "0 0 8px", fontWeight: 700 }}>&ldquo;Our custom cake quotes and advance deposits are finally organized.&rdquo;</p>
            <p className="bf-hint" style={{ margin: 0 }}>— Cocoa House, Karachi (Premium)</p>
          </article>
          <article className="bf-card" style={{ textAlign: "left" }}>
            <p style={{ margin: "0 0 8px", fontWeight: 700 }}>&ldquo;Customers love the clean storefront link and instant PKR cart.&rdquo;</p>
            <p className="bf-hint" style={{ margin: 0 }}>— Sara Bakes, Karachi (Free)</p>
          </article>
          <article className="bf-card" style={{ textAlign: "left" }}>
            <p style={{ margin: "0 0 8px", fontWeight: 700 }}>&ldquo;Private tracking links cut our WhatsApp status messages in half.&rdquo;</p>
            <p className="bf-hint" style={{ margin: 0 }}>— Studio Bakeries across Pakistan</p>
          </article>
        </div>
      </section>

      <section className="bf-section" aria-labelledby="plans-heading">
        <h2 id="plans-heading" className="bf-section-title">
          Honest plan comparison
        </h2>
        <p className="bf-section-sub">
          Fictional demo prices in PKR. Every plan includes logo, accent color, banner,
          WhatsApp number, about story, and FAQ.
        </p>

        <div className="bf-grid bf-grid-3">
          {PLAN_LIST.map((plan) => (
            <article
              key={plan.id}
              className={
                plan.id === "pro" ? "bf-card bf-card-featured" : "bf-card"
              }
            >
              <span className="bf-badge">{plan.name}</span>
              <p className="bf-price">
                {formatPkr(plan.monthlyPricePkr)} <small>/ month (demo)</small>
              </p>
              <p style={{ margin: 0, color: "var(--bf-muted)" }}>{plan.highlight}</p>
              <ul className="bf-list">
                <li>
                  Active products:{" "}
                  <strong>
                    {plan.activeProductLimit === null
                      ? "Unlimited"
                      : plan.activeProductLimit}
                  </strong>
                </li>
                <li>
                  Custom cake requests:{" "}
                  <strong>{plan.customRequestsEnabled ? "Yes" : "No"}</strong>
                </li>
                <li>
                  Storefront gallery:{" "}
                  <strong>{plan.galleryEnabled ? "Yes" : "No"}</strong>
                </li>
                <li>
                  Sales reports: <strong>{plan.reportsSummary}</strong>
                </li>
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section className="bf-section" aria-labelledby="demos-preview-heading">
        <h2 id="demos-preview-heading" className="bf-section-title">
          Live published bakeries
        </h2>
        <p className="bf-section-sub">
          Stores appear here only after admin approval and owner publication.
        </p>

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
          <div className="bf-status bf-status-warn">
            <span>
              No bakeries published yet. Sign in as an owner to submit a store in{" "}
              <code className="bf-code">/setup</code>.
            </span>
          </div>
        )}

        {storesState.status === "ready" && storesState.stores.length > 0 && (
          <div className="bf-grid bf-grid-2">
            {storesState.stores.map((shop) => (
              <article
                key={shop.slug}
                className="bf-card"
                style={{ borderTop: `5px solid ${shop.accent}` }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                  }}
                >
                  <h3 className="bf-store-heading" style={{ margin: 0, fontSize: "1.25rem" }}>
                    {shop.name}
                  </h3>
                  <span className="bf-badge">{shop.plan.toUpperCase()}</span>
                </div>
                <p style={{ margin: 0, color: "var(--bf-muted)" }}>
                  {shop.city} &bull; <code className="bf-code">/store/{shop.slug}</code>
                </p>
                <p style={{ margin: 0 }}>{shop.about}</p>
                <div className="bf-actions">
                  <Link to={`/store/${shop.slug}`} className="bf-btn bf-btn-secondary">
                    Open storefront
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="bf-section" aria-labelledby="nav-map-heading">
        <h2 id="nav-map-heading" className="bf-section-title">
          Application navigation map
        </h2>
        <p className="bf-section-sub">
          All routes stay on one origin so refreshing nested paths falls back cleanly to
          React while <code className="bf-code">/api/*</code> goes straight to Hono.
        </p>

        <div className="bf-grid bf-grid-3">
          {NAVIGATION_SPACES.map((item) => (
            <article key={item.space} className="bf-card">
              <h3 style={{ margin: 0, fontSize: "1.125rem" }}>{item.space}</h3>
              <span className="bf-badge">{item.phase}</span>
              <p style={{ margin: 0, color: "var(--bf-muted)" }}>{item.summary}</p>
              <ul className="bf-list">
                {item.routes.map((route) => (
                  <li key={route}>
                    <code className="bf-code">{route}</code>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
