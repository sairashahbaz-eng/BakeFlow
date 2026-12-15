import { Link } from "react-router-dom";

export function NotFoundPage() {
  return (
    <section className="bf-form-panel" aria-labelledby="not-found-heading">
      <div className="bf-card">
        <p className="bf-eyebrow">404 &bull; Page not found</p>
        <h1 id="not-found-heading" className="bf-h1" style={{ fontSize: "2rem" }}>
          This page is not part of Phase 01 yet.
        </h1>
        <p style={{ margin: 0, color: "var(--bf-muted)" }}>
          Storefront, dashboard, and admin pages are built in upcoming phases. Return to
          the landing page or demo directory to explore active routes.
        </p>
        <div className="bf-actions">
          <Link to="/" className="bf-btn bf-btn-primary">
            Go to home
          </Link>
          <Link to="/demos" className="bf-btn bf-btn-secondary">
            View demo bakeries
          </Link>
        </div>
      </div>
    </section>
  );
}
