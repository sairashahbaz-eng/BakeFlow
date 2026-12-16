import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { PrivateOrderTrackingData } from "../../shared/orders.ts";
import { formatPkr } from "../../shared/plans.ts";
import { ApiRequestError, fetchPrivateOrderTracking } from "../lib/api.ts";
import { buildWhatsAppUrl } from "../lib/cart.ts";

type TrackState =
  | { status: "missing" }
  | { status: "loading" }
  | { status: "invalid"; message: string }
  | { status: "ready"; data: PrivateOrderTrackingData };

function readTokenFromHash(): string {
  if (typeof window === "undefined") return "";
  return window.location.hash.replace(/^#/, "").trim();
}

export function TrackOrderPage() {
  const [token] = useState<string>(() => readTokenFromHash());
  const [state, setState] = useState<TrackState>(() =>
    readTokenFromHash() ? { status: "loading" } : { status: "missing" }
  );

  const refreshTracking = useCallback(async () => {
    if (!token) {
      setState({ status: "missing" });
      return;
    }
    setState({ status: "loading" });
    try {
      const data = await fetchPrivateOrderTracking(token);
      setState({ status: "ready", data });
    } catch (err) {
      setState({
        status: "invalid",
        message:
          err instanceof ApiRequestError
            ? err.message
            : "Could not load tracking details.",
      });
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    fetchPrivateOrderTracking(token, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ status: "ready", data });
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setState({
          status: "invalid",
          message:
            err instanceof ApiRequestError
              ? err.message
              : "Could not load tracking details.",
        });
      });

    return () => controller.abort();
  }, [token]);

  return (
    <section className="bf-form-panel" aria-labelledby="track-heading">
      <div className="bf-card">
        <p className="bf-eyebrow">Private order tracking</p>
        <h1 id="track-heading" className="bf-h1" style={{ fontSize: "2rem", margin: 0 }}>
          Track your order
        </h1>

        {state.status === "missing" && (
          <div className="bf-status bf-status-warn" role="alert">
            <span>
              Tracking credential missing. Open the full private link returned at
              checkout (including the <code className="bf-code">#...</code> fragment).
            </span>
          </div>
        )}

        {state.status === "loading" && (
          <div className="bf-status" role="status" aria-live="polite">
            <span>Loading order timeline...</span>
          </div>
        )}

        {state.status === "invalid" && (
          <div className="bf-status bf-status-error" role="alert">
            <span>{state.message}</span>
          </div>
        )}

        {state.status === "ready" && (
          <div className="bf-grid">
            <div className="bf-row-between">
              <div>
                <strong>{state.data.reference}</strong>
                <div className="bf-hint">{state.data.bakeryName}</div>
              </div>
              <span className="bf-badge">{state.data.status.toUpperCase()}</span>
            </div>

            <p style={{ margin: 0 }}>
              <strong>Fulfillment:</strong> {state.data.mode.toUpperCase()}
              {state.data.areaName ? ` (${state.data.areaName})` : ""} &bull;{" "}
              {state.data.serviceDate} ({state.data.slot})
            </p>
            <p style={{ margin: 0 }}>
              <strong>Total:</strong> {formatPkr(state.data.total)} &bull;{" "}
              <strong>Amount due:</strong> {formatPkr(state.data.amountDue)} (
              {state.data.method.toUpperCase()})
            </p>

            <div>
              <strong>Items</strong>
              <ul className="bf-list">
                {state.data.items.map((item) => (
                  <li key={item.id}>
                    {item.qty} &times; {item.label} &mdash; {formatPkr(item.unitPrice)}
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <strong>Timeline</strong>
              <ul className="bf-list">
                {state.data.events.map((evt) => (
                  <li key={evt.id}>
                    <strong>{evt.status}</strong> ({evt.actor}) &mdash;{" "}
                    {new Date(evt.occurredAt).toLocaleString()}
                  </li>
                ))}
              </ul>
            </div>

            <div className="bf-actions">
              <button
                type="button"
                className="bf-btn bf-btn-primary"
                onClick={() => void refreshTracking()}
              >
                Refresh status
              </button>
              {buildWhatsAppUrl(state.data.bakeryPhone, state.data.bakeryName) && (
                <a
                  href={buildWhatsAppUrl(state.data.bakeryPhone, state.data.bakeryName)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bf-btn bf-btn-secondary"
                >
                  Contact {state.data.bakeryName}
                </a>
              )}
              <Link to={`/store/${state.data.bakerySlug}`} className="bf-btn bf-btn-secondary">
                Visit storefront
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
