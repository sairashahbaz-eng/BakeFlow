import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { PaymentMethod } from "../../shared/orders.ts";
import { formatPkr } from "../../shared/plans.ts";
import type { PrivateRequestDetail } from "../../shared/quotes.ts";
import {
  ApiRequestError,
  fetchPrivateRequest,
  submitRequestDecision,
} from "../lib/api.ts";

type State =
  | { status: "missing" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: PrivateRequestDetail };

function readToken(): string {
  if (typeof window === "undefined") return "";
  return window.location.hash.replace(/^#/, "").trim();
}

export function RequestTrackPage() {
  const [token] = useState<string>(() => readToken());
  const [state, setState] = useState<State>(() =>
    readToken() ? { status: "loading" } : { status: "missing" }
  );
  const [method, setMethod] = useState<PaymentMethod>("transfer");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setState({ status: "loading" });
    try {
      const data = await fetchPrivateRequest(token);
      setState({ status: "ready", data });
    } catch (err) {
      setState({
        status: "error",
        message: err instanceof ApiRequestError ? err.message : "Could not load request.",
      });
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    fetchPrivateRequest(token, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ status: "ready", data });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setState({
          status: "error",
          message: err instanceof ApiRequestError ? err.message : "Could not load request.",
        });
      });
    return () => controller.abort();
  }, [token]);

  async function handleDecision(decision: "accept" | "decline") {
    if (!token) return;
    setBusy(true);
    setActionError(null);
    try {
      await submitRequestDecision(token, {
        decision,
        ...(decision === "accept" ? { method } : {}),
      });
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="bf-form-panel" aria-labelledby="req-track-heading">
      <div className="bf-card">
        <p className="bf-eyebrow">Private custom request</p>
        <h1 id="req-track-heading" className="bf-h1" style={{ fontSize: "2rem", margin: 0 }}>
          Custom cake quote
        </h1>

        {state.status === "missing" && (
          <div className="bf-status bf-status-warn" role="alert">
            <span>Open the full private request link including the #token fragment.</span>
          </div>
        )}

        {state.status === "loading" && (
          <div className="bf-status" role="status">
            <span>Loading request...</span>
          </div>
        )}

        {state.status === "error" && (
          <div className="bf-status bf-status-error" role="alert">
            <span>{state.message}</span>
          </div>
        )}

        {state.status === "ready" && (
          <div className="bf-grid">
            <div className="bf-row-between">
              <strong>{state.data.bakeryName}</strong>
              <span className="bf-badge">{state.data.status.toUpperCase()}</span>
            </div>
            <p style={{ margin: 0 }}>
              <strong>{state.data.occasion}</strong> &bull; {state.data.weight},{" "}
              {state.data.flavor}, {state.data.shape}, {state.data.frosting}
            </p>
            <p className="bf-hint">
              {state.data.serviceDate} ({state.data.slot}) &bull;{" "}
              {state.data.mode.toUpperCase()}
            </p>

            {state.data.quote && (
              <div className="bf-card" style={{ background: "var(--bf-paper)" }}>
                <div className="bf-row-between">
                  <strong>Inclusive Quote</strong>
                  <span className="bf-badge">{state.data.quote.status.toUpperCase()}</span>
                </div>
                <p className="bf-price" style={{ margin: 0 }}>
                  {formatPkr(state.data.quote.total)}
                </p>
                <p style={{ margin: 0 }}>
                  Required advance deposit:{" "}
                  <strong>{formatPkr(state.data.quote.advance)}</strong>
                </p>
                <p className="bf-hint">
                  Expires: {new Date(state.data.quote.expiresAt).toLocaleString()}
                </p>

                {state.data.quote.status === "open" && (
                  <>
                    <div className="bf-field">
                      <label htmlFor="quote-method" className="bf-label">
                        Payment method
                      </label>
                      <select
                        id="quote-method"
                        className="bf-input"
                        value={method}
                        onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                      >
                        <option value="transfer">Manual Bank / Wallet Transfer</option>
                        <option value="cod" disabled={state.data.quote.advance > 0}>
                          Cash on Delivery (only when advance is 0)
                        </option>
                      </select>
                    </div>
                    <div className="bf-actions">
                      <button
                        type="button"
                        className="bf-btn bf-btn-primary"
                        disabled={busy}
                        onClick={() => void handleDecision("accept")}
                      >
                        Accept quote
                      </button>
                      <button
                        type="button"
                        className="bf-btn bf-btn-secondary"
                        disabled={busy}
                        onClick={() => void handleDecision("decline")}
                      >
                        Decline
                      </button>
                    </div>
                  </>
                )}

                {state.data.orderReference && state.data.orderTrackingUrl && (
                  <div className="bf-status bf-status-success">
                    <span>
                      Converted to order <strong>{state.data.orderReference}</strong>!{" "}
                      <Link to={state.data.orderTrackingUrl}>Track order</Link>
                    </span>
                  </div>
                )}
              </div>
            )}

            {actionError && (
              <div className="bf-status bf-status-error" role="alert">
                <span>{actionError}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
