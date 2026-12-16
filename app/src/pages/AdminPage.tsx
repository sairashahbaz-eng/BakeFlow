import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { PlanId } from "../../shared/plans.ts";
import {
  ApiRequestError,
  fetchAdminBakeries,
  fetchAdminSummary,
  updateAdminBakery,
  type AdminBakeryItem,
  type AdminSummaryData,
} from "../lib/api.ts";

type AdminState =
  | { status: "loading" }
  | { status: "unauthenticated" }
  | { status: "forbidden"; message: string }
  | { status: "error"; message: string }
  | { status: "ready"; summary: AdminSummaryData; bakeries: AdminBakeryItem[] };

type PendingAction = {
  bakeryId: string;
  bakeryName: string;
  action: "approve" | "reject" | "suspend" | "reinstate";
};

export function AdminPage() {
  const [state, setState] = useState<AdminState>({ status: "loading" });
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [actionMessage, setActionMessage] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [mutating, setMutating] = useState(false);

  const reloadAdmin = useCallback(async (filterStatus: string, q: string) => {
    try {
      const [summary, bakeries] = await Promise.all([
        fetchAdminSummary(),
        fetchAdminBakeries({ status: filterStatus, q }),
      ]);
      setState({ status: "ready", summary, bakeries });
    } catch (err) {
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
        message: err instanceof Error ? err.message : "Could not load admin console.",
      });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchAdminSummary(controller.signal),
      fetchAdminBakeries({ status: statusFilter, q: searchQuery }, controller.signal),
    ])
      .then(([summary, bakeries]) => {
        if (!controller.signal.aborted) {
          setState({ status: "ready", summary, bakeries });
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
          message: err instanceof Error ? err.message : "Could not load admin console.",
        });
      });

    return () => controller.abort();
  }, [statusFilter, searchQuery]);

  async function confirmStatusAction() {
    if (!pendingAction) return;
    setMutating(true);
    setActionMessage(null);
    try {
      await updateAdminBakery(pendingAction.bakeryId, {
        action: pendingAction.action,
        ...(pendingAction.action === "reject" && rejectionReason.trim()
          ? { rejectionReason: rejectionReason.trim() }
          : {}),
      });
      setActionMessage({
        kind: "success",
        text: `Updated "${pendingAction.bakeryName}" (${pendingAction.action}).`,
      });
      setPendingAction(null);
      setRejectionReason("");
      await reloadAdmin(statusFilter, searchQuery);
    } catch (err) {
      setActionMessage({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not update bakery status.",
      });
    } finally {
      setMutating(false);
    }
  }

  async function handlePlanChange(bakery: AdminBakeryItem, nextPlan: PlanId) {
    if (nextPlan === bakery.plan) return;
    setMutating(true);
    setActionMessage(null);
    try {
      await updateAdminBakery(bakery.id, { plan: nextPlan });
      setActionMessage({
        kind: "success",
        text: `Changed "${bakery.name}" plan to ${nextPlan.toUpperCase()}.`,
      });
      await reloadAdmin(statusFilter, searchQuery);
    } catch (err) {
      setActionMessage({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not update bakery plan.",
      });
    } finally {
      setMutating(false);
    }
  }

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
        <div className="bf-grid" style={{ gap: "24px" }}>
          <div className="bf-grid bf-grid-3">
            <article className="bf-card">
              <span className="bf-badge">Registered accounts</span>
              <p className="bf-price">{state.summary.usersCount}</p>
              <p className="bf-hint">
                Provisioned admins: {state.summary.adminsCount} (no private PII exposed).
              </p>
            </article>

            <article className="bf-card">
              <span className="bf-badge">Total bakeries</span>
              <p className="bf-price">{state.summary.bakeriesCount}</p>
              <p className="bf-hint">
                Pending: {state.summary.pendingCount} &bull; Approved:{" "}
                {state.summary.approvedCount}
              </p>
            </article>

            <article className="bf-card">
              <span className="bf-badge">Suspended / rejected</span>
              <p className="bf-price">
                {state.summary.suspendedCount} / {state.summary.rejectedCount}
              </p>
              <p className="bf-hint">Suspended stores stay hidden from public browsing.</p>
            </article>
          </div>

          <article className="bf-card" aria-labelledby="admin-stores-heading">
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
              }}
            >
              <h2 id="admin-stores-heading" style={{ margin: 0, fontSize: "1.25rem" }}>
                Bakery approvals &amp; governance
              </h2>

              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                <label htmlFor="admin-status-filter" className="skip-link">
                  Filter by status
                </label>
                <select
                  id="admin-status-filter"
                  className="bf-input"
                  style={{ width: "auto" }}
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="all">All statuses</option>
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="suspended">Suspended</option>
                </select>

                <label htmlFor="admin-store-search" className="skip-link">
                  Search bakeries
                </label>
                <input
                  id="admin-store-search"
                  type="search"
                  className="bf-input"
                  style={{ width: "220px" }}
                  placeholder="Search name, slug, city..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>

            {actionMessage && (
              <div
                className={
                  actionMessage.kind === "success"
                    ? "bf-status bf-status-success"
                    : "bf-status bf-status-error"
                }
                role={actionMessage.kind === "error" ? "alert" : "status"}
              >
                <span>{actionMessage.text}</span>
              </div>
            )}

            {state.bakeries.length === 0 ? (
              <p className="bf-hint">No bakeries match the current filter.</p>
            ) : (
              <div className="bf-grid">
                {state.bakeries.map((bakery) => (
                  <div key={bakery.id} className="bf-card" style={{ background: "var(--bf-paper)" }}>
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "8px",
                      }}
                    >
                      <div>
                        <strong>{bakery.name}</strong> ({bakery.city}) &bull;{" "}
                        <code className="bf-code">/store/{bakery.slug}</code>
                        <div className="bf-hint">
                          Owner: {bakery.ownerName} ({bakery.ownerEmail}) &bull; Phone:{" "}
                          {bakery.phone}
                        </div>
                      </div>
                      <span className="bf-badge">
                        {bakery.status.toUpperCase()} &bull;{" "}
                        {bakery.published ? "PUBLISHED" : "UNPUBLISHED"}
                      </span>
                    </div>

                    {bakery.rejectionReason && (
                      <p className="bf-field-error">
                        Rejection reason: {bakery.rejectionReason}
                      </p>
                    )}

                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        gap: "8px",
                      }}
                    >
                      <label htmlFor={`plan-${bakery.id}`} className="bf-hint">
                        Plan:
                      </label>
                      <select
                        id={`plan-${bakery.id}`}
                        className="bf-input"
                        style={{ width: "auto" }}
                        value={bakery.plan}
                        disabled={mutating}
                        onChange={(e) =>
                          void handlePlanChange(bakery, e.target.value as PlanId)
                        }
                      >
                        <option value="free">Free</option>
                        <option value="pro">Pro</option>
                        <option value="premium">Premium</option>
                      </select>

                      {(bakery.status === "pending" || bakery.status === "rejected") && (
                        <button
                          type="button"
                          className="bf-btn bf-btn-primary"
                          disabled={mutating}
                          onClick={() => {
                            setPendingAction({
                              bakeryId: bakery.id,
                              bakeryName: bakery.name,
                              action: "approve",
                            });
                            setRejectionReason("");
                          }}
                        >
                          Approve
                        </button>
                      )}

                      {bakery.status === "pending" && (
                        <button
                          type="button"
                          className="bf-btn bf-btn-secondary"
                          disabled={mutating}
                          onClick={() => {
                            setPendingAction({
                              bakeryId: bakery.id,
                              bakeryName: bakery.name,
                              action: "reject",
                            });
                            setRejectionReason("");
                          }}
                        >
                          Reject
                        </button>
                      )}

                      {bakery.status === "approved" && (
                        <button
                          type="button"
                          className="bf-btn bf-btn-secondary"
                          disabled={mutating}
                          onClick={() =>
                            setPendingAction({
                              bakeryId: bakery.id,
                              bakeryName: bakery.name,
                              action: "suspend",
                            })
                          }
                        >
                          Suspend
                        </button>
                      )}

                      {bakery.status === "suspended" && (
                        <button
                          type="button"
                          className="bf-btn bf-btn-primary"
                          disabled={mutating}
                          onClick={() =>
                            setPendingAction({
                              bakeryId: bakery.id,
                              bakeryName: bakery.name,
                              action: "reinstate",
                            })
                          }
                        >
                          Reinstate
                        </button>
                      )}
                    </div>

                    {pendingAction?.bakeryId === bakery.id && (
                      <div className="bf-confirm-box" role="alertdialog" aria-label="Confirm store status action">
                        <strong>
                          Confirm {pendingAction.action} for &ldquo;{bakery.name}&rdquo;?
                        </strong>
                        {pendingAction.action === "reject" && (
                          <div className="bf-field">
                            <label htmlFor={`reject-reason-${bakery.id}`} className="bf-label">
                              Rejection reason (shown to owner)
                            </label>
                            <input
                              id={`reject-reason-${bakery.id}`}
                              type="text"
                              className="bf-input"
                              placeholder="Optional note on what to revise"
                              value={rejectionReason}
                              onChange={(e) => setRejectionReason(e.target.value)}
                            />
                          </div>
                        )}
                        <div className="bf-actions">
                          <button
                            type="button"
                            className="bf-btn bf-btn-primary"
                            disabled={mutating}
                            onClick={() => void confirmStatusAction()}
                          >
                            {mutating ? "Applying..." : `Confirm ${pendingAction.action}`}
                          </button>
                          <button
                            type="button"
                            className="bf-btn bf-btn-secondary"
                            disabled={mutating}
                            onClick={() => setPendingAction(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </article>
        </div>
      )}
    </section>
  );
}
