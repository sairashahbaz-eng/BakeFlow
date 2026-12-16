import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { formatPkr } from "../../shared/plans.ts";
import type { OwnerCustomRequestRecord } from "../../shared/quotes.ts";
import {
  ApiRequestError,
  fetchOwnerRequests,
  issueOwnerQuote,
  rejectOwnerRequestApi,
} from "../lib/api.ts";

type State =
  | { status: "loading" }
  | { status: "unauthenticated" }
  | { status: "error"; message: string }
  | { status: "ready"; requests: OwnerCustomRequestRecord[] };

export function OwnerRequestsPage() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [totalInput, setTotalInput] = useState("5100");
  const [advanceInput, setAdvanceInput] = useState("2550");
  const [hoursInput, setHoursInput] = useState("24");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const requests = await fetchOwnerRequests();
      setState({ status: "ready", requests });
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        setState({ status: "unauthenticated" });
        return;
      }
      setState({
        status: "error",
        message: err instanceof Error ? err.message : "Could not load requests.",
      });
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchOwnerRequests()
      .then((requests) => {
        if (active) setState({ status: "ready", requests });
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiRequestError && err.status === 401) {
          setState({ status: "unauthenticated" });
          return;
        }
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "Could not load requests.",
        });
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleQuote(requestId: string) {
    setBusy(true);
    setFeedback(null);
    try {
      const hours = Math.max(1, Number(hoursInput) || 24);
      const expiresAt = new Date(Date.now() + hours * 3600 * 1000).toISOString();
      await issueOwnerQuote(requestId, {
        total: Number(totalInput),
        advance: Number(advanceInput),
        expiresAt,
      });
      setFeedback("Quote sent.");
      await reload();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not issue quote.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReject(requestId: string) {
    setBusy(true);
    setFeedback(null);
    try {
      await rejectOwnerRequestApi(requestId);
      setFeedback("Request rejected.");
      await reload();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not reject request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="owner-req-heading">
      <div className="bf-row-between" style={{ marginBottom: "16px" }}>
        <div>
          <p className="bf-eyebrow">Pro &amp; Premium custom orders</p>
          <h1 id="owner-req-heading" className="bf-h1" style={{ marginBottom: 0 }}>
            Custom requests
          </h1>
        </div>
        <Link to="/dashboard" className="bf-btn bf-btn-secondary">
          Back to dashboard
        </Link>
      </div>

      {feedback && (
        <div className="bf-status bf-status-success" role="status">
          <span>{feedback}</span>
        </div>
      )}

      {state.status === "loading" && <p>Loading requests...</p>}
      {state.status === "unauthenticated" && (
        <Link to="/login" className="bf-btn bf-btn-primary">
          Sign in
        </Link>
      )}
      {state.status === "error" && <p>{state.message}</p>}

      {state.status === "ready" && (
        <div className="bf-grid">
          {state.requests.length === 0 ? (
            <p className="bf-hint">No custom cake requests yet.</p>
          ) : (
            state.requests.map((req) => (
              <article key={req.id} className="bf-card">
                <div className="bf-row-between">
                  <strong>
                    {req.occasion} &mdash; {req.guestName} ({req.phone})
                  </strong>
                  <span className="bf-badge">{req.status.toUpperCase()}</span>
                </div>
                <p style={{ margin: 0 }}>
                  {req.weight}, {req.flavor}, {req.shape}, {req.frosting} &bull; Budget{" "}
                  {formatPkr(req.budget)}
                </p>
                <p className="bf-hint">
                  {req.serviceDate} ({req.slot}) &bull; {req.mode.toUpperCase()}
                </p>
                {req.quote && (
                  <p style={{ margin: 0 }}>
                    Quote: <strong>{formatPkr(req.quote.total)}</strong> (Advance{" "}
                    {formatPkr(req.quote.advance)}) &bull;{" "}
                    <strong>{req.quote.status.toUpperCase()}</strong>
                    {req.convertedOrderReference && (
                      <> &bull; Order {req.convertedOrderReference}</>
                    )}
                  </p>
                )}

                {req.status === "open" && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "end" }}>
                    <div className="bf-field">
                      <label className="bf-label">Inclusive total (PKR)</label>
                      <input
                        type="number"
                        className="bf-input"
                        value={totalInput}
                        onChange={(e) => setTotalInput(e.target.value)}
                      />
                    </div>
                    <div className="bf-field">
                      <label className="bf-label">Advance (PKR)</label>
                      <input
                        type="number"
                        className="bf-input"
                        value={advanceInput}
                        onChange={(e) => setAdvanceInput(e.target.value)}
                      />
                    </div>
                    <div className="bf-field">
                      <label className="bf-label">Expires in (hours)</label>
                      <input
                        type="number"
                        className="bf-input"
                        value={hoursInput}
                        onChange={(e) => setHoursInput(e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      className="bf-btn bf-btn-primary"
                      disabled={busy}
                      onClick={() => void handleQuote(req.id)}
                    >
                      Send quote
                    </button>
                    <button
                      type="button"
                      className="bf-btn bf-btn-secondary"
                      disabled={busy}
                      onClick={() => void handleReject(req.id)}
                    >
                      Reject
                    </button>
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      )}
    </section>
  );
}
