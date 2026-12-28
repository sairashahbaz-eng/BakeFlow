import {
  useCallback,
  useEffect,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { Link } from "react-router-dom";
import {
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Flame,
  Home,
  MapPin,
  MessageCircle,
  Package,
  PackageSearch,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Store,
  Truck,
  Upload,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type {
  FulfillmentMode,
  OrderStatus,
  PrivateOrderTrackingData,
} from "../../shared/orders.ts";
import {
  DEMO_TRANSFER_INSTRUCTIONS,
  type PaymentProofMethod,
} from "../../shared/payments.ts";
import { formatPkr } from "../../shared/plans.ts";
import {
  ApiRequestError,
  fetchPrivateOrderTracking,
  uploadOrderPaymentProof,
} from "../lib/api.ts";
import { buildWhatsAppUrl } from "../lib/cart.ts";
import {
  buildTrackingStepper,
  createDemoTrackingOrder,
  type TrackingStepIcon,
} from "../lib/trackingStepper.ts";

type TrackState =
  | { status: "missing" }
  | { status: "loading" }
  | { status: "invalid"; message: string }
  | { status: "ready"; data: PrivateOrderTrackingData; isDemo: boolean };

const STEP_ICON_MAP: Record<TrackingStepIcon, LucideIcon> = {
  receipt: Receipt,
  check: CheckCircle2,
  flame: Flame,
  package: Package,
  truck: Truck,
  home: Home,
};

const DEMO_DELIVERY_PHASES: ReadonlyArray<{ status: OrderStatus; label: string }> = [
  { status: "pending", label: "Order Placed" },
  { status: "confirmed", label: "Confirmed" },
  { status: "preparing", label: "Baking" },
  { status: "ready", label: "Waiting for Rider" },
  { status: "out_for_delivery", label: "Dispatched" },
  { status: "delivered", label: "Delivered" },
];

const DEMO_PICKUP_PHASES: ReadonlyArray<{ status: OrderStatus; label: string }> = [
  { status: "pending", label: "Order Placed" },
  { status: "confirmed", label: "Confirmed" },
  { status: "preparing", label: "Baking" },
  { status: "ready", label: "Ready for Pickup" },
  { status: "delivered", label: "Picked Up" },
];

function readTokenFromHash(): string {
  if (typeof window === "undefined") return "";
  return window.location.hash.replace(/^#/, "").trim();
}

function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-PK", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function friendlyStatusLabel(status: string): string {
  switch (status) {
    case "pending":
      return "Order Placed";
    case "confirmed":
      return "Confirmed";
    case "preparing":
      return "Baking";
    case "ready":
      return "Waiting for Rider";
    case "out_for_delivery":
      return "Dispatched";
    case "delivered":
      return "Delivered";
    case "rejected":
      return "Rejected";
    case "cancelled":
      return "Cancelled";
    default:
      return status;
  }
}

export function TrackOrderPage() {
  const [token, setToken] = useState<string>(() => readTokenFromHash());
  const [inputValue, setInputValue] = useState<string>("");
  const [state, setState] = useState<TrackState>(() =>
    readTokenFromHash() ? { status: "loading" } : { status: "missing" }
  );
  const [demoMode, setDemoMode] = useState<FulfillmentMode>("delivery");
  const [demoStatus, setDemoStatus] = useState<OrderStatus>("preparing");

  const [proofOpen, setProofOpen] = useState(false);
  const [proofMethod, setProofMethod] = useState<PaymentProofMethod>("bank");
  const [proofAmount, setProofAmount] = useState<string>("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [proofFeedback, setProofFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Sync token whenever URL hash changes (back/forward navigation or pasted link)
  useEffect(() => {
    const onHashChange = () => {
      const next = readTokenFromHash();
      setToken(next);
      if (!next) {
        setState({ status: "missing" });
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const refreshTracking = useCallback(async () => {
    if (state.status === "ready" && state.isDemo) {
      setState({
        status: "ready",
        data: createDemoTrackingOrder(demoStatus, demoMode),
        isDemo: true,
      });
      return;
    }
    if (!token) {
      setState({ status: "missing" });
      return;
    }
    setState({ status: "loading" });
    try {
      const data = await fetchPrivateOrderTracking(token);
      setState({ status: "ready", data, isDemo: false });
      setProofAmount(
        String(
          data.advance > 0 && data.verifiedPaid < data.advance
            ? data.advance
            : data.amountDue
        )
      );
    } catch (err) {
      setState({
        status: "invalid",
        message:
          err instanceof ApiRequestError
            ? err.message
            : "Could not load tracking details.",
      });
    }
  }, [token, state, demoStatus, demoMode]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    fetchPrivateOrderTracking(token, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ status: "ready", data, isDemo: false });
          setProofAmount((prev) =>
            prev ||
            String(
              data.advance > 0 && data.verifiedPaid < data.advance
                ? data.advance
                : data.amountDue
            )
          );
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

  function handleLookupSubmit(e: FormEvent) {
    e.preventDefault();
    const raw = inputValue.trim();
    if (!raw) return;
    const hashPart = raw.includes("#") ? raw.split("#")[1]?.trim() ?? "" : raw;
    if (!hashPart) return;
    setProofFeedback(null);
    setProofOpen(false);
    window.location.hash = hashPart;
    setToken(hashPart);
    setState({ status: "loading" });
  }

  function enterDemoMode(nextStatus: OrderStatus, nextMode: FulfillmentMode) {
    setDemoStatus(nextStatus);
    setDemoMode(nextMode);
    setProofFeedback(null);
    const data = createDemoTrackingOrder(nextStatus, nextMode);
    setState({ status: "ready", data, isDemo: true });
    setProofAmount(String(data.amountDue || 1800));
  }

  async function handleProofSubmit(e: FormEvent) {
    e.preventDefault();
    if (state.status === "ready" && state.isDemo) {
      setProofFeedback({
        kind: "success",
        text: "Demo preview: receipt upload is disabled in demo mode. Open a real order link to upload.",
      });
      return;
    }
    if (!token || !proofFile) {
      setProofFeedback({
        kind: "error",
        text: "Choose a JPEG, PNG, or WebP receipt image.",
      });
      return;
    }
    const amount = Number(proofAmount);
    if (!Number.isInteger(amount) || amount <= 0) {
      setProofFeedback({
        kind: "error",
        text: "Enter a positive whole PKR amount.",
      });
      return;
    }

    setUploading(true);
    setProofFeedback(null);
    try {
      const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
        b.toString(16).padStart(2, "0")
      ).join("");
      await uploadOrderPaymentProof(token, key, {
        method: proofMethod,
        amount,
        file: proofFile,
      });
      setProofFile(null);
      setProofFeedback({
        kind: "success",
        text: "Payment proof uploaded. Amount due updates only after owner verification.",
      });
      await refreshTracking();
    } catch (err) {
      setProofFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not upload proof.",
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopiedLink(false);
    }
  }

  const selectedInstruction =
    DEMO_TRANSFER_INSTRUCTIONS.find((i) => i.method === proofMethod) ??
    DEMO_TRANSFER_INSTRUCTIONS[0];

  const trackingData = state.status === "ready" ? state.data : null;
  const stepper = trackingData
    ? buildTrackingStepper(
        trackingData.status,
        trackingData.mode,
        trackingData.events
      )
    : null;
  const paidPercent =
    trackingData && trackingData.total > 0
      ? Math.min(100, Math.round((trackingData.verifiedPaid / trackingData.total) * 100))
      : 0;
  const whatsappUrl = trackingData
    ? buildWhatsAppUrl(trackingData.bakeryPhone, trackingData.bakeryName)
    : null;

  const demoPhases =
    demoMode === "pickup" ? DEMO_PICKUP_PHASES : DEMO_DELIVERY_PHASES;

  return (
    <section className="bf-track-page" aria-labelledby="track-heading">
      {/* Compact Top Lookup Header */}
      <div className="bf-track-lookup bf-patisserie-card">
        <div className="bf-track-lookup-head">
          <div className="bf-track-title-group">
            <span className="bf-card-icon-badge" aria-hidden="true">
              <PackageSearch size={20} />
            </span>
            <div>
              <p className="bf-eyebrow" style={{ margin: 0 }}>
                Live Order Journey
              </p>
              <h1 id="track-heading" className="bf-track-heading">
                Track Your Order
              </h1>
            </div>
          </div>

          <form
            className="bf-track-search-form"
            onSubmit={handleLookupSubmit}
          >
            <input
              name="trackInput"
              type="text"
              className="bf-input"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              aria-label="Paste private tracking link or token"
              placeholder="Paste your private tracking link or code..."
            />
            <button type="submit" className="bf-btn bf-btn-primary">
              Track Order
            </button>
            <button
              type="button"
              className="bf-btn bf-btn-secondary"
              onClick={() => enterDemoMode("preparing", demoMode)}
            >
              Try Demo Order
            </button>
          </form>
        </div>

        {/* Interactive Demo Phase Switcher */}
        {state.status === "ready" && state.isDemo && (
          <div className="bf-demo-controls" aria-label="Demo tracking controls">
            <div className="bf-demo-mode-row">
              <span className="bf-demo-label">Demo Mode Preview</span>
              <div className="bf-demo-toggle" role="group" aria-label="Fulfillment mode">
                <button
                  type="button"
                  className={`bf-demo-chip${demoMode === "delivery" ? " is-active" : ""}`}
                  onClick={() => enterDemoMode(demoStatus, "delivery")}
                >
                  <Truck size={14} aria-hidden="true" />
                  <span>Delivery</span>
                </button>
                <button
                  type="button"
                  className={`bf-demo-chip${demoMode === "pickup" ? " is-active" : ""}`}
                  onClick={() =>
                    enterDemoMode(
                      demoStatus === "out_for_delivery" ? "ready" : demoStatus,
                      "pickup"
                    )
                  }
                >
                  <Store size={14} aria-hidden="true" />
                  <span>Pickup</span>
                </button>
              </div>
            </div>

            <div className="bf-demo-phases" role="group" aria-label="Preview order phase">
              {demoPhases.map((phase) => (
                <button
                  key={phase.status}
                  type="button"
                  className={`bf-demo-phase-pill${trackingData?.status === phase.status ? " is-active" : ""}`}
                  onClick={() => enterDemoMode(phase.status, demoMode)}
                >
                  {phase.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Empty / Loading / Error States */}
      {state.status === "missing" && (
        <div className="bf-patisserie-card bf-track-empty" role="status">
          <PackageSearch size={36} className="bf-track-empty-icon" aria-hidden="true" />
          <h2 className="bf-card-title">Enter Your Tracking Link</h2>
          <p className="bf-card-copy" style={{ maxWidth: "52ch" }}>
            Open the full private link given after checkout to view your live baking, rider dispatch, and payment status. Want to preview how it works first?
          </p>
          <button
            type="button"
            className="bf-btn bf-btn-primary"
            onClick={() => enterDemoMode("preparing", "delivery")}
          >
            Try Demo Order
          </button>
        </div>
      )}

      {state.status === "loading" && (
        <div className="bf-patisserie-card bf-track-empty" role="status" aria-live="polite">
          <RefreshCw size={28} className="bf-spin-icon" aria-hidden="true" />
          <p className="bf-card-copy">Fetching your live order route...</p>
        </div>
      )}

      {state.status === "invalid" && (
        <div className="bf-status bf-status-error" role="alert">
          <span>{state.message}</span>
          <button
            type="button"
            className="bf-btn bf-btn-secondary"
            onClick={() => enterDemoMode("preparing", "delivery")}
          >
            Try Demo Order
          </button>
        </div>
      )}

      {/* 1 + 1(2) Layout Grid: ~75% Tracking Details | ~25% Stacked Payment + Contact */}
      {state.status === "ready" && trackingData && stepper && (
        <div className="bf-track-grid">
          {/* LEFT (~75%): Tracking Details */}
          <article
            className="bf-patisserie-card bf-track-main-card"
            aria-labelledby="tracking-details-heading"
          >
            <div className="bf-track-main-head">
              <div>
                <span className="bf-track-ref-label">Order Reference</span>
                <div className="bf-track-ref-row">
                  <h2 id="tracking-details-heading" className="bf-track-ref-code">
                    {trackingData.reference}
                  </h2>
                  <span
                    className={`bf-track-status-pill${stepper.isTerminalException ? " is-error" : trackingData.status === "delivered" ? " is-done" : ""}`}
                  >
                    {stepper.isTerminalException ? (
                      <XCircle size={14} aria-hidden="true" />
                    ) : trackingData.status === "delivered" ? (
                      <CheckCircle2 size={14} aria-hidden="true" />
                    ) : (
                      <Flame size={14} aria-hidden="true" />
                    )}
                    <span>{stepper.currentLabel}</span>
                  </span>
                </div>
                <p className="bf-track-bakery-sub">{trackingData.bakeryName}</p>
              </div>

              <button
                type="button"
                className="bf-btn bf-btn-secondary"
                onClick={() => void refreshTracking()}
              >
                <RefreshCw size={15} aria-hidden="true" />
                <span>Refresh Status</span>
              </button>
            </div>

            {/* Key Fulfillment Meta Strip */}
            <div className="bf-track-meta-strip">
              <div className="bf-track-meta-item">
                {trackingData.mode === "delivery" ? (
                  <Truck size={16} aria-hidden="true" />
                ) : (
                  <Store size={16} aria-hidden="true" />
                )}
                <div>
                  <span className="bf-meta-label">Fulfillment</span>
                  <strong>
                    {trackingData.mode === "delivery" ? "Delivery" : "Store Pickup"}
                  </strong>
                </div>
              </div>
              <div className="bf-track-meta-item">
                <Calendar size={16} aria-hidden="true" />
                <div>
                  <span className="bf-meta-label">Service Date</span>
                  <strong>{trackingData.serviceDate}</strong>
                </div>
              </div>
              <div className="bf-track-meta-item">
                <Clock size={16} aria-hidden="true" />
                <div>
                  <span className="bf-meta-label">Time Slot</span>
                  <strong>{trackingData.slot}</strong>
                </div>
              </div>
              {trackingData.areaName && (
                <div className="bf-track-meta-item">
                  <MapPin size={16} aria-hidden="true" />
                  <div>
                    <span className="bf-meta-label">Area</span>
                    <strong>{trackingData.areaName}</strong>
                  </div>
                </div>
              )}
            </div>

            {/* Exception Alert */}
            {stepper.isTerminalException && (
              <div className="bf-status bf-status-error" role="alert">
                <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                  <XCircle size={18} aria-hidden="true" />
                  <span>
                    This order has been{" "}
                    <strong>{stepper.exceptionKind}</strong>. Progress stopped at the last completed step shown below.
                  </span>
                </span>
              </div>
            )}

            {/* TCS-Style Visual Route Node Stepper */}
            <div className="bf-route-panel" aria-label="Order progress route">
              <div className="bf-route-panel-head">
                <h3 className="bf-subpanel-title">Order Route</h3>
                <span className="bf-route-pct">{stepper.progressPercent}% Complete</span>
              </div>

              <div
                className="bf-route-stepper"
                style={
                  { "--bf-step-count": stepper.steps.length } as CSSProperties
                }
              >
                <div className="bf-route-rail-bg" aria-hidden="true">
                  <div
                    className={`bf-route-rail-fill${stepper.isTerminalException ? " is-error" : ""}`}
                    style={
                      {
                        "--bf-progress-pct": `${stepper.progressPercent}%`,
                      } as CSSProperties
                    }
                  />
                </div>

                {stepper.steps.map((step) => {
                  const Icon = STEP_ICON_MAP[step.icon];
                  return (
                    <div
                      key={step.key}
                      className={`bf-route-node is-${step.state}`}
                      aria-current={step.state === "current" ? "step" : undefined}
                    >
                      <div className="bf-route-circle">
                        {step.state === "completed" ? (
                          <Check size={18} strokeWidth={2.75} aria-hidden="true" />
                        ) : (
                          <Icon size={18} aria-hidden="true" />
                        )}
                      </div>
                      <div className="bf-route-text">
                        <span className="bf-route-label">{step.label}</span>
                        <span className="bf-route-sub">{step.subtitle}</span>
                        {step.timestamp && (
                          <span className="bf-route-time">
                            {formatShortTime(step.timestamp)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Lower Sub-Grid: Ordered Items + Activity Log */}
            <div className="bf-track-lower-grid">
              <div className="bf-track-subpanel">
                <h3 className="bf-subpanel-title">Ordered Items</h3>
                <ul className="bf-items-list">
                  {trackingData.items.map((item) => (
                    <li key={item.id} className="bf-item-row">
                      <span className="bf-item-qty">{item.qty}&times;</span>
                      <span className="bf-item-name">{item.label}</span>
                      <strong className="bf-item-price">
                        {formatPkr(item.unitPrice * item.qty)}
                      </strong>
                    </li>
                  ))}
                </ul>
                <div className="bf-item-totals">
                  <div className="bf-summary-line">
                    <span>Delivery Fee</span>
                    <span>
                      {trackingData.deliveryFee === 0
                        ? "Free"
                        : formatPkr(trackingData.deliveryFee)}
                    </span>
                  </div>
                  <div className="bf-summary-line is-grand">
                    <span>Total</span>
                    <strong>{formatPkr(trackingData.total)}</strong>
                  </div>
                </div>
              </div>

              <div className="bf-track-subpanel">
                <h3 className="bf-subpanel-title">Activity Log</h3>
                <ol className="bf-activity-list">
                  {trackingData.events.map((evt) => (
                    <li key={evt.id} className="bf-activity-row">
                      <span className="bf-activity-dot" aria-hidden="true" />
                      <div>
                        <strong>{friendlyStatusLabel(evt.status)}</strong>
                        <span className="bf-activity-meta">
                          {formatShortTime(evt.occurredAt)} &bull; {evt.actor}
                        </span>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </article>

          {/* RIGHT (~25%): 2 Vertically Stacked Dedicated Cards */}
          <aside className="bf-track-sidebar" aria-label="Payment and bakery details">
            {/* Stacked Card 1: Payment Details */}
            <section
              className="bf-patisserie-card bf-track-side-card"
              aria-labelledby="payment-details-heading"
            >
              <div className="bf-side-card-head">
                <span className="bf-card-icon-badge" aria-hidden="true">
                  <CreditCard size={18} />
                </span>
                <h2 id="payment-details-heading" className="bf-side-card-title">
                  Payment Details
                </h2>
              </div>

              <div className="bf-pay-badges">
                <span
                  className={`bf-pay-pill is-${trackingData.paymentStatus}`}
                >
                  {trackingData.paymentStatus.toUpperCase()}
                </span>
                <span className="bf-plan-pill">
                  {trackingData.method === "cod" ? "Cash on Delivery" : "Transfer"}
                </span>
              </div>

              <div className="bf-pay-progress" aria-label={`Paid ${paidPercent}%`}>
                <div
                  className="bf-pay-progress-fill"
                  style={{ width: `${paidPercent}%` }}
                />
              </div>

              <div className="bf-summary-rows">
                <div className="bf-summary-line">
                  <span>Order Total</span>
                  <strong>{formatPkr(trackingData.total)}</strong>
                </div>
                <div className="bf-summary-line">
                  <span>Verified Paid</span>
                  <strong className="bf-text-success">
                    {formatPkr(trackingData.verifiedPaid)}
                  </strong>
                </div>
                <div className="bf-summary-line is-due">
                  <span>Amount Due</span>
                  <strong>{formatPkr(trackingData.amountDue)}</strong>
                </div>
              </div>

              {trackingData.payments.length > 0 && (
                <div className="bf-pay-history">
                  <span className="bf-meta-label">Payment History</span>
                  <ul>
                    {trackingData.payments.map((p) => (
                      <li key={p.id}>
                        <span>{p.method.toUpperCase()}</span>
                        <strong>{formatPkr(p.amount)}</strong>
                        <span className="bf-pay-history-status">{p.status}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {trackingData.amountDue > 0 &&
                trackingData.status !== "rejected" &&
                trackingData.status !== "cancelled" && (
                  <div className="bf-proof-drawer">
                    <button
                      type="button"
                      className="bf-btn bf-btn-primary bf-btn-block"
                      aria-expanded={proofOpen}
                      onClick={() => setProofOpen((prev) => !prev)}
                    >
                      <Upload size={15} aria-hidden="true" />
                      <span>Upload Payment Receipt</span>
                      {proofOpen ? (
                        <ChevronUp size={15} aria-hidden="true" />
                      ) : (
                        <ChevronDown size={15} aria-hidden="true" />
                      )}
                    </button>

                    {proofOpen && (
                      <form
                        className="bf-proof-form"
                        onSubmit={(e) => void handleProofSubmit(e)}
                      >
                        <div className="bf-field">
                          <label htmlFor="proof-method" className="bf-label">
                            Channel
                          </label>
                          <select
                            id="proof-method"
                            className="bf-input"
                            value={proofMethod}
                            disabled={uploading}
                            onChange={(e) =>
                              setProofMethod(e.target.value as PaymentProofMethod)
                            }
                          >
                            <option value="bank">Bank Transfer</option>
                            <option value="jazzcash">JazzCash</option>
                            <option value="easypaisa">Easypaisa</option>
                          </select>
                        </div>

                        {selectedInstruction && (
                          <div className="bf-transfer-box">
                            <span className="bf-meta-label">
                              {selectedInstruction.label} (Demo)
                            </span>
                            <strong>{selectedInstruction.accountTitle}</strong>
                            <code className="bf-code">
                              {selectedInstruction.accountNumber}
                            </code>
                          </div>
                        )}

                        <div className="bf-field">
                          <label htmlFor="proof-amount" className="bf-label">
                            Amount (PKR)
                          </label>
                          <input
                            id="proof-amount"
                            type="number"
                            min="1"
                            className="bf-input"
                            value={proofAmount}
                            disabled={uploading}
                            onChange={(e) => setProofAmount(e.target.value)}
                          />
                        </div>

                        <div className="bf-field">
                          <label htmlFor="proof-file" className="bf-label">
                            Receipt (JPEG/PNG/WebP)
                          </label>
                          <input
                            id="proof-file"
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="bf-file-input"
                            disabled={uploading}
                            onChange={(e) =>
                              setProofFile(e.target.files?.[0] ?? null)
                            }
                          />
                        </div>

                        {proofFeedback && (
                          <div
                            className={
                              proofFeedback.kind === "success"
                                ? "bf-status bf-status-success"
                                : "bf-status bf-status-error"
                            }
                            role={proofFeedback.kind === "error" ? "alert" : "status"}
                            style={{ fontSize: "0.85rem", padding: "10px 12px" }}
                          >
                            <span>{proofFeedback.text}</span>
                          </div>
                        )}

                        <button
                          type="submit"
                          className="bf-btn bf-btn-primary bf-btn-block"
                          disabled={uploading}
                        >
                          {uploading ? "Uploading..." : "Submit Receipt"}
                        </button>
                      </form>
                    )}
                  </div>
                )}
            </section>

            {/* Stacked Card 2: Contact & Bakery Details */}
            <section
              className="bf-patisserie-card bf-track-side-card"
              aria-labelledby="contact-details-heading"
            >
              <div className="bf-side-card-head">
                <span className="bf-card-icon-badge" aria-hidden="true">
                  <Store size={18} />
                </span>
                <h2 id="contact-details-heading" className="bf-side-card-title">
                  Contact Details
                </h2>
              </div>

              <div className="bf-contact-info">
                <strong>{trackingData.bakeryName}</strong>
                <span className="bf-hint">
                  {trackingData.mode === "delivery"
                    ? trackingData.areaName ?? "Delivery order"
                    : "In-store pickup"}
                  {" "}&bull; Slot {trackingData.slot}
                </span>
              </div>

              <div className="bf-contact-actions">
                {whatsappUrl && (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bf-btn bf-btn-primary bf-btn-block"
                  >
                    <MessageCircle size={16} aria-hidden="true" />
                    <span>Contact on WhatsApp</span>
                  </a>
                )}

                <Link
                  to={`/store/${trackingData.bakerySlug}`}
                  className="bf-btn bf-btn-secondary bf-btn-block"
                >
                  <ExternalLink size={15} aria-hidden="true" />
                  <span>Visit Storefront</span>
                </Link>

                <button
                  type="button"
                  className="bf-btn bf-btn-secondary bf-btn-block"
                  onClick={() => void handleCopyLink()}
                >
                  {copiedLink ? (
                    <Check size={15} aria-hidden="true" />
                  ) : (
                    <Copy size={15} aria-hidden="true" />
                  )}
                  <span>{copiedLink ? "Link Copied" : "Copy Tracking Link"}</span>
                </button>
              </div>

              <div className="bf-privacy-note">
                <ShieldCheck size={15} aria-hidden="true" />
                <span>
                  Keep this link private. Personal contact and address details stay hidden here for your safety.
                </span>
              </div>
            </section>
          </aside>
        </div>
      )}
    </section>
  );
}
