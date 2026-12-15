import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ApiRequestError,
  fetchAdminSummary,
  type AdminSummaryData,
} from "../lib/api.ts";

type AdminState =
  | { status: "loading" }
  | { status: "unauthenticated" }
  | { status: "forbidden"; message: string }
  | { status: "error"; message: string }
  | { status: "ready"; data: AdminSummaryData };

export function AdminPage() {
  const [state, setState] = useState<AdminState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    fetchAdminSummary(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ status: "ready", data });
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiRequestError) {
          if (err.status === 401) {
            setState({ status: "unauthenticated" });
            return;
          }
          if (err.status === 403) {
            setState({ status: "forbidden", message: err.message });
            return;
          }
        }
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "Could not load admin summary.",
        });
      });

    return () => controller.abort();
  }, []);

  return (
    <section aria-labelledby="admin-heading">
      <div className="bf-admin-banner">
        <div>
          <p className="bf-eyebrow" style={{ color: "#f3d9ea", marginBottom: "4px" }}>
            Platform governance &bull; Separate from storefront
          </p>
          <h1 id="admin-heading" className="bf-h1" style={{ color: "#ffffff", margin: 0 }}>
            Admin Console
          </h1>
        </div>
        <Link to="/dashboard" className="bf-btn bf-btn-secondary">
          Back to dashboard
        </Link>
      </div>

      {state.status === "loading" && (
        <div className="bf-status" role="status" aria-live="polite">
          <span>Checking administrator authorization with /api/admin/summary...</span>
        </div>
      )}

      {state.status === "unauthenticated" && (
        <div className="bf-card">
          <div className="bf-status bf-status-warn" role="alert">
            <span>Authentication required. Sign in as a provisioned administrator.</span>
          </div>
          <div className="bf-actions">
            <Link to="/login" className="bf-btn bf-btn-primary">
              Sign in
            </Link>
          </div>
        </div>
      )}

      {state.status === "forbidden" && (
        <div className="bf-card">
          <div className="bf-status bf-status-error" role="alert">
            <span>
              <strong>Access denied (403):</strong> {state.message} Normal bakery owners
              cannot view admin data.
            </span>
          </div>
          <div className="bf-actions">
            <Link to="/dashboard" className="bf-btn bf-btn-primary">
              Return to owner dashboard
            </Link>
          </div>
        </div>
      )}

      {state.status === "error" && (
        <div className="bf-status bf-status-error" role="alert">
          <span>{state.message}</span>
        </div>
      )}

      {state.status === "ready" && (
        <div className="bf-grid bf-grid-3">
          <article className="bf-card">
            <span className="bf-badge">Registered accounts</span>
            <p className="bf-price">{state.data.usersCount}</p>
            <p className="bf-hint">Aggregate user count in local D1 (no PII exposed).</p>
          </article>

          <article className="bf-card">
            <span className="bf-badge">Provisioned admins</span>
            <p className="bf-price">{state.data.adminsCount}</p>
            <p className="bf-hint">Assigned via separate local provisioning, not signup.</p>
          </article>

          <article className="bf-card">
            <span className="bf-badge">Bakeries</span>
            <p className="bf-price">{state.data.bakeriesCount}</p>
            <p className="bf-hint">Bakery approval queues begin in Phase 03.</p>
          </article>
        </div>
      )}
    </section>
  );
}
