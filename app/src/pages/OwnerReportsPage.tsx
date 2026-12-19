import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { formatPkr } from "../../shared/plans.ts";
import {
  ApiRequestError,
  cancelSubscription,
  fetchOwnerReports,
  fetchSubscriptionPayments,
  initiateSubscriptionCheckout,
  type OwnerReportData,
  type SubscriptionPaymentItem,
} from "../lib/api.ts";

type State =
  | { status: "loading" }
  | { status: "unauthenticated" }
  | { status: "no_bakery" }
  | { status: "error"; message: string }
  | { status: "ready"; report: OwnerReportData };

export function OwnerReportsPage() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [selectedPlan, setSelectedPlan] = useState<"pro" | "premium">("pro");
  const [subPayments, setSubPayments] = useState<SubscriptionPaymentItem[]>([]);
  const [subBusy, setSubBusy] = useState(false);
  const [subMsg, setSubMsg] = useState<{ kind: "error" | "info"; text: string } | null>(null);

  useEffect(() => {
    void fetchSubscriptionPayments()
      .then(setSubPayments)
      .catch(() => {});
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchOwnerReports(controller.signal)
      .then((report) => {
        if (!controller.signal.aborted) {
          setState({ status: "ready", report });
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiRequestError) {
          if (err.status === 401) {
            setState({ status: "unauthenticated" });
            return;
          }
          if (err.status === 404) {
            setState({ status: "no_bakery" });
            return;
          }
        }
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "Could not load reports.",
        });
      });

    return () => controller.abort();
  }, []);

  return (
    <section aria-labelledby="reports-heading">
      <div className="bf-row-between" style={{ marginBottom: "16px" }}>
        <div>
          <p className="bf-eyebrow">Sales &amp; simulated subscription</p>
          <h1 id="reports-heading" className="bf-h1" style={{ marginBottom: 0 }}>
            Reports
          </h1>
        </div>
        <Link to="/dashboard" className="bf-btn bf-btn-secondary">
          Back to dashboard
        </Link>
      </div>

      {state.status === "loading" && <p>Loading reports...</p>}
      {state.status === "unauthenticated" && (
        <Link to="/login" className="bf-btn bf-btn-primary">
          Sign in
        </Link>
      )}
      {state.status === "no_bakery" && (
        <Link to="/setup" className="bf-btn bf-btn-primary">
          Set up bakery
        </Link>
      )}
      {state.status === "error" && (
        <div className="bf-status bf-status-error" role="alert">
          <span>{state.message}</span>
        </div>
      )}

      {state.status === "ready" && (
        <div className="bf-grid" style={{ gap: "20px" }}>
          <div className="bf-status">
            <span>
              Current plan: <strong>{state.report.simulatedPlanLabel}</strong> &bull;
              Fictional prototype pricing; no real billing.
            </span>
          </div>

          <div className="bf-grid bf-grid-3">
            <article className="bf-card">
              <span className="bf-badge">Delivered sales</span>
              <p className="bf-price">{formatPkr(state.report.deliveredSalesTotal)}</p>
              <p className="bf-hint">
                {state.report.deliveredOrdersCount} delivered order
                {state.report.deliveredOrdersCount === 1 ? "" : "s"} (excludes rejected
                &amp; cancelled)
              </p>
            </article>

            <article className="bf-card">
              <span className="bf-badge">Verified collections</span>
              <p className="bf-price">
                {formatPkr(state.report.verifiedCollectionsTotal)}
              </p>
              <p className="bf-hint">
                Counts only verified transfer proofs and owner-recorded cash.
              </p>
            </article>

            <article className="bf-card">
              <span className="bf-badge">Active orders</span>
              <p className="bf-price">{state.report.activeOrdersCount}</p>
              <p className="bf-hint">Orders currently in progress.</p>
            </article>
          </div>

          {state.report.sevenDayBreakdownEnabled && state.report.dailyBreakdown ? (
            <article className="bf-card" aria-labelledby="seven-day-heading">
              <h2 id="seven-day-heading" style={{ margin: 0, fontSize: "1.25rem" }}>
                Seven-day Karachi breakdown (Premium)
              </h2>
              {(() => {
                const maxVal = Math.max(
                  1,
                  ...state.report.dailyBreakdown.map((d) =>
                    Math.max(d.deliveredSales, d.verifiedCollections)
                  )
                );
                return (
                  <div className="bf-chart" role="list" aria-label="7-day sales chart">
                    {state.report.dailyBreakdown.map((day) => {
                      const salesPct = Math.round((day.deliveredSales / maxVal) * 100);
                      return (
                        <div key={day.date} className="bf-chart-row" role="listitem">
                          <span className="bf-chart-date">{day.date}</span>
                          <div
                            className="bf-chart-track"
                            aria-label={`${day.date}: Delivered ${formatPkr(day.deliveredSales)}, Collected ${formatPkr(day.verifiedCollections)}`}
                          >
                            <div
                              className="bf-chart-bar"
                              style={{ width: `${salesPct}%` }}
                            />
                          </div>
                          <span className="bf-chart-val">
                            {formatPkr(day.deliveredSales)} /{" "}
                            {formatPkr(day.verifiedCollections)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </article>
          ) : (
            <article className="bf-card">
              <h2 style={{ margin: 0, fontSize: "1.125rem" }}>
                Seven-day breakdown
              </h2>
              <p className="bf-hint">
                Available on the simulated Premium plan. Free and Pro plans display
                cumulative totals only.
              </p>
            </article>
          )}

          <article className="bf-card">
            <h2 style={{ margin: "0 0 8px", fontSize: "1.125rem" }}>
              Upgrade Subscription (PayFast Pakistan)
            </h2>
            <p className="bf-hint" style={{ marginTop: 0 }}>
              Select a paid plan to review the PKR summary and proceed to PayFast checkout. Subscriptions activate only after verified backend payment confirmation.
            </p>
            <div className="bf-actions" style={{ alignItems: "center", marginBottom: "12px" }}>
              <select
                aria-label="Select subscription plan"
                className="bf-input"
                value={selectedPlan}
                disabled={subBusy}
                onChange={(e) => setSelectedPlan(e.target.value as "pro" | "premium")}
                style={{ maxWidth: "240px" }}
              >
                <option value="pro">Pro Plan — PKR 1,500 / month</option>
                <option value="premium">Premium Plan — PKR 3,500 / month</option>
              </select>
              <button
                type="button"
                className="bf-btn bf-btn-primary"
                disabled={subBusy}
                onClick={async () => {
                  setSubBusy(true);
                  setSubMsg(null);
                  try {
                    const checkout = await initiateSubscriptionCheckout(selectedPlan);
                    setSubMsg({
                      kind: "info",
                      text: `Checkout initiated (${checkout.basketId}) for ${checkout.plan.toUpperCase()} (${formatPkr(checkout.amount)}). Redirecting to PayFast...`,
                    });
                    window.location.href = `${checkout.gatewayUrl}?basket_id=${encodeURIComponent(checkout.basketId)}&merchant_id=${encodeURIComponent(checkout.merchantId)}`;
                  } catch (err) {
                    setSubMsg({
                      kind: "error",
                      text: err instanceof Error ? err.message : "Could not initiate PayFast checkout.",
                    });
                  } finally {
                    setSubBusy(false);
                  }
                }}
              >
                {subBusy ? "Initiating..." : `Pay ${selectedPlan === "pro" ? "PKR 1,500" : "PKR 3,500"} with PayFast`}
              </button>
            <button
              type="button"
              className="bf-btn bf-btn-secondary"
              disabled={subBusy}
              onClick={async () => {
                if (!window.confirm("Cancel automatic monthly subscription renewals?")) return;
                setSubBusy(true);
                setSubMsg(null);
                try {
                  await cancelSubscription();
                  setSubMsg({ kind: "info", text: "Subscription cancelled. Future automatic renewals have been stopped." });
                } catch (err) {
                  setSubMsg({
                    kind: "error",
                    text: err instanceof Error ? err.message : "Could not cancel subscription.",
                  });
                } finally {
                  setSubBusy(false);
                }
              }}
            >
              Cancel Subscription
            </button>
          </div>
            {subMsg && (
              <div className={`bf-status ${subMsg.kind === "error" ? "bf-status-error" : "bf-status-warn"}`} role="status">
                <span>{subMsg.text}</span>
              </div>
            )}
            {subPayments.length > 0 && (
              <ul className="bf-list" style={{ marginTop: "12px" }}>
                {subPayments.map((sp) => (
                  <li key={sp.id}>
                    <strong>{sp.basketId}</strong> &bull; {sp.plan.toUpperCase()} &bull; {formatPkr(sp.amount)} &bull;{" "}
                    <span className="bf-badge">{sp.status.toUpperCase()}</span>
                  </li>
                ))}
              </ul>
            )}
          </article>
        </div>
      )}
    </section>
  );
}
