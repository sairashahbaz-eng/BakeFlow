import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { PublicBakerySummary } from "../../shared/bakery.ts";
import { fetchPublicStores } from "../lib/api.ts";

type StoresState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; stores: PublicBakerySummary[] };

export function DemosPage() {
  const [state, setState] = useState<StoresState>({ status: "loading" });

  const reloadStores = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const stores = await fetchPublicStores();
      setState({ status: "ready", stores });
    } catch (err) {
      setState({
        status: "error",
        message: err instanceof Error ? err.message : "Could not load published stores.",
      });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchPublicStores(controller.signal)
      .then((stores) => {
        if (!controller.signal.aborted) {
          setState({ status: "ready", stores });
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "Could not load published stores.",
        });
      });

    return () => controller.abort();
  }, []);

  return (
    <section aria-labelledby="demos-heading">
      <p className="bf-eyebrow">Published bakeries</p>
      <h1 id="demos-heading" className="bf-h1">
        Live BakeFlow storefronts
      </h1>
      <p className="bf-lead">
        Only stores that are both <strong>approved</strong> by an administrator and{" "}
        <strong>published</strong> by their owner appear here. Pending, rejected,
        unpublished, or suspended stores stay hidden.
      </p>

      {state.status === "loading" && (
        <div className="bf-status" role="status" aria-live="polite">
          <span>Loading published bakeries from D1...</span>
        </div>
      )}

      {state.status === "error" && (
        <div className="bf-status bf-status-error" role="alert">
          <span>{state.message}</span>
          <button
            type="button"
            className="bf-btn bf-btn-secondary"
            onClick={() => void reloadStores()}
          >
            Retry
          </button>
        </div>
      )}

      {state.status === "ready" && state.stores.length === 0 && (
        <div className="bf-card">
          <div className="bf-status bf-status-warn">
            <span>
              No bakeries are published yet. Register or sign in as an owner to set up a
              store, approve it in Admin Console, and publish it.
            </span>
          </div>
        </div>
      )}

      {state.status === "ready" && state.stores.length > 0 && (
        <div className="bf-grid bf-grid-2">
          {state.stores.map((shop) => (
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
                <h2 className="bf-store-heading" style={{ margin: 0, fontSize: "1.375rem" }}>
                  {shop.name}
                </h2>
                <span className="bf-badge">{shop.plan.toUpperCase()}</span>
              </div>
              <p style={{ margin: 0 }}>
                <strong>City:</strong> {shop.city} &bull;{" "}
                <code className="bf-code">/store/{shop.slug}</code>
              </p>
              <p style={{ margin: 0, color: "var(--bf-muted)" }}>{shop.about}</p>
              <div className="bf-actions">
                <Link to={`/store/${shop.slug}`} className="bf-btn bf-btn-primary">
                  Visit {shop.name}
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="bf-actions" style={{ marginTop: "24px" }}>
        <Link to="/" className="bf-btn bf-btn-secondary">
          Back to landing
        </Link>
        <Link to="/setup" className="bf-btn bf-btn-primary">
          Set up my bakery
        </Link>
      </div>
    </section>
  );
}
