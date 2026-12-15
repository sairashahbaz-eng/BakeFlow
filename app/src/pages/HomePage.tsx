import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { DEMO_BAKERIES, PLAN_LIST, formatPkr } from "../../shared/plans.ts";
import { fetchHealth, type HealthData } from "../lib/api.ts";

type HealthState =
  | { status: "loading" }
  | { status: "ready"; data: HealthData }
  | { status: "error"; message: string };

const NAVIGATION_SPACES = [
  {
    space: "Platform & Identity",
    phase: "Active in Phase 02",
    routes: ["/", "/demos", "/login", "/register"],
    summary: "Landing page, demo showcase, Better Auth owner sign-in, and owner registration.",
  },
  {
    space: "Customer Storefront",
    phase: "Scheduled for Phases 05–08",
    routes: ["/store/:slug", "/store/:slug/cart", "/store/:slug/custom", "/track", "/request"],
    summary: "Branded storefront per slug, variant cart, checkout, custom requests, and private tracking.",
  },
  {
    space: "Owner Dashboard & Admin",
    phase: "Protected routes active in Phase 02 (data in Phases 03–10)",
    routes: ["/dashboard", "/admin", "/setup"],
    summary: "Owner session dashboard, admin aggregate summary, and upcoming store workflows.",
  },
] as const;

export function HomePage() {
  const [health, setHealth] = useState<HealthState>({ status: "loading" });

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
    return () => controller.abort();
  }, []);

  return (
    <>
      <section className="bf-hero" aria-labelledby="hero-heading">
        <div>
          <p className="bf-eyebrow">Multi-tenant bakery prototype</p>
          <h1 id="hero-heading" className="bf-h1">
            Launch your own bakery storefront, custom cake quotes, and order tracking.
          </h1>
          <p className="bf-lead">
            BakeFlow gives independent home and studio bakeries one clean link per shop
            without marketplace commissions, separate subdomains, or manual spreadsheet chaos.
          </p>
          <div className="bf-actions">
            <Link to="/register" className="bf-btn bf-btn-primary">
              Create my bakery
            </Link>
            <Link to="/demos" className="bf-btn bf-btn-secondary">
              Explore demo bakeries
            </Link>
          </div>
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
          Planned demo bakeries
        </h2>
        <p className="bf-section-sub">
          Two fictional shops used across our acceptance tests. Live database-backed
          storefronts open in Phase 05.
        </p>

        <div className="bf-grid bf-grid-2">
          {DEMO_BAKERIES.map((shop) => (
            <article key={shop.slug} className="bf-card">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <h3 style={{ margin: 0, fontSize: "1.25rem" }}>{shop.name}</h3>
                <span className="bf-badge">{shop.plan.toUpperCase()}</span>
              </div>
              <p style={{ margin: 0, color: "var(--bf-muted)" }}>
                {shop.city} &bull; <code className="bf-code">/store/{shop.slug}</code>
              </p>
              <p style={{ margin: 0 }}>{shop.specialty}</p>
              <p className="bf-hint">
                Sample item: {shop.sampleItem} ({formatPkr(shop.samplePricePkr)})
              </p>
            </article>
          ))}
        </div>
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
