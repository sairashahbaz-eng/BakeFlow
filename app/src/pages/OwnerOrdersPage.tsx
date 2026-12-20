
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type {
  OrderStatus,
  OwnerOrderDetail,
  OwnerOrderSummary,
} from "../../shared/orders.ts";
import type { PaymentRecord } from "../../shared/payments.ts";
import { formatPkr } from "../../shared/plans.ts";
import {
  ApiRequestError,
  fetchOwnerOrderDetail,
  fetchOwnerOrders,
  fetchOwnerPayments,
  recordOrderCashPayment,
  reviewOwnerPaymentApi,
  updateOwnerOrderStatus,
} from "../lib/api.ts";

type OrdersState =
  | { status: "loading" }
  | { status: "unauthenticated" }
  | { status: "no_bakery" }
  | { status: "error"; message: string }
  | { status: "ready"; orders: OwnerOrderSummary[] };

export function OwnerOrdersPage() {
  const [state, setState] = useState<OrdersState>({ status: "loading" });
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<OwnerOrderDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [cashAmount, setCashAmount] = useState("");
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const loadOrders = useCallback(async (status: string, serviceDate: string) => {
    try {
      const orders = await fetchOwnerOrders({ status, serviceDate });
      setState({ status: "ready", orders });
    } catch (err) {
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
        message: err instanceof Error ? err.message : "Could not load orders.",
      });
    }
  }, []);

  useEffect(() => {
    let active = true;

    fetchOwnerOrders({ status: statusFilter, serviceDate: dateFilter })
      .then((orders) => {
        if (active) setState({ status: "ready", orders });
      })
      .catch((err) => {
        if (!active) return;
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
          message: err instanceof Error ? err.message : "Could not load orders.",
        });
      });

    return () => {
      active = false;
    };
  }, [statusFilter, dateFilter]);

  async function loadPayments(orderId: string) {
    setPaymentsLoading(true);
    try {
      const records = await fetchOwnerPayments();
      setPayments(records.filter((payment) => payment.orderId === orderId));
    } catch (err) {
      setPayments([]);
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not load payment proofs.",
      });
    } finally {
      setPaymentsLoading(false);
    }
  }

  async function refreshSelectedOrder(orderId: string) {
    const updated = await fetchOwnerOrderDetail(orderId);
    setSelectedOrder(updated);
    setCashAmount(updated.amountDue > 0 ? String(updated.amountDue) : "");
    await loadPayments(orderId);
  }

  async function handleSelectOrder(orderId: string) {
    setDetailLoading(true);
    setFeedback(null);
    setPayments([]);

    try {
      const detail = await fetchOwnerOrderDetail(orderId);
      setSelectedOrder(detail);
      setCashAmount(detail.amountDue > 0 ? String(detail.amountDue) : "");
      await loadPayments(orderId);
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not load order details.",
      });
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleReviewPayment(
    paymentId: string,
    action: "verify" | "reject"
  ) {
    const confirmed = window.confirm(
      action === "verify"
        ? "Verify this payment proof? The verified amount will reduce the order's due."
        : "Reject this payment proof? The order's due will remain unchanged."
    );

    if (!confirmed || !selectedOrder) return;

    setMutating(true);
    setFeedback(null);

    try {
      await reviewOwnerPaymentApi(paymentId, action);
      await refreshSelectedOrder(selectedOrder.id);

      setFeedback({
        kind: "success",
        text:
          action === "verify"
            ? "Payment proof verified successfully. Order balance updated."
            : "Payment proof rejected. Order balance remains unchanged.",
      });

      await loadOrders(statusFilter, dateFilter);
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not review payment proof.",
      });
    } finally {
      setMutating(false);
    }
  }

  async function handleRecordCash(orderId: string) {
    const amount = Number(cashAmount);

    if (!Number.isInteger(amount) || amount <= 0) {
      setFeedback({ kind: "error", text: "Enter a positive integer cash amount." });
      return;
    }

    setMutating(true);
    setFeedback(null);

    try {
      await recordOrderCashPayment(orderId, amount);
      await refreshSelectedOrder(orderId);

      setFeedback({
        kind: "success",
        text: `Recorded PKR ${amount} cash payment.`,
      });
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not record cash payment.",
      });
    } finally {
      setMutating(false);
    }
  }

  async function handleTransition(orderId: string, nextStatus: OrderStatus) {
    setMutating(true);
    setFeedback(null);

    try {
      const updated = await updateOwnerOrderStatus(orderId, nextStatus);
      setSelectedOrder(updated);

      setFeedback({
        kind: "success",
        text: `Order ${updated.reference} moved to ${updated.status}.`,
      });

      await loadOrders(statusFilter, dateFilter);
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not update order status.",
      });
    } finally {
      setMutating(false);
    }
  }

  return (
    <section aria-labelledby="orders-heading">
      <div className="bf-row-between" style={{ marginBottom: "16px" }}>
        <div>
          <p className="bf-eyebrow">Owner fulfillment queue</p>
          <h1 id="orders-heading" className="bf-h1" style={{ marginBottom: 0 }}>
            Orders
          </h1>
        </div>

        <Link to="/dashboard" className="bf-btn bf-btn-secondary">
          Back to dashboard
        </Link>
      </div>

      {state.status === "loading" && (
        <div className="bf-status" role="status">
          <span>Loading orders...</span>
        </div>
      )}

      {state.status === "unauthenticated" && (
        <div className="bf-card">
          <div className="bf-status bf-status-warn" role="alert">
            <span>Sign in as a bakery owner to view your order queue.</span>
          </div>
          <Link to="/login" className="bf-btn bf-btn-primary">
            Sign in
          </Link>
        </div>
      )}

      {state.status === "no_bakery" && (
        <div className="bf-card">
          <div className="bf-status bf-status-warn">
            <span>Set up your bakery first before managing orders.</span>
          </div>
          <Link to="/setup" className="bf-btn bf-btn-primary">
            Set up bakery
          </Link>
        </div>
      )}

      {state.status === "error" && (
        <div className="bf-status bf-status-error" role="alert">
          <span>{state.message}</span>
        </div>
      )}

      {state.status === "ready" && (
        <div className="bf-grid" style={{ gap: "20px" }}>
          <div className="bf-card">
            <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "end" }}>
              <div className="bf-field">
                <label htmlFor="order-status-filter" className="bf-label">
                  Status
                </label>
                <select
                  id="order-status-filter"
                  className="bf-input"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="all">All statuses</option>
                  <option value="pending">Pending</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="preparing">Preparing</option>
                  <option value="ready">Ready</option>
                  <option value="out_for_delivery">Out for delivery</option>
                  <option value="delivered">Delivered</option>
                  <option value="rejected">Rejected</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              <div className="bf-field">
                <label htmlFor="order-date-filter" className="bf-label">
                  Service date
                </label>
                <input
                  id="order-date-filter"
                  type="date"
                  className="bf-input"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                />
              </div>

              {dateFilter && (
                <button
                  type="button"
                  className="bf-btn bf-btn-secondary"
                  onClick={() => setDateFilter("")}
                >
                  Clear date
                </button>
              )}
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
            >
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="bf-grid bf-grid-2">
            <article className="bf-card">
              <h2 style={{ margin: 0, fontSize: "1.25rem" }}>
                Queue ({state.orders.length})
              </h2>

              {state.orders.length === 0 ? (
                <p className="bf-hint">No orders match the current filters.</p>
              ) : (
                <div className="bf-grid">
                  {state.orders.map((order) => (
                    <div
                      key={order.id}
                      className="bf-card"
                      style={{ background: "var(--bf-paper)" }}
                    >
                      <div className="bf-row-between">
                        <strong>{order.reference}</strong>
                        <span className="bf-badge">{order.status.toUpperCase()}</span>
                      </div>

                      <p style={{ margin: 0 }}>
                        {order.guestName} &bull; {order.phone}
                      </p>

                      <p className="bf-hint">
                        {order.serviceDate} ({order.slot}) &bull; {order.mode.toUpperCase()}{" "}
                        {order.areaName ? `(${order.areaName})` : ""} &bull;{" "}
                        <strong>{formatPkr(order.total)}</strong>
                      </p>

                      <button
                        type="button"
                        className="bf-btn bf-btn-secondary"
                        disabled={detailLoading}
                        onClick={() => void handleSelectOrder(order.id)}
                      >
                        View details
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </article>

            <article className="bf-card">
              <h2 style={{ margin: 0, fontSize: "1.25rem" }}>Order details</h2>

              {!selectedOrder ? (
                <p className="bf-hint">
                  Select an order from the queue to view items and history.
                </p>
              ) : (
                <div className="bf-grid">
                  <div className="bf-row-between">
                    <strong>{selectedOrder.reference}</strong>
                    <span className="bf-badge">
                      {selectedOrder.status.toUpperCase()}
                    </span>
                  </div>

                  <p style={{ margin: 0 }}>
                    <strong>Customer:</strong> {selectedOrder.guestName} ({selectedOrder.phone})
                  </p>

                  <p style={{ margin: 0 }}>
                    <strong>Fulfillment:</strong> {selectedOrder.mode.toUpperCase()} &bull;{" "}
                    {selectedOrder.serviceDate} ({selectedOrder.slot})
                  </p>

                  {selectedOrder.address && (
                    <p style={{ margin: 0 }}>
                      <strong>Address:</strong> {selectedOrder.address}
                    </p>
                  )}

                  <p style={{ margin: 0 }}>
                    <strong>Total:</strong> {formatPkr(selectedOrder.total)} (Delivery{" "}
                    {formatPkr(selectedOrder.deliveryFee)})
                  </p>

                  <p style={{ margin: 0 }}>
                    <strong>Payment:</strong>{" "}
                    <span className="bf-badge">
                      {selectedOrder.paymentStatus.toUpperCase()}
                    </span>{" "}
                    &bull; Paid {formatPkr(selectedOrder.verifiedPaid)} &bull; Due{" "}
                    {formatPkr(selectedOrder.amountDue)}
                  </p>

                  <div
                    style={{
                      border: "1px solid var(--bf-border, #ead5df)",
                      borderRadius: "14px",
                      padding: "14px",
                      display: "grid",
                      gap: "12px",
                    }}
                  >
                    <div className="bf-row-between">
                      <strong>Payment proofs</strong>
                      <span className="bf-badge">{payments.length}</span>
                    </div>

                    {paymentsLoading ? (
                      <p className="bf-hint">Loading payment records...</p>
                    ) : payments.length === 0 ? (
                      <p className="bf-hint">
                        No transfer payment proof has been uploaded for this order.
                      </p>
                    ) : (
                      payments.map((payment) => (
                        <div
                          key={payment.id}
                          style={{
                            display: "grid",
                            gap: "10px",
                            padding: "12px",
                            borderRadius: "12px",
                            background: "var(--bf-paper)",
                          }}
                        >
                          <div className="bf-row-between">
                            <strong>{payment.method.toUpperCase()}</strong>
                            <span className="bf-badge">
                              {payment.status.toUpperCase()}
                            </span>
                          </div>

                          <p style={{ margin: 0 }}>
                            <strong>Submitted amount:</strong> {formatPkr(payment.amount)}
                          </p>

                          <p className="bf-hint" style={{ margin: 0 }}>
                            Uploaded: {new Date(payment.createdAt).toLocaleString()}
                          </p>

                          {payment.proofId ? (
                            <div>
                              <strong>Uploaded receipt</strong>
                              <a
                                href={`/api/owner/media/${encodeURIComponent(payment.proofId)}`}
                                target="_blank"
                                rel="noreferrer"
                                style={{ display: "block", marginTop: "8px" }}
                              >
                                <img
                                  src={`/api/owner/media/${encodeURIComponent(payment.proofId)}`}
                                  alt="Customer uploaded payment receipt"
                                  style={{
                                    display: "block",
                                    width: "100%",
                                    maxWidth: "340px",
                                    maxHeight: "420px",
                                    objectFit: "contain",
                                    borderRadius: "12px",
                                    border: "1px solid var(--bf-border, #ead5df)",
                                    background: "#fff",
                                  }}
                                />
                              </a>
                              <p className="bf-hint">
                                Select the receipt to open the full image.
                              </p>
                            </div>
                          ) : (
                            <p className="bf-hint">No receipt image attached.</p>
                          )}

                          {payment.status === "pending" && payment.proofId && (
                            <div className="bf-actions">
                              <button
                                type="button"
                                className="bf-btn bf-btn-primary"
                                disabled={mutating}
                                onClick={() =>
                                  void handleReviewPayment(payment.id, "verify")
                                }
                              >
                                Verify payment
                              </button>

                              <button
                                type="button"
                                className="bf-btn bf-btn-secondary"
                                disabled={mutating}
                                onClick={() =>
                                  void handleReviewPayment(payment.id, "reject")
                                }
                              >
                                Reject proof
                              </button>
                            </div>
                          )}

                          {payment.status === "verified" && (
                            <p className="bf-status bf-status-success">
                              Payment verified.
                              {payment.reviewedAt
                                ? ` Reviewed ${new Date(payment.reviewedAt).toLocaleString()}.`
                                : ""}
                            </p>
                          )}

                          {payment.status === "rejected" && (
                            <p className="bf-status bf-status-error">
                              This payment proof was rejected.
                            </p>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  {selectedOrder.amountDue > 0 &&
                    selectedOrder.status !== "rejected" &&
                    selectedOrder.status !== "cancelled" && (
                      <div style={{ display: "flex", gap: "8px", alignItems: "end", flexWrap: "wrap" }}>
                        <div className="bf-field">
                          <label htmlFor="cash-amount" className="bf-label">
                            Record cash (PKR)
                          </label>
                          <input
                            id="cash-amount"
                            type="number"
                            min="1"
                            className="bf-input"
                            style={{ maxWidth: "140px" }}
                            value={cashAmount}
                            disabled={mutating}
                            onChange={(e) => setCashAmount(e.target.value)}
                          />
                        </div>

                        <button
                          type="button"
                          className="bf-btn bf-btn-secondary"
                          disabled={mutating}
                          onClick={() => void handleRecordCash(selectedOrder.id)}
                        >
                          Record cash
                        </button>
                      </div>
                    )}

                  <div>
                    <strong>Items snapshot</strong>
                    <ul className="bf-list">
                      {selectedOrder.items.map((item) => (
                        <li key={item.id}>
                          {item.qty} &times; {item.label} @ {formatPkr(item.unitPrice)}
                        </li>
                      ))}
                    </ul>
                  </div>

                  {selectedOrder.allowedTransitions.length > 0 && (
                    <div>
                      <strong>Update status</strong>
                      <div className="bf-actions" style={{ marginTop: "8px" }}>
                        {selectedOrder.allowedTransitions.map((next) => (
                          <button
                            key={next}
                            type="button"
                            className="bf-btn bf-btn-primary"
                            disabled={mutating}
                            onClick={() => void handleTransition(selectedOrder.id, next)}
                          >
                            Move to {next.replace(/_/g, " ")}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <strong>Timeline</strong>
                    <ul className="bf-list">
                      {selectedOrder.events.map((evt) => (
                        <li key={evt.id}>
                          <strong>{evt.status}</strong> ({evt.actor}) &mdash;{" "}
                          {new Date(evt.occurredAt).toLocaleString()}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </article>
          </div>
        </div>
      )}
    </section>
  );
}
