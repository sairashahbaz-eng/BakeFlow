import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { PaymentRecord } from "../../shared/payments.ts";
import { formatPkr } from "../../shared/plans.ts";
import {
  ApiRequestError,
  fetchOwnerPayments,
  reviewOwnerPaymentApi,
} from "../lib/api.ts";

type State =
  | { status: "loading" }
  | { status: "unauthenticated" }
  | { status: "error"; message: string }
  | { status: "ready"; payments: PaymentRecord[] };

export function OwnerPaymentsPage() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const reload = useCallback(async (statusFilter: string) => {
    try {
      const payments = await fetchOwnerPayments(statusFilter);
      setState({ status: "ready", payments });
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        setState({ status: "unauthenticated" });
        return;
      }
      setState({
        status: "error",
        message: err instanceof Error ? err.message : "Could not load payments.",
      });
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchOwnerPayments(filter)
      .then((payments) => {
        if (active) setState({ status: "ready", payments });
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiRequestError && err.status === 401) {
          setState({ status: "unauthenticated" });
          return;
        }
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "Could not load payments.",
        });
      });
    return () => {
      active = false;
    };
  }, [filter]);

  async function handleReview(paymentId: string, action: "verify" | "reject") {
    setBusy(true);
    setFeedback(null);
    try {
      await reviewOwnerPaymentApi(paymentId, action);
      setFeedback({
        kind: "success",
        text: action === "verify" ? "Payment verified." : "Payment rejected.",
      });
      await reload(filter);
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not review payment.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="payments-heading">
      <div className="bf-row-between" style={{ marginBottom: "16px" }}>
        <div>
          <p className="bf-eyebrow">Manual receipts &amp; cash</p>
          <h1 id="payments-heading" className="bf-h1" style={{ marginBottom: 0 }}>
            Payments
          </h1>
        </div>
        <Link to="/dashboard" className="bf-btn bf-btn-secondary">
          Back to dashboard
        </Link>
      </div>

      <div className="bf-card" style={{ marginBottom: "16px" }}>
        <div className="bf-field" style={{ maxWidth: "220px" }}>
          <label htmlFor="payment-filter" className="bf-label">
            Filter by status
          </label>
          <select
            id="payment-filter"
            className="bf-input"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">All</option>
            <option value="pending">Pending</option>
            <option value="verified">Verified</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      </div>

      {feedback && (
        <div
          className={
            feedback.kind === "success"
              ? "bf-status bf-status-success"
              : "bf-status bf-status-error"
          }
          role={feedback.kind === "error" ? "alert" : "status"}
          style={{ marginBottom: "16px" }}
        >
          <span>{feedback.text}</span>
        </div>
      )}

      {state.status === "loading" && <p>Loading payments...</p>}
      {state.status === "unauthenticated" && (
        <Link to="/login" className="bf-btn bf-btn-primary">
          Sign in
        </Link>
      )}
      {state.status === "error" && <p>{state.message}</p>}

      {state.status === "ready" && (
        <div className="bf-grid">
          {state.payments.length === 0 ? (
            <p className="bf-hint">No payment entries match this filter.</p>
          ) : (
            state.payments.map((p) => (
              <article key={p.id} className="bf-card">
                <div className="bf-row-between">
                  <strong>
                    {p.orderReference ?? p.orderId} &bull; {p.method.toUpperCase()} &mdash;{" "}
                    {formatPkr(p.amount)}
                  </strong>
                  <span className="bf-badge">{p.status.toUpperCase()}</span>
                </div>
                {p.proofId && (
                  <img
                    src={`/api/owner/media/${p.proofId}`}
                    alt="Customer payment receipt"
                    className="bf-media-preview"
                    style={{ maxWidth: "320px" }}
                  />
                )}
                {p.status === "pending" && (
                  <div className="bf-actions">
                    <button
                      type="button"
                      className="bf-btn bf-btn-primary"
                      disabled={busy}
                      onClick={() => void handleReview(p.id, "verify")}
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      className="bf-btn bf-btn-secondary"
                      disabled={busy}
                      onClick={() => void handleReview(p.id, "reject")}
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
