import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import type { PrivateOrderTrackingData } from "../../shared/orders.ts";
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

type TrackState =
  | { status: "missing" }
  | { status: "loading" }
  | { status: "invalid"; message: string }
  | { status: "ready"; data: PrivateOrderTrackingData };

function readTokenFromHash(): string {
  if (typeof window === "undefined") return "";
  return window.location.hash.replace(/^#/, "").trim();
}

export function TrackOrderPage() {
  const [token] = useState<string>(() => readTokenFromHash());
  const [state, setState] = useState<TrackState>(() =>
    readTokenFromHash() ? { status: "loading" } : { status: "missing" }
  );
  const [proofMethod, setProofMethod] = useState<PaymentProofMethod>("bank");
  const [proofAmount, setProofAmount] = useState<string>("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [proofFeedback, setProofFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const refreshTracking = useCallback(async () => {
    if (!token) {
      setState({ status: "missing" });
      return;
    }
    setState({ status: "loading" });
    try {
      const data = await fetchPrivateOrderTracking(token);
      setState({ status: "ready", data });
    } catch (err) {
      setState({
        status: "invalid",
        message:
          err instanceof ApiRequestError
            ? err.message
            : "Could not load tracking details.",
      });
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    fetchPrivateOrderTracking(token, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ status: "ready", data });
          setProofAmount((prev) =>
            prev || String(data.advance > 0 && data.verifiedPaid < data.advance ? data.advance : data.amountDue)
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

  async function handleProofSubmit(e: FormEvent) {
    e.preventDefault();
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

  return (
    <section className="bf-form-panel" aria-labelledby="track-heading">
      <div className="bf-card">
        <p className="bf-eyebrow">Private order tracking</p>
        <h1 id="track-heading" className="bf-h1" style={{ fontSize: "2rem", margin: 0 }}>
          Track your order
        </h1>

        <form
          className="bf-actions"
          style={{ alignItems: "center" }}
          onSubmit={(e) => {
            e.preventDefault();
            const input = (e.currentTarget.elements.namedItem("trackInput") as HTMLInputElement).value.trim();
            if (!input) return;
            const hashPart = input.includes("#") ? input.split("#")[1] : input;
            if (hashPart) {
              window.location.hash = hashPart;
              window.dispatchEvent(new HashChangeEvent("hashchange"));
            }
          }}
        >
          <input
            name="trackInput"
            type="text"
            className="bf-input"
            aria-label="Paste private tracking link or token"
            placeholder="Paste private tracking link or token..."
            style={{ flex: "1 1 240px" }}
          />
          <button type="submit" className="bf-btn bf-btn-primary">
            Track
          </button>
          <button
            type="button"
            className="bf-btn bf-btn-secondary"
            onClick={() =>
              setState({
                status: "ready",
                data: {
                  reference: "DEMO-BF-1024",
                  bakeryName: "Cocoa House (DEMO)",
                  bakerySlug: "cocoa-house",
                  bakeryPhone: "",
                  status: "preparing",
                  mode: "delivery",
                  areaName: "Central",
                  serviceDate: "Demo Tomorrow",
                  slot: "16-19",
                  method: "cod",
                  deliveryFee: 250,
                  total: 3050,
                  advance: 0,
                  verifiedPaid: 0,
                  amountDue: 3050,
                  paymentStatus: "unpaid",
                  items: [
                    {
                      id: "demo-item-1",
                      variantId: null,
                      label: "2 lb Fudge Cake (DEMO)",
                      unitPrice: 2800,
                      qty: 1,
                    },
                  ],
                  events: [
                    { id: "demo-ev-1", status: "pending", actor: "customer (DEMO)", occurredAt: "2026-12-19T10:00:00Z" },
                    { id: "demo-ev-2", status: "confirmed", actor: "owner (DEMO)", occurredAt: "2026-12-19T10:15:00Z" },
                    { id: "demo-ev-3", status: "preparing", actor: "owner (DEMO)", occurredAt: "2026-12-19T11:00:00Z" },
                  ],
                  payments: [],
                },
              })
            }
          >
            View Demo Tracking
          </button>
        </form>

        {state.status === "missing" && (
          <div className="bf-status bf-status-warn" role="alert">
            <span>
              Tracking credential missing. Open the full private link returned at
              checkout (including the <code className="bf-code">#...</code> fragment).
            </span>
          </div>
        )}

        {state.status === "loading" && (
          <div className="bf-status" role="status" aria-live="polite">
            <span>Loading order timeline...</span>
          </div>
        )}

        {state.status === "invalid" && (
          <div className="bf-status bf-status-error" role="alert">
            <span>{state.message}</span>
          </div>
        )}

        {state.status === "ready" && (
          <div className="bf-grid">
            <div className="bf-row-between">
              <div>
                <strong>{state.data.reference}</strong>
                <div className="bf-hint">{state.data.bakeryName}</div>
              </div>
              <span className="bf-badge">{state.data.status.toUpperCase()}</span>
            </div>

            <p style={{ margin: 0 }}>
              <strong>Fulfillment:</strong> {state.data.mode.toUpperCase()}
              {state.data.areaName ? ` (${state.data.areaName})` : ""} &bull;{" "}
              {state.data.serviceDate} ({state.data.slot})
            </p>
            <p style={{ margin: 0 }}>
              <strong>Total:</strong> {formatPkr(state.data.total)} &bull;{" "}
              <strong>Verified paid:</strong> {formatPkr(state.data.verifiedPaid)} &bull;{" "}
              <strong>Amount due:</strong> {formatPkr(state.data.amountDue)}
            </p>
            <p style={{ margin: 0 }}>
              <strong>Payment status:</strong>{" "}
              <span className="bf-badge">{state.data.paymentStatus.toUpperCase()}</span>{" "}
              ({state.data.method.toUpperCase()})
            </p>

            {state.data.amountDue > 0 &&
              state.data.status !== "rejected" &&
              state.data.status !== "cancelled" && (
                <div className="bf-card" style={{ background: "var(--bf-paper)" }}>
                  <strong>Upload manual payment proof (Demo)</strong>
                  <ul className="bf-list" style={{ fontSize: "0.9rem" }}>
                    {DEMO_TRANSFER_INSTRUCTIONS.map((inst) => (
                      <li key={inst.method}>
                        <strong>{inst.label}:</strong> {inst.accountTitle} &mdash;{" "}
                        <code className="bf-code">{inst.accountNumber}</code>
                      </li>
                    ))}
                  </ul>
                  <form className="bf-form" onSubmit={(e) => void handleProofSubmit(e)}>
                    <div className="bf-grid bf-grid-2">
                      <div className="bf-field">
                        <label htmlFor="proof-method" className="bf-label">
                          Transfer channel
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
                    </div>
                    <div className="bf-field">
                      <label htmlFor="proof-file" className="bf-label">
                        Receipt image (JPEG, PNG, WebP up to 3 MiB)
                      </label>
                      <input
                        id="proof-file"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="bf-file-input"
                        disabled={uploading}
                        onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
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
                      >
                        <span>{proofFeedback.text}</span>
                      </div>
                    )}
                    <button
                      type="submit"
                      className="bf-btn bf-btn-primary"
                      disabled={uploading}
                    >
                      {uploading ? "Uploading..." : "Submit proof"}
                    </button>
                  </form>
                </div>
              )}

            {state.data.payments.length > 0 && (
              <div>
                <strong>Payment history</strong>
                <ul className="bf-list">
                  {state.data.payments.map((p) => (
                    <li key={p.id}>
                      {p.method.toUpperCase()} &mdash; {formatPkr(p.amount)} (
                      <strong>{p.status}</strong>)
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div>
              <strong>Items</strong>
              <ul className="bf-list">
                {state.data.items.map((item) => (
                  <li key={item.id}>
                    {item.qty} &times; {item.label} &mdash; {formatPkr(item.unitPrice)}
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <strong>Timeline</strong>
              <ul className="bf-list">
                {state.data.events.map((evt) => (
                  <li key={evt.id}>
                    <strong>{evt.status}</strong> ({evt.actor}) &mdash;{" "}
                    {new Date(evt.occurredAt).toLocaleString()}
                  </li>
                ))}
              </ul>
            </div>

            <div className="bf-actions">
              <button
                type="button"
                className="bf-btn bf-btn-primary"
                onClick={() => void refreshTracking()}
              >
                Refresh status
              </button>
              {buildWhatsAppUrl(state.data.bakeryPhone, state.data.bakeryName) && (
                <a
                  href={buildWhatsAppUrl(state.data.bakeryPhone, state.data.bakeryName)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bf-btn bf-btn-secondary"
                >
                  Contact {state.data.bakeryName}
                </a>
              )}
              <Link to={`/store/${state.data.bakerySlug}`} className="bf-btn bf-btn-secondary">
                Visit storefront
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
