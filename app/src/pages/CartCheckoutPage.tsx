
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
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
import { useAuth } from "../lib/auth-hook.ts";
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

const checkoutColors = {
  page: "#F9EDE9",
  shell: "#FFF9F5",
  border: "#D9A6AF",
  inputBorder: "#E6C3C8",
  inputBg: "#FFFCF9",
  rose: "#F5E3E2",
  plum: "#70464C",
  muted: "#A47778",
};

const panelStyle: React.CSSProperties = {
  background: "#FFFCF9",
  border: `1px solid ${checkoutColors.border}`,
  borderRadius: "20px",
  padding: "22px",
  minWidth: 0,
  boxShadow: "0 4px 16px rgba(112, 70, 76, 0.04)",
};

const sectionHeadingStyle: React.CSSProperties = {
  color: checkoutColors.plum,
  fontSize: "0.76rem",
  fontWeight: 800,
  letterSpacing: "0.13em",
  margin: "8px 0 14px",
  paddingBottom: "10px",
  borderBottom: `1px solid ${checkoutColors.inputBorder}`,
};

const inputStyle: React.CSSProperties = {
  border: `1px solid ${checkoutColors.inputBorder}`,
  borderRadius: "10px",
  background: checkoutColors.inputBg,
};

function getOrCreateRetryKey(slug: string): string {
  const storageKey = `bakeflow.retry.v1:${slug.trim().toLowerCase()}`;
  const existing = sessionStorage.getItem(storageKey);

  if (existing && existing.length >= 16) {
    return existing;
  }

  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const created = Array.from(bytes, (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");

  sessionStorage.setItem(storageKey, created);
  return created;
}

function clearRetryKey(slug: string): void {
  sessionStorage.removeItem(`bakeflow.retry.v1:${slug.trim().toLowerCase()}`);
}

export function CartCheckoutPage() {
  const navigate = useNavigate();
  const { slug = "" } = useParams();

  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [cart, setCart] = useState<CartItem[]>(() => readStoreCart(slug));

  const { me } = useAuth();
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState(() => me?.user.email ?? "");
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
      guestEmail,
      phone,
      items: cart.map((c) => ({
        variantId: c.variantId,
        quantity: c.quantity,
      })),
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

      if (parsed.data.method === "transfer") {
        navigate(result.trackingUrl);
        return;
      }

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
      <div style={{ marginBottom: "12px" }}>
        <Link to={`/store/${store.slug}`} className="bf-btn bf-btn-secondary">
          &larr; Back to {store.name}
        </Link>
      </div>

      {confirmation ? (
        <section className="bf-card" aria-labelledby="order-confirmed-heading">
          <span className="bf-badge">
            Order received &bull; {confirmation.status.toUpperCase()}
          </span>

          <h1
            id="order-confirmed-heading"
            className="bf-h1 bf-store-heading"
            style={{ margin: 0 }}
          >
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
          <h1
            className="bf-h1 bf-store-heading"
            style={{ fontSize: "2rem", margin: 0 }}
          >
            Your {store.name} cart is empty
          </h1>

          <p className="bf-hint">
            Add a cake from the menu before checking out.
          </p>

          <div className="bf-actions">
            <Link to={`/store/${store.slug}`} className="bf-btn bf-btn-primary">
              Browse {store.name} menu
            </Link>
          </div>
        </section>
      ) : (
        <div
          style={{
            background: checkoutColors.shell,
            border: `1px solid ${checkoutColors.border}`,
            borderRadius: "26px",
            padding: "clamp(16px, 3vw, 28px)",
            boxShadow: "0 8px 28px rgba(112, 70, 76, 0.07)",
          }}
        >
          <header style={{ marginBottom: "24px", padding: "4px 4px 10px" }}>
            <p
              style={{
                color: checkoutColors.muted,
                fontSize: "0.76rem",
                fontWeight: 700,
                letterSpacing: "0.16em",
                margin: "0 0 8px",
                textTransform: "uppercase",
              }}
            >
              A little sweetness, made with love.
            </p>

            <h1
              className="bf-store-heading"
              style={{
                color: checkoutColors.plum,
                fontSize: "clamp(2rem, 4vw, 2.8rem)",
                fontStyle: "italic",
                margin: 0,
                lineHeight: 1.15,
              }}
            >
              Almost yours...
            </h1>

            <p style={{ color: checkoutColors.muted, margin: "8px 0 0" }}>
              Complete your details and get your favourite treats.
            </p>
          </header>

          <div
            className="bf-grid bf-grid-2"
            style={{ gap: "20px", alignItems: "stretch" }}
          >
            <section
              className="bf-card"
              aria-labelledby="checkout-form-heading"
              style={{
                ...panelStyle,
                display: "flex",
                flexDirection: "column",
              }}
            >
              <h2
                id="checkout-form-heading"
                className="bf-store-heading"
                style={{
                  color: checkoutColors.plum,
                  fontSize: "1.65rem",
                  margin: "0 0 18px",
                }}
              >
                Your details
              </h2>

              <form
                className="bf-form"
                onSubmit={(e) => void handleSubmit(e)}
                noValidate
              >
                <p style={sectionHeadingStyle}>01 — YOUR DETAILS</p>

                <div className="bf-field">
                  <label htmlFor="guest-name" className="bf-label">
                    Full name
                  </label>

                  <input
                    id="guest-name"
                    className="bf-input"
                    style={inputStyle}
                    value={guestName}
                    disabled={submitting}
                    onChange={(e) => setGuestName(e.target.value)}
                  />

                  {fieldErrors.guestName && (
                    <p className="bf-field-error">{fieldErrors.guestName}</p>
                  )}
                </div>

                <div className="bf-field">
                  <label htmlFor="guest-email" className="bf-label">
                    Customer email
                  </label>

                  <input
                    id="guest-email"
                    type="email"
                    required
                    className="bf-input"
                    style={inputStyle}
                    placeholder="you@example.com"
                    value={guestEmail}
                    disabled={submitting}
                    onChange={(e) => setGuestEmail(e.target.value)}
                  />

                  {fieldErrors.guestEmail && (
                    <p className="bf-field-error">{fieldErrors.guestEmail}</p>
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
                    style={inputStyle}
                    placeholder="03001234567"
                    value={phone}
                    disabled={submitting}
                    onChange={(e) => setPhone(e.target.value)}
                  />

                  {fieldErrors.phone && (
                    <p className="bf-field-error">{fieldErrors.phone}</p>
                  )}
                </div>

                <p style={sectionHeadingStyle}>02 — DELIVERY</p>

                <fieldset
                  style={{
                    border: `1px solid ${checkoutColors.inputBorder}`,
                    borderRadius: "13px",
                    padding: "12px",
                    margin: 0,
                    background: "#FFFCF9",
                  }}
                >
                  <legend
                    className="bf-label"
                    style={{ padding: "0 7px", marginBottom: "4px" }}
                  >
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
                        style={inputStyle}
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
                        style={inputStyle}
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
                      style={inputStyle}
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
                      style={inputStyle}
                      value={slot}
                      disabled={submitting}
                      onChange={(e) => setSlot(e.target.value as ServiceSlot)}
                    >
                      <option value="12-15">12–3 pm</option>
                      <option value="16-19">4–7 pm</option>
                    </select>
                  </div>
                </div>

                <p style={sectionHeadingStyle}>03 — PAYMENT</p>

                <fieldset
                  style={{
                    border: `1px solid ${checkoutColors.inputBorder}`,
                    borderRadius: "13px",
                    padding: "12px",
                    margin: 0,
                    background: "#FFFCF9",
                  }}
                >
                  <legend
                    className="bf-label"
                    style={{ padding: "0 7px", marginBottom: "4px" }}
                  >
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
                  style={{
                    backgroundColor: checkoutColors.plum,
                    borderColor: checkoutColors.plum,
                    borderRadius: "12px",
                    padding: "14px 18px",
                    width: "100%",
                    marginTop: "8px",
                  }}
                  disabled={submitting}
                >
                  {submitting
                    ? "Placing order..."
                    : `Place order — ${formatPkr(estimatedTotal)}`}
                </button>
              </form>
            </section>

            <aside
              className="bf-card bf-checkout-summary"
              aria-labelledby="order-summary-heading"
              style={{
                ...panelStyle,
                display: "flex",
                flexDirection: "column",
                gap: "18px",
              }}
            >
              <div>
                <p
                  className="bf-eyebrow"
                  style={{
                    margin: "0 0 7px",
                    color: checkoutColors.muted,
                    letterSpacing: "0.14em",
                  }}
                >
                  A SWEET LITTLE TREAT
                </p>

                <h2
                  id="order-summary-heading"
                  className="bf-store-heading"
                  style={{
                    color: checkoutColors.plum,
                    margin: 0,
                    fontSize: "1.9rem",
                    fontStyle: "italic",
                  }}
                >
                  Your order
                </h2>

                <p className="bf-hint" style={{ margin: "7px 0 0" }}>
                  A little sweetness is on its way!
                </p>
              </div>

              {cart.map((item) => (
                <div
                  key={item.variantId}
                  style={{
                    background: checkoutColors.inputBg,
                    border: `1px solid ${checkoutColors.inputBorder}`,
                    borderRadius: "18px",
                    padding: "14px",
                  }}
                >
                  <div
                    style={{
                      background: checkoutColors.rose,
                      borderRadius: "13px",
                      overflow: "hidden",
                      marginBottom: "14px",
                    }}
                  >
                    <img
                      src={item.imageUrl || "/images/slide-cake.jpg"}
                      alt={item.productName}
                      style={{
                        width: "100%",
                        height: "270px",
                        objectFit: "contain",
                        display: "block",
                      }}
                    />
                  </div>

                  <h3
                    style={{
                      color: checkoutColors.plum,
                      fontSize: "1.4rem",
                      margin: "0 0 6px",
                      lineHeight: 1.3,
                    }}
                  >
                    {item.productName}
                  </h3>

                  <p
                    className="bf-hint"
                    style={{ margin: "0 0 14px", fontSize: "0.95rem" }}
                  >
                    {item.label} · Freshly prepared by {store.name}
                  </p>

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "10px",
                      flexWrap: "wrap",
                    }}
                  >
                    <strong
                      style={{
                        color: checkoutColors.plum,
                        fontSize: "1.15rem",
                      }}
                    >
                      {formatPkr(item.unitPrice)}
                    </strong>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                      }}
                    >
                      <button
                        type="button"
                        className="bf-btn bf-btn-secondary"
                        aria-label={`Decrease ${item.productName} quantity`}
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
                        −
                      </button>

                      <strong style={{ minWidth: "20px", textAlign: "center" }}>
                        {item.quantity}
                      </strong>

                      <button
                        type="button"
                        className="bf-btn bf-btn-secondary"
                        aria-label={`Increase ${item.productName} quantity`}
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
                    </div>
                  </div>

                  <button
                    type="button"
                    className="bf-btn bf-btn-secondary"
                    style={{
                      marginTop: "14px",
                      width: "100%",
                      borderRadius: "10px",
                    }}
                    onClick={() =>
                      setCart(removeCartItem(store.slug, item.variantId))
                    }
                  >
                    Remove item
                  </button>
                </div>
              ))}

              <div
                style={{
                  borderTop: `1px dashed ${checkoutColors.border}`,
                  paddingTop: "17px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "13px",
                }}
              >
                <div className="bf-row-between">
                  <span>Subtotal</span>
                  <strong>{formatPkr(subtotal)}</strong>
                </div>

                <div className="bf-row-between">
                  <span>Delivery fee</span>
                  <strong>{formatPkr(deliveryFee)}</strong>
                </div>

                <div
                  style={{
                    background: checkoutColors.rose,
                    border: `1px solid ${checkoutColors.border}`,
                    borderRadius: "15px",
                    padding: "17px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "10px",
                    flexWrap: "wrap",
                  }}
                >
                  <strong
                    style={{
                      color: checkoutColors.plum,
                      fontSize: "1.05rem",
                    }}
                  >
                    Total amount
                  </strong>

                  <strong
                    style={{
                      color: checkoutColors.plum,
                      fontSize: "1.45rem",
                    }}
                  >
                    {formatPkr(estimatedTotal)}
                  </strong>
                </div>
              </div>

              <p
                style={{
                  margin: "auto 0 0",
                  paddingTop: "8px",
                  textAlign: "center",
                  color: checkoutColors.muted,
                  fontSize: "0.9rem",
                  fontStyle: "italic",
                }}
              >
                ♡ Baked with love, delivered with care ♡
              </p>
            </aside>
          </div>

          <p
            style={{
              margin: "22px 0 2px",
              textAlign: "center",
              color: checkoutColors.muted,
              fontSize: "0.9rem",
              fontStyle: "italic",
            }}
          >
            Baked with love, delivered with care ♡
          </p>
        </div>
      )}
    </StorefrontLayout>
  );
}
