import { useEffect, useState, type CSSProperties } from "react";
import { Link, useParams } from "react-router-dom";
import type { PublicStorefrontDetail } from "../../shared/catalog.ts";
import { ApiRequestError, fetchPublicStoreBySlug } from "../lib/api.ts";

type StoreLoadState =
  | { status: "loading" }
  | { status: "not_found" }
  | { status: "error"; message: string }
  | { status: "ready"; store: PublicStorefrontDetail };

export function StorefrontPage() {
  const { slug = "" } = useParams();
  const [state, setState] = useState<StoreLoadState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    fetchPublicStoreBySlug(slug, controller.signal)
      .then((store) => {
        if (!controller.signal.aborted) {
          setState({ status: "ready", store });
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiRequestError && err.status === 404) {
          setState({ status: "not_found" });
          return;
        }
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "Could not load bakery.",
        });
      });

    return () => controller.abort();
  }, [slug]);

  if (state.status === "loading") {
    return (
      <div className="bf-status" role="status" aria-live="polite">
        <span>Loading storefront...</span>
      </div>
    );
  }

  if (state.status === "not_found") {
    return (
      <section className="bf-form-panel" aria-labelledby="store-missing-heading">
        <div className="bf-card">
          <p className="bf-eyebrow">Storefront unavailable</p>
          <h1
            id="store-missing-heading"
            className="bf-h1"
            style={{ fontSize: "2rem" }}
          >
            This bakery is not currently published.
          </h1>
          <p style={{ margin: 0, color: "var(--bf-muted)" }}>
            Bakeries appear here only after administrator approval and owner publication.
            Suspended or unpublished stores remain hidden from public browsing.
          </p>
          <div className="bf-actions">
            <Link to="/demos" className="bf-btn bf-btn-primary">
              Browse published stores
            </Link>
            <Link to="/" className="bf-btn bf-btn-secondary">
              Go to home
            </Link>
          </div>
        </div>
      </section>
    );
  }

  if (state.status === "error") {
    return (
      <div className="bf-status bf-status-error" role="alert">
        <span>{state.message}</span>
      </div>
    );
  }

  const { store } = state;
  const accentStyle = { "--store-accent": store.accent } as CSSProperties;

  return (
    <div style={accentStyle} className="bf-grid">
      <section className="bf-store-hero" aria-labelledby="storefront-title">
        <span className="bf-store-pill">
          {store.city} &bull; {store.plan.toUpperCase()} Plan
        </span>
        <h1 id="storefront-title" className="bf-h1 bf-store-heading" style={{ margin: 0 }}>
          {store.name}
        </h1>
        <p className="bf-lead" style={{ marginBottom: 0 }}>
          {store.about}
        </p>
        <div className="bf-actions">
          <a
            href="#store-menu"
            className="bf-btn bf-btn-primary"
            style={{ backgroundColor: "var(--bf-ink)", borderColor: "var(--bf-ink)" }}
          >
            Browse cakes
          </a>
          <Link to="/demos" className="bf-btn bf-btn-secondary">
            All published bakeries
          </Link>
        </div>
      </section>

      <section id="store-menu" className="bf-grid bf-grid-2" aria-labelledby="menu-heading">
        <article className="bf-card">
          <h2 id="menu-heading" className="bf-store-heading" style={{ margin: 0 }}>
            Menu &amp; delivery areas
          </h2>
          <p style={{ margin: 0, color: "var(--bf-muted)" }}>
            No cakes published yet. Product catalog, weight variants, and delivery area
            fees open in Phases 04–05.
          </p>
        </article>

        <article className="bf-card">
          <h2 className="bf-store-heading" style={{ margin: 0 }}>
            Contact &amp; FAQ
          </h2>
          <p style={{ margin: 0 }}>
            <strong>Phone / WhatsApp:</strong> {store.phone}
          </p>
          <p style={{ margin: 0 }}>
            <strong>Store link:</strong> <code className="bf-code">/store/{store.slug}</code>
          </p>
          {store.faq ? (
            <p style={{ margin: 0, color: "var(--bf-muted)", whiteSpace: "pre-line" }}>
              {store.faq}
            </p>
          ) : (
            <p className="bf-hint">No store FAQ added yet.</p>
          )}
        </article>
      </section>
    </div>
  );
}
