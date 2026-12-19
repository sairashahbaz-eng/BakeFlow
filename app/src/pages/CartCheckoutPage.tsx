import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import type { PublicStorefrontDetail } from "../../shared/catalog.ts";
import {
  CheckoutRequestSchema,
  getTomorrowKarachiDateString,
  type CheckoutResponseData,
  type FulfillmentMode,
  type PaymentMethod,
  type ServiceSlot,
} from "../../shared/orders.ts";
import { formatPkr } from "../../shared/plans.ts";
import { StorefrontLayout } from "../components/StorefrontLayout.tsx";
import {
  ApiRequestError,
  fetchPublicStoreBySlug,
  submitGuestOrder,
} from "../lib/api.ts";
import {
  clearStoreCart,
  getCartSubtotal,
  readStoreCart,
  removeCartItem,
  updateCartItemQuantity,
  type CartItem,
} from "../lib/cart.ts";

type LoadState =
  | { status: "loading" }
  | { status: "not_found" }
  | { status: "error"; message: string }
  | { status: "ready"; store: PublicStorefrontDetail };

function getOrCreateRetryKey(slug: string): string {
  const storageKey = `bakeflow.retry.v1:${slug.trim().toLowerCase()}`;
  const existing = sessionStorage.getItem(storageKey);
  if (existing && existing.length >= 16) {
    return existing;
  }
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const created = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  sessionStorage.setItem(storageKey, created);
  return created;
}

function clearRetryKey(slug: string): void {
  sessionStorage.removeItem(`bakeflow.retry.v1:${slug.trim().toLowerCase()}`);
}

