import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ApiRequestError,
  approveAdminSubscriptionPayment,
  fetchAdminBakeries,
  fetchAdminSubscriptionPayments,
  fetchAdminSummary,
  rejectAdminSubscriptionPayment,
  updateAdminBakery,
  type AdminBakeryItem,
  type AdminSubscriptionPayment,
  type AdminSummaryData,
} from "../lib/api.ts";
import { formatPkr } from "../../shared/plans.ts";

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
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab");
  const adminTab: "dashboard" | "requests" | "reports" | "catalog" =
    rawTab === "requests" || rawTab === "reports" || rawTab === "catalog"
      ? rawTab
      : "dashboard";
  const [state, setState] = useState<AdminState>({ status: "loading" });
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [detailBakery, setDetailBakery] = useState<AdminBakeryItem | null>(null);
  const [subPayments, setSubPayments] = useState<AdminSubscriptionPayment[]>([]);
  const [subBusyId, setSubBusyId] = useState<string | null>(null);
  const [subMsg, setSubMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const reloadSubPayments = useCallback(async () => {
    try {
      const list = await fetchAdminSubscriptionPayments();
      setSubPayments(list);
    } catch {
      // Admin guard handled by main state
    }
  }, []);

  useEffect(() => {
    void reloadSubPayments();
  }, [reloadSubPayments]);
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
          <div
            role="tablist"
            aria-label="Super Admin sections"
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "10px",
              borderBottom: "1px solid var(--bf-border)",
              paddingBottom: "12px",
            }}
          >
            {(
              [
                { id: "dashboard", label: "Dashboard" },
                { id: "requests", label: "Requests & Approvals" },
                { id: "reports", label: "Platform Reports" },
                { id: "catalog", label: "Platform Catalog" },
              ] as const
            ).map((tab) => {
              const selected = adminTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className={selected ? "bf-btn bf-btn-primary" : "bf-btn bf-btn-secondary"}
                  onClick={() => setSearchParams({ tab: tab.id })}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {adminTab === "reports" && (
            <div className="bf-card" style={{ display: "grid", gap: "16px" }}>
              <div>
                <p className="bf-eyebrow" style={{ marginBottom: "4px" }}>Platform Governance Metrics</p>
                <h2 className="bf-h2" style={{ margin: 0 }}>Super Admin Platform Reports</h2>
              </div>
              <div className="bf-grid bf-grid-3">
                <article className="bf-card">
                  <span className="bf-badge">Registered Accounts</span>
                  <p className="bf-price">{state.summary.usersCount}</p>
                  <p className="bf-hint">Admins: {state.summary.adminsCount}</p>
                </article>
                <article className="bf-card">
                  <span className="bf-badge">Bakery Statuses</span>
                  <p className="bf-price">{state.summary.bakeriesCount}</p>
                  <p className="bf-hint">
                    Approved: {state.summary.approvedCount} &bull; Pending: {state.summary.pendingCount} &bull; Suspended: {state.summary.suspendedCount} &bull; Rejected: {state.summary.rejectedCount}
                  </p>
                </article>
                <article className="bf-card">
                  <span className="bf-badge">Subscription Activity</span>
                  <p className="bf-price">{subPayments.length}</p>
                  <p className="bf-hint">
                    Verified/Approved:{" "}
                    {subPayments.filter((p) => p.adminStatus === "approved").length}
                  </p>
                </article>
              </div>
            </div>
          )}

          {adminTab === "catalog" && (
            <div className="bf-card" style={{ display: "grid", gap: "16px" }}>
              <div>
                <p className="bf-eyebrow" style={{ marginBottom: "4px" }}>Platform Storefronts</p>
                <h2 className="bf-h2" style={{ margin: 0 }}>Platform Catalog Overview</h2>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table className="bf-table" style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: "left", padding: "8px" }}>Bakery</th>
                      <th style={{ textAlign: "left", padding: "8px" }}>City</th>
                      <th style={{ textAlign: "left", padding: "8px" }}>Plan</th>
                      <th style={{ textAlign: "left", padding: "8px" }}>Status</th>
                      <th style={{ textAlign: "left", padding: "8px" }}>Storefront</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.bakeries.map((b) => (
                      <tr key={b.id} style={{ borderTop: "1px solid var(--bf-border)" }}>
                        <td style={{ padding: "8px" }}><strong>{b.name}</strong></td>
                        <td style={{ padding: "8px" }}>{b.city}</td>
                        <td style={{ padding: "8px" }}>{b.plan.toUpperCase()}</td>
                        <td style={{ padding: "8px" }}>{b.status.toUpperCase()}</td>
                        <td style={{ padding: "8px" }}>
                          {b.status === "approved" && b.published ? (
                            <Link to={`/store/${b.slug}`} className="bf-link">View Store</Link>
                          ) : (
                            <span className="bf-hint">{b.published ? "Not approved" : "Unpublished"}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {adminTab === "dashboard" && (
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
          )}

          {adminTab === "requests" && (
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
                      <span className="bf-badge">Plan: {bakery.plan.toUpperCase()}</span>
                      <button
                        type="button"
                        className="bf-btn bf-btn-secondary"
                        onClick={() => setDetailBakery(bakery)}
                      >
                        View Details
                      </button>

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
          )}
        </div>
      )}
      {adminTab === "requests" && (
      <article className="bf-card" style={{ marginTop: "20px" }}>
        <h2 style={{ margin: "0 0 8px", fontSize: "1.25rem" }}>
          Subscription Payments (PayFast Pakistan)
        </h2>
        <p className="bf-hint" style={{ marginTop: 0 }}>
          Approve or reject verified PayFast subscription payments. Only PayFast-verified successful payments can be approved.
        </p>

        {subMsg && (
          <div
            className={`bf-status ${subMsg.kind === "error" ? "bf-status-error" : "bf-status-ok"}`}
            role="status"
            style={{ marginBottom: "12px" }}
          >
            <span>{subMsg.text}</span>
          </div>
        )}

        {subPayments.length === 0 ? (
          <p className="bf-hint">No subscription payment requests yet.</p>
        ) : (
          <div className="bf-grid">
            {subPayments.map((sp) => (
              <div
                key={sp.id}
                className="bf-card"
                style={{ background: "var(--bf-paper)", padding: "14px" }}
              >
                <div className="bf-row-between">
                  <div>
                    <strong>{sp.bakeryName}</strong> ({sp.ownerName} &bull; {sp.ownerEmail})
                    <div className="bf-hint">
                      {sp.plan.toUpperCase()} &bull; {formatPkr(sp.amount)} &bull; Basket:{" "}
                      <code className="bf-code">{sp.basketId}</code>
                      {sp.transactionId ? ` • Txn: ${sp.transactionId}` : ""} &bull;{" "}
                      {sp.createdAt.slice(0, 10)}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                    <span className="bf-badge">Gateway: {sp.status.toUpperCase()}</span>
                    <span className="bf-badge">Admin: {sp.adminStatus.toUpperCase()}</span>
                  </div>
                </div>

                {sp.adminReason && (
                  <p className="bf-hint" style={{ margin: "6px 0 0" }}>
                    Reason: {sp.adminReason}
                  </p>
                )}

                {sp.adminStatus === "pending" && (
                  <div className="bf-actions" style={{ marginTop: "10px" }}>
                    <button
                      type="button"
                      className="bf-btn bf-btn-primary"
                      disabled={subBusyId === sp.id || sp.status !== "successful"}
                      onClick={async () => {
                        if (!window.confirm(`Approve ${sp.plan.toUpperCase()} (${formatPkr(sp.amount)}) for ${sp.bakeryName}?`)) {
                          return;
                        }
                        setSubBusyId(sp.id);
                        setSubMsg(null);
                        try {
                          await approveAdminSubscriptionPayment(sp.id);
                          setSubMsg({ kind: "success", text: `Approved ${sp.bakeryName} (${sp.plan.toUpperCase()}).` });
                          await reloadSubPayments();
                        } catch (err) {
                          setSubMsg({
                            kind: "error",
                            text: err instanceof Error ? err.message : "Could not approve payment.",
                          });
                        } finally {
                          setSubBusyId(null);
                        }
                      }}
                    >
                      Approve Payment
                    </button>
                    <button
                      type="button"
                      className="bf-btn bf-btn-secondary"
                      disabled={subBusyId === sp.id}
                      onClick={async () => {
                        const reason = window.prompt("Enter rejection reason:", "Payment could not be verified.");
                        if (reason === null) return;
                        setSubBusyId(sp.id);
                        setSubMsg(null);
                        try {
                          await rejectAdminSubscriptionPayment(sp.id, reason.trim() || "Rejected by admin.");
                          setSubMsg({ kind: "success", text: `Rejected payment for ${sp.bakeryName}.` });
                          await reloadSubPayments();
                        } catch (err) {
                          setSubMsg({
                            kind: "error",
                            text: err instanceof Error ? err.message : "Could not reject payment.",
                          });
                        } finally {
                          setSubBusyId(null);
                        }
                      }}
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </article>
      )}
      {detailBakery && (() => {
        const latestPay = subPayments.find((p) => p.bakeryId === detailBakery.id) ?? null;
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="bakery-detail-heading"
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(56, 30, 40, 0.58)",
              display: "grid",
              placeItems: "center",
              padding: "16px",
              zIndex: 50,
            }}
          >
            <div
              className="bf-card"
              style={{
                maxWidth: "860px",
                width: "100%",
                maxHeight: "92vh",
                overflowY: "auto",
                padding: "24px",
                background: "var(--bf-paper)",
              }}
            >
              <div className="bf-row-between" style={{ marginBottom: "16px" }}>
                <div>
                  <p className="bf-eyebrow" style={{ margin: "0 0 4px" }}>
                    Application &amp; Payment Review
                  </p>
                  <h2 id="bakery-detail-heading" style={{ margin: 0, fontSize: "1.5rem" }}>
                    {detailBakery.name}
                  </h2>
                </div>
                <button type="button" className="bf-btn bf-btn-secondary" onClick={() => setDetailBakery(null)}>
                  Close
                </button>
              </div>

              <div className="bf-grid bf-grid-2" style={{ marginBottom: "16px" }}>
                <div className="bf-card" style={{ background: "#FFFFFF" }}>
                  <h3 style={{ margin: "0 0 10px", fontSize: "1.05rem" }}>Bakery Information</h3>
                  <p style={{ margin: "0 0 6px" }}><strong>Bakery:</strong> {detailBakery.name}</p>
                  <p style={{ margin: "0 0 6px" }}><strong>Owner:</strong> {detailBakery.ownerName}</p>
                  <p style={{ margin: "0 0 6px" }}><strong>Email:</strong> {detailBakery.ownerEmail}</p>
                  <p style={{ margin: "0 0 6px" }}><strong>Phone:</strong> {detailBakery.phone}</p>
                  <p style={{ margin: "0 0 6px" }}><strong>City:</strong> {detailBakery.city}</p>
                  <p style={{ margin: "0 0 6px" }}><strong>Store URL:</strong> <code className="bf-code">/store/{detailBakery.slug}</code></p>
                  <p style={{ margin: 0 }}>
                    <strong>Status:</strong> <span className="bf-badge">{detailBakery.status.toUpperCase()}</span>
                  </p>
                </div>

                <div className="bf-card" style={{ background: "#FFFFFF" }}>
                  <h3 style={{ margin: "0 0 10px", fontSize: "1.05rem" }}>Subscription Details</h3>
                  <p style={{ margin: "0 0 6px" }}>
                    <strong>Selected Plan (Read-only):</strong>{" "}
                    <span className="bf-badge">{(latestPay?.plan ?? detailBakery.plan).toUpperCase()}</span>
                  </p>
                  {latestPay ? (
                    <>
                      <p style={{ margin: "0 0 6px" }}><strong>Price &amp; Billing:</strong> {formatPkr(latestPay.amount)} / month</p>
                      <p style={{ margin: "0 0 6px" }}><strong>Payment Date:</strong> {latestPay.createdAt.slice(0, 10)}</p>
                      <p style={{ margin: "0 0 6px" }}><strong>Gateway Status:</strong> {latestPay.status.toUpperCase()}</p>
                      <p style={{ margin: "0 0 6px" }}><strong>Admin Status:</strong> {latestPay.adminStatus.toUpperCase()}</p>
                      <p style={{ margin: 0 }}><strong>Transaction / Basket:</strong> <code className="bf-code">{latestPay.transactionId ?? latestPay.basketId}</code></p>
                    </>
                  ) : (
                    <p className="bf-hint" style={{ margin: 0 }}>
                      No subscription payment record submitted yet.
                    </p>
                  )}
                </div>
              </div>

              <div
                className="bf-card"
                style={{
                  background: "var(--bf-surface-warm)",
                  border: "2px solid var(--bf-pink)",
                  marginBottom: "16px",
                }}
              >
                <div className="bf-row-between" style={{ marginBottom: "10px" }}>
                  <h3 style={{ margin: 0, fontSize: "1.15rem", letterSpacing: "0.03em" }}>
                    PAYMENT VERIFICATION
                  </h3>
                  <span className="bf-badge">
                    {latestPay ? latestPay.status.toUpperCase() : "UNPAID"}
                  </span>
                </div>
                {latestPay ? (
                  <div className="bf-grid">
                    <p style={{ margin: 0 }}>
                      <strong>Amount:</strong> {formatPkr(latestPay.amount)} &bull;{" "}
                      <strong>Gateway:</strong> {latestPay.gateway.toUpperCase()} &bull;{" "}
                      <strong>Ref:</strong> <code className="bf-code">{latestPay.transactionId ?? latestPay.basketId}</code>
                    </p>
                    {latestPay.proofMediaId ? (
                      <div className="bf-grid">
                        <img
                          src={`/api/admin/subscription-payments/${latestPay.id}/proof`}
                          alt={`Payment receipt for ${detailBakery.name}`}
                          style={{
                            maxWidth: "100%",
                            maxHeight: "340px",
                            objectFit: "contain",
                            borderRadius: "10px",
                            border: "1px solid var(--bf-border)",
                            background: "#FFFFFF",
                          }}
                        />
                        <div className="bf-actions">
                          <a
                            href={`/api/admin/subscription-payments/${latestPay.id}/proof`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="bf-btn bf-btn-secondary"
                          >
                            View Full Size
                          </a>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="bf-status bf-status-warn" role="status">
                    <span>Payment Proof Not Uploaded.</span>
                  </div>
                )}
              </div>

              <div className="bf-row-between" style={{ flexWrap: "wrap", gap: "8px" }}>
                <span className="bf-hint">Admin Governance Actions:</span>
                <div className="bf-actions">
                  {(detailBakery.status === "pending" || detailBakery.status === "rejected") && (
                    <button
                      type="button"
                      className="bf-btn bf-btn-primary"
                      disabled={mutating}
                      onClick={() => {
                        setPendingAction({ bakeryId: detailBakery.id, bakeryName: detailBakery.name, action: "approve" });
                        setDetailBakery(null);
                      }}
                    >
                      Approve Application
                    </button>
                  )}
                  {detailBakery.status === "pending" && (
                    <button
                      type="button"
                      className="bf-btn bf-btn-secondary"
                      disabled={mutating}
                      onClick={() => {
                        setPendingAction({ bakeryId: detailBakery.id, bakeryName: detailBakery.name, action: "reject" });
                        setDetailBakery(null);
                      }}
                    >
                      Reject Application
                    </button>
                  )}
                  {detailBakery.status === "approved" && (
                    <button
                      type="button"
                      className="bf-btn bf-btn-secondary"
                      disabled={mutating}
                      onClick={() => {
                        setPendingAction({ bakeryId: detailBakery.id, bakeryName: detailBakery.name, action: "suspend" });
                        setDetailBakery(null);
                      }}
                    >
                      Suspend Bakery
                    </button>
                  )}
                  {detailBakery.status === "suspended" && (
                    <button
                      type="button"
                      className="bf-btn bf-btn-primary"
                      disabled={mutating}
                      onClick={() => {
                        setPendingAction({ bakeryId: detailBakery.id, bakeryName: detailBakery.name, action: "reinstate" });
                        setDetailBakery(null);
                      }}
                    >
                      Reinstate Bakery
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
}
