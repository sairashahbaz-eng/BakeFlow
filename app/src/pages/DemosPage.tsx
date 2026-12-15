import { Link } from "react-router-dom";
import { DEMO_BAKERIES, formatPkr } from "../../shared/plans.ts";

export function DemosPage() {
  return (
    <section aria-labelledby="demos-heading">
      <p className="bf-eyebrow">Demo directory</p>
      <h1 id="demos-heading" className="bf-h1">
        Demo bakeries
      </h1>
      <p className="bf-lead">
        These two sample bakeries match the acceptance test fixtures in{" "}
        <code className="bf-code">docs/TESTS.md</code>. In Phase 01 they are read-only
        previews; real D1-backed storefronts open in Phase 05.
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
              <h2 style={{ margin: 0, fontSize: "1.375rem" }}>{shop.name}</h2>
              <span className="bf-badge">{shop.plan.toUpperCase()}</span>
            </div>
            <p style={{ margin: 0 }}>
              <strong>City:</strong> {shop.city}
            </p>
            <p style={{ margin: 0 }}>
              <strong>Planned route:</strong>{" "}
              <code className="bf-code">/store/{shop.slug}</code>
            </p>
            <p style={{ margin: 0, color: "var(--bf-muted)" }}>{shop.specialty}</p>
            <p style={{ margin: 0 }}>
              <strong>Featured fixture item:</strong> {shop.sampleItem} &mdash;{" "}
              {formatPkr(shop.samplePricePkr)}
            </p>
            <div className="bf-status bf-status-warn">
              <span>{shop.phaseStatus}</span>
            </div>
          </article>
        ))}
      </div>

      <div className="bf-actions" style={{ marginTop: "24px" }}>
        <Link to="/" className="bf-btn bf-btn-secondary">
          Back to landing
        </Link>
        <Link to="/register" className="bf-btn bf-btn-primary">
          Create my bakery
        </Link>
      </div>
    </section>
  );
}