export function CartCheckoutPage() {
  const { slug = "" } = useParams();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [cart, setCart] = useState<CartItem[]>(() => readStoreCart(slug));

  const [guestName, setGuestName] = useState("");
  const [phone, setPhone] = useState("");
  const [mode, setMode] = useState<FulfillmentMode>("delivery");
  const [areaId, setAreaId] = useState("");
  const [address, setAddress] = useState("");
  const [serviceDate, setServiceDate] = useState(() => getTomorrowKarachiDateString());
  const [slot, setSlot] = useState<ServiceSlot>("16-19");
  const [method, setMethod] = useState<PaymentMethod>("cod");

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<CheckoutResponseData | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchPublicStoreBySlug(slug, controller.signal)
      .then((store) => {
        if (controller.signal.aborted) return;
        setCart(readStoreCart(slug));
        setState({ status: "ready", store });
        if (store.areas.length > 0) {
          setAreaId((prev) => prev || store.areas[0]!.id);
        } else {
          setMode("pickup");
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiRequestError && err.status === 404) {
          setState({ status: "not_found" });
          return;
        }
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "Could not load checkout.",
        });
      });

    return () => controller.abort();
  }, [slug]);

  if (state.status === "loading") {
    return (
      <div className="bf-status" role="status" aria-live="polite">
        <span>Loading cart &amp; checkout...</span>
      </div>
    );
  }

  if (state.status === "not_found") {
    return (
      <section className="bf-form-panel">
        <div className="bf-card">
          <p className="bf-eyebrow">Storefront unavailable</p>
          <h1 className="bf-h1" style={{ fontSize: "2rem" }}>
            This bakery is not currently published.
          </h1>
          <Link to="/demos" className="bf-btn bf-btn-primary">
            Browse published stores
          </Link>
        </div>
      </section>
    );
  }

  if (state.status === "error") {
    return (
      <div className="bf-status bf-status-error" role="alert">
        <span>{state.message}</span>
      </div>
    );
  }

  const { store } = state;
  const subtotal = getCartSubtotal(cart);
  const selectedArea = store.areas.find((a) => a.id === areaId);
  const deliveryFee = mode === "pickup" ? 0 : selectedArea?.fee ?? 0;
  const estimatedTotal = subtotal + deliveryFee;
  const minDate = getTomorrowKarachiDateString();

  async function handleCopyTracking() {
    if (!confirmation) return;
    const fullUrl = `${window.location.origin}${confirmation.trackingUrl}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setServerError(null);

    const payload = {
      guestName,
      phone,
      items: cart.map((c) => ({ variantId: c.variantId, quantity: c.quantity })),
      mode,
      ...(mode === "delivery" ? { areaId, address } : {}),
      serviceDate,
      slot,
      method,
      expectedTotal: estimatedTotal,
    };

    const parsed = CheckoutRequestSchema.safeParse(payload);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "_form");
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const retryKey = getOrCreateRetryKey(store.slug);
      const result = await submitGuestOrder(store.slug, parsed.data, retryKey);
      clearStoreCart(store.slug);
      clearRetryKey(store.slug);
      setCart([]);
      setConfirmation(result);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setFieldErrors(err.fields ?? {});
        setServerError(err.message);
      } else {
        setServerError(
          err instanceof Error ? err.message : "Could not submit order. Please retry."
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <StorefrontLayout store={store} cart={cart} onCartChange={setCart}>
      <div style={{ marginBottom: "8px" }}>
        <Link to={`/store/${store.slug}`} className="bf-btn bf-btn-secondary">
          &larr; Back to {store.name}
        </Link>
      </div>

      {confirmation ? (
        <section className="bf-card" aria-labelledby="order-confirmed-heading">
          <span className="bf-badge">Order received &bull; {confirmation.status.toUpperCase()}</span>
          <h1 id="order-confirmed-heading" className="bf-h1 bf-store-heading" style={{ margin: 0 }}>
            Order {confirmation.reference}
          </h1>
          <p style={{ margin: 0 }}>
            <strong>Total:</strong> {formatPkr(confirmation.total)} (Subtotal{" "}
            {formatPkr(confirmation.subtotal)} + Delivery{" "}
            {formatPkr(confirmation.deliveryFee)})
          </p>
          <div className="bf-status bf-status-warn" role="note">
            <span>
              Save your private tracking link. Losing this link limits access to your
              order timeline:
              <br />
              <code className="bf-code">{confirmation.trackingUrl}</code>
            </span>
          </div>
          <div className="bf-actions">
            <Link to={confirmation.trackingUrl} className="bf-btn bf-btn-primary">
              Track Your Order
            </Link>
            <button
              type="button"
              className="bf-btn bf-btn-secondary"
              onClick={() => void handleCopyTracking()}
            >
              {copied ? "Copied tracking link" : "Copy tracking link"}
            </button>
            <Link to={`/store/${store.slug}`} className="bf-btn bf-btn-secondary">
              Continue browsing {store.name}
            </Link>
          </div>
        </section>
      ) : cart.length === 0 ? (
        <section className="bf-card">
          <h1 className="bf-h1 bf-store-heading" style={{ fontSize: "2rem", margin: 0 }}>
            Your {store.name} cart is empty
          </h1>
          <p className="bf-hint">Add a cake from the menu before checking out.</p>
          <div className="bf-actions">
            <Link to={`/store/${store.slug}`} className="bf-btn bf-btn-primary">
              Browse {store.name} menu
            </Link>
          </div>
        </section>
      ) : (
        <div className="bf-grid bf-grid-2">
          <section className="bf-card" aria-labelledby="checkout-form-heading">
            <h1 id="checkout-form-heading" className="bf-h1 bf-store-heading" style={{ fontSize: "2rem", margin: 0 }}>
              Guest checkout
            </h1>

            <form className="bf-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
              <div className="bf-field">
                <label htmlFor="guest-name" className="bf-label">
                  Full name
                </label>
                <input
                  id="guest-name"
                  className="bf-input"
                  value={guestName}
                  disabled={submitting}
                  onChange={(e) => setGuestName(e.target.value)}
                />
                {fieldErrors.guestName && (
                  <p className="bf-field-error">{fieldErrors.guestName}</p>
                )}
              </div>

              <div className="bf-field">
                <label htmlFor="guest-phone" className="bf-label">
                  Pakistani mobile number
                </label>
                <input
                  id="guest-phone"
                  type="tel"
                  className="bf-input"
                  placeholder="03001234567"
                  value={phone}
                  disabled={submitting}
                  onChange={(e) => setPhone(e.target.value)}
                />
                {fieldErrors.phone && (
                  <p className="bf-field-error">{fieldErrors.phone}</p>
                )}
              </div>

              <fieldset style={{ border: "none", padding: 0, margin: 0 }}>
                <legend className="bf-label" style={{ marginBottom: "8px" }}>
                  Fulfillment
                </legend>
                <div className="bf-weight-group" role="radiogroup">
                  <label className="bf-weight-option">
                    <input
                      type="radio"
                      name="mode"
                      value="delivery"
                      checked={mode === "delivery"}
                      disabled={submitting || store.areas.length === 0}
                      onChange={() => setMode("delivery")}
                    />
                    <span>Delivery</span>
                  </label>
                  <label className="bf-weight-option">
                    <input
                      type="radio"
                      name="mode"
                      value="pickup"
                      checked={mode === "pickup"}
                      disabled={submitting}
                      onChange={() => setMode("pickup")}
                    />
                    <span>Pickup (Free)</span>
                  </label>
                </div>
              </fieldset>

              {mode === "delivery" && (
                <>
                  <div className="bf-field">
                    <label htmlFor="delivery-area" className="bf-label">
                      Delivery area
                    </label>
                    <select
                      id="delivery-area"
                      className="bf-input"
                      value={areaId}
                      disabled={submitting}
                      onChange={(e) => setAreaId(e.target.value)}
                    >
                      <option value="">Select area...</option>
                      {store.areas.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({formatPkr(a.fee)})
                        </option>
                      ))}
                    </select>
                    {fieldErrors.areaId && (
                      <p className="bf-field-error">{fieldErrors.areaId}</p>
                    )}
                  </div>

                  <div className="bf-field">
                    <label htmlFor="delivery-address" className="bf-label">
                      Street address
                    </label>
                    <input
                      id="delivery-address"
                      className="bf-input"
                      value={address}
                      disabled={submitting}
                      onChange={(e) => setAddress(e.target.value)}
                    />
                    {fieldErrors.address && (
                      <p className="bf-field-error">{fieldErrors.address}</p>
                    )}
                  </div>
                </>
              )}

              <div className="bf-grid bf-grid-2">
                <div className="bf-field">
                  <label htmlFor="service-date" className="bf-label">
                    Service date (Karachi)
                  </label>
                  <input
                    id="service-date"
                    type="date"
                    min={minDate}
                    className="bf-input"
                    value={serviceDate}
                    disabled={submitting}
                    onChange={(e) => setServiceDate(e.target.value)}
                  />
                  {fieldErrors.serviceDate && (
                    <p className="bf-field-error">{fieldErrors.serviceDate}</p>
                  )}
                </div>

                <div className="bf-field">
                  <label htmlFor="service-slot" className="bf-label">
                    Time slot
                  </label>
                  <select
                    id="service-slot"
                    className="bf-input"
                    value={slot}
                    disabled={submitting}
                    onChange={(e) => setSlot(e.target.value as ServiceSlot)}
                  >
                    <option value="12-15">12–3 pm</option>
                    <option value="16-19">4–7 pm</option>
                  </select>
                </div>
              </div>

              <fieldset style={{ border: "none", padding: 0, margin: 0 }}>
                <legend className="bf-label" style={{ marginBottom: "8px" }}>
                  Payment method
                </legend>
                <div className="bf-weight-group" role="radiogroup">
                  <label className="bf-weight-option">
                    <input
                      type="radio"
                      name="method"
                      value="cod"
                      checked={method === "cod"}
                      disabled={submitting}
                      onChange={() => setMethod("cod")}
                    />
                    <span>Cash on Delivery (COD)</span>
                  </label>
                  <label className="bf-weight-option">
                    <input
                      type="radio"
                      name="method"
                      value="transfer"
                      checked={method === "transfer"}
                      disabled={submitting}
                      onChange={() => setMethod("transfer")}
                    />
                    <span>Manual Bank / Wallet Transfer</span>
                  </label>
                </div>
              </fieldset>

              {serverError && (
                <div className="bf-status bf-status-error" role="alert">
                  <span>{serverError}</span>
                </div>
              )}

              <button
                type="submit"
                className="bf-btn bf-btn-primary"
                style={{ backgroundColor: "var(--bf-ink)", borderColor: "var(--bf-ink)" }}
                disabled={submitting}
              >
                {submitting
                  ? "Placing order..."
                  : `Place order — ${formatPkr(estimatedTotal)}`}
              </button>
            </form>
          </section>

          <aside className="bf-card" aria-labelledby="order-summary-heading">
            <h2 id="order-summary-heading" className="bf-store-heading" style={{ margin: 0 }}>
              Order summary
            </h2>
            <ul className="bf-list" style={{ listStyle: "none", paddingLeft: 0 }}>
              {cart.map((item) => (
                <li
                  key={item.variantId}
                  className="bf-row-between"
                  style={{ padding: "8px 0", borderBottom: "1px solid var(--bf-border)" }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <img
                      src={item.imageUrl || "/images/slide-cake.jpg"}
                      alt={item.productName}
                      style={{
                        width: "48px",
                        height: "48px",
                        objectFit: "contain",
                        borderRadius: "8px",
                        background: "var(--bf-surface-warm)",
                        border: "1px solid var(--bf-border)",
                        flexShrink: 0,
                      }}
                    />
                    <div>
                      <strong>{item.productName}</strong> ({item.label})
                      <div className="bf-hint">{formatPkr(item.unitPrice)} each</div>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <button
                      type="button"
                      className="bf-btn bf-btn-secondary"
                      onClick={() =>
                        setCart(
                          updateCartItemQuantity(
                            store.slug,
                            item.variantId,
                            item.quantity - 1
                          )
                        )
                      }
                    >
                      -
                    </button>
                    <span>{item.quantity}</span>
                    <button
                      type="button"
                      className="bf-btn bf-btn-secondary"
                      disabled={item.quantity >= 10}
                      onClick={() =>
                        setCart(
                          updateCartItemQuantity(
                            store.slug,
                            item.variantId,
                            item.quantity + 1
                          )
                        )
                      }
                    >
                      +
                    </button>
                    <button
                      type="button"
                      className="bf-btn bf-btn-secondary"
                      onClick={() => setCart(removeCartItem(store.slug, item.variantId))}
                    >
                      Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <p style={{ margin: 0 }}>
              Subtotal: <strong>{formatPkr(subtotal)}</strong>
            </p>
            <p style={{ margin: 0 }}>
              Delivery fee: <strong>{formatPkr(deliveryFee)}</strong>
            </p>
            <p className="bf-price" style={{ margin: 0 }}>
              Total: {formatPkr(estimatedTotal)}
            </p>
          </aside>
        </div>
      )}
    </StorefrontLayout>
  );
}
