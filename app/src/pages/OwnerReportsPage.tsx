import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { formatPkr } from "../../shared/plans.ts";
import {
  ApiRequestError,
  fetchOwnerReports,
  type OwnerReportData,
} from "../lib/api.ts";

type State =
  | { status: "loading" }
  | { status: "unauthenticated" }
  | { status: "no_bakery" }
  | { status: "error"; message: string }
  | { status: "ready"; report: OwnerReportData };

export function OwnerReportsPage() {
  const [state, setState] = useState<State>({ status: "loading" });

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
        </div>
      )}
    </section>
  );
}
