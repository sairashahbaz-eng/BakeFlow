import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import type { PublicStorefrontDetail } from "../../shared/catalog.ts";
import {
  getTomorrowKarachiDateString,
  type FulfillmentMode,
  type ServiceSlot,
} from "../../shared/orders.ts";
import { getPlanLimits } from "../../shared/plans.ts";
import { useAuth } from "../lib/auth-hook.ts";
import { StorefrontLayout } from "../components/StorefrontLayout.tsx";
import {
  ApiRequestError,
  fetchPublicStoreBySlug,
  submitCustomRequest,
} from "../lib/api.ts";
import { readStoreCart, type CartItem } from "../lib/cart.ts";

type PageState =
  | { status: "loading" }
  | { status: "not_found" }
  | { status: "error"; message: string }
  | { status: "ready"; store: PublicStorefrontDetail };

export function CustomRequestPage() {
  const { slug = "" } = useParams();
  const [state, setState] = useState<PageState>({ status: "loading" });
  const [cart, setCart] = useState<CartItem[]>(() => readStoreCart(slug));

  const { me } = useAuth();
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState(() => me?.user.email ?? "");
  const [phone, setPhone] = useState("");
  const [occasion, setOccasion] = useState("");
  const [weight, setWeight] = useState("3 lb");
  const [flavor, setFlavor] = useState("");
  const [shape, setShape] = useState("Round");
  const [frosting, setFrosting] = useState("Buttercream");
  const [message, setMessage] = useState("");
  const [budget, setBudget] = useState("5000");
  const [notes, setNotes] = useState("");
  const [serviceDate, setServiceDate] = useState(() => getTomorrowKarachiDateString());
  const [slot, setSlot] = useState<ServiceSlot>("16-19");
  const [mode, setMode] = useState<FulfillmentMode>("pickup");
  const [areaId, setAreaId] = useState("");
  const [address, setAddress] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedUrl, setSubmittedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchPublicStoreBySlug(slug, controller.signal)
      .then((store) => {
        if (controller.signal.aborted) return;
        setCart(readStoreCart(slug));
        setState({ status: "ready", store });
        if (store.areas.length > 0) {
          setAreaId(store.areas[0]!.id);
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
          message: err instanceof Error ? err.message : "Could not load store.",
        });
      });
    return () => controller.abort();
  }, [slug]);

  if (state.status === "loading") {
    return (
      <div className="bf-status" role="status">
        <span>Loading custom cake form...</span>
      </div>
    );
  }
  if (state.status === "not_found") {
    return (
      <div className="bf-card">
        <p>Storefront unavailable.</p>
        <Link to="/demos" className="bf-btn bf-btn-primary">
          Browse stores
        </Link>
      </div>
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
  const customEnabled = getPlanLimits(store.plan).customRequestsEnabled;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const form = new FormData();
      form.append("guestName", guestName);
      form.append("guestEmail", guestEmail);
      form.append("phone", phone);
      form.append("occasion", occasion);
      form.append("weight", weight);
      form.append("flavor", flavor);
      form.append("shape", shape);
      form.append("frosting", frosting);
      form.append("message", message);
      form.append("budget", budget);
      form.append("notes", notes);
      form.append("serviceDate", serviceDate);
      form.append("slot", slot);
      form.append("mode", mode);
      if (mode === "delivery") {
        form.append("areaId", areaId);
        form.append("address", address);
      }
      if (photo) {
        form.append("photo", photo);
      }

      const res = await submitCustomRequest(store.slug, form);
      setSubmittedUrl(res.requestUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not submit request.");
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

      {!customEnabled ? (
        <div className="bf-card">
          <h1 className="bf-h1 bf-store-heading" style={{ fontSize: "2rem", margin: 0 }}>
            Custom cake requests unavailable
          </h1>
          <p className="bf-hint">
            {store.name} is on the Free plan. Custom design briefs are available on Pro and
            Premium bakeries.
          </p>
        </div>
      ) : submittedUrl ? (
        <div className="bf-card">
          <span className="bf-badge">Request submitted</span>
          <h1 className="bf-h1 bf-store-heading" style={{ fontSize: "2rem", margin: 0 }}>
            Save your private request link
          </h1>
          <p>
            The bakery owner will review your brief and send an inclusive quote here:
            <br />
            <code className="bf-code">{submittedUrl}</code>
          </p>
          <div className="bf-actions">
            <button
              type="button"
              className="bf-btn bf-btn-primary"
              onClick={() => {
                void navigator.clipboard
                  .writeText(`${window.location.origin}${submittedUrl}`)
                  .then(() => setCopied(true));
              }}
            >
              {copied ? "Copied link" : "Copy request link"}
            </button>
            <Link to={submittedUrl} className="bf-btn bf-btn-secondary">
              Open request status
            </Link>
          </div>
        </div>
      ) : (
        <section className="bf-card">
          <h1 className="bf-h1 bf-store-heading" style={{ fontSize: "2rem", margin: 0 }}>
            Request a custom cake
          </h1>
          <form className="bf-form" onSubmit={(e) => void handleSubmit(e)}>
            <div className="bf-grid bf-grid-2">
              <div className="bf-field">
                <label htmlFor="req-name" className="bf-label">
                  Your name
                </label>
                <input
                  id="req-name"
                  className="bf-input"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  required
                />
              </div>
              <div className="bf-field">
                <label htmlFor="req-phone" className="bf-label">
                  Pakistani phone
                </label>
                <input
                  id="req-phone"
                  className="bf-input"
                  placeholder="03001234567"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                />
              </div>
              <div className="bf-field">
                <label htmlFor="req-email" className="bf-label">
                  Customer email
                </label>
                <input
                  id="req-email"
                  type="email"
                  className="bf-input"
                  placeholder="you@example.com"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  disabled={submitting}
                  required
                />
              </div>
              <div className="bf-field">
                <label htmlFor="req-occasion" className="bf-label">
                  Occasion
                </label>
                <input
                  id="req-occasion"
                  className="bf-input"
                  value={occasion}
                  onChange={(e) => setOccasion(e.target.value)}
                  required
                />
              </div>
              <div className="bf-field">
                <label htmlFor="req-weight" className="bf-label">
                  Weight
                </label>
                <input
                  id="req-weight"
                  className="bf-input"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  required
                />
              </div>
              <div className="bf-field">
                <label htmlFor="req-flavor" className="bf-label">
                  Flavor
                </label>
                <input
                  id="req-flavor"
                  className="bf-input"
                  value={flavor}
                  onChange={(e) => setFlavor(e.target.value)}
                  required
                />
              </div>
              <div className="bf-field">
                <label htmlFor="req-shape" className="bf-label">
                  Shape
                </label>
                <input
                  id="req-shape"
                  className="bf-input"
                  value={shape}
                  onChange={(e) => setShape(e.target.value)}
                  required
                />
              </div>
              <div className="bf-field">
                <label htmlFor="req-frosting" className="bf-label">
                  Frosting
                </label>
                <input
                  id="req-frosting"
                  className="bf-input"
                  value={frosting}
                  onChange={(e) => setFrosting(e.target.value)}
                  required
                />
              </div>
              <div className="bf-field">
                <label htmlFor="req-budget" className="bf-label">
                  Target budget (PKR)
                </label>
                <input
                  id="req-budget"
                  type="number"
                  min="0"
                  className="bf-input"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                />
              </div>
              <div className="bf-field">
                <label htmlFor="req-date" className="bf-label">
                  Service date
                </label>
                <input
                  id="req-date"
                  type="date"
                  min={getTomorrowKarachiDateString()}
                  className="bf-input"
                  value={serviceDate}
                  onChange={(e) => setServiceDate(e.target.value)}
                />
              </div>
              <div className="bf-field">
                <label htmlFor="req-slot" className="bf-label">
                  Time slot
                </label>
                <select
                  id="req-slot"
                  className="bf-input"
                  value={slot}
                  onChange={(e) => setSlot(e.target.value as ServiceSlot)}
                >
                  <option value="12-15">12–3 pm</option>
                  <option value="16-19">4–7 pm</option>
                </select>
              </div>
              <div className="bf-field">
                <label htmlFor="req-mode" className="bf-label">
                  Fulfillment
                </label>
                <select
                  id="req-mode"
                  className="bf-input"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as FulfillmentMode)}
                >
                  <option value="pickup">Pickup</option>
                  <option value="delivery" disabled={store.areas.length === 0}>
                    Delivery
                  </option>
                </select>
              </div>
              <div className="bf-field">
                <label htmlFor="req-photo" className="bf-label">
                  Inspiration photo (optional)
                </label>
                <input
                  id="req-photo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="bf-file-input"
                  onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
                />
              </div>
            </div>

            {mode === "delivery" && (
              <div className="bf-grid bf-grid-2">
                <div className="bf-field">
                  <label htmlFor="req-area" className="bf-label">
                    Delivery area
                  </label>
                  <select
                    id="req-area"
                    className="bf-input"
                    value={areaId}
                    onChange={(e) => setAreaId(e.target.value)}
                  >
                    {store.areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="bf-field">
                  <label htmlFor="req-address" className="bf-label">
                    Delivery address
                  </label>
                  <input
                    id="req-address"
                    className="bf-input"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="bf-field">
              <label htmlFor="req-message" className="bf-label">
                Cake message (optional)
              </label>
              <input
                id="req-message"
                className="bf-input"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </div>

            <div className="bf-field">
              <label htmlFor="req-notes" className="bf-label">
                Design notes (optional)
              </label>
              <textarea
                id="req-notes"
                className="bf-input bf-textarea"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            {errorMsg && (
              <div className="bf-status bf-status-error" role="alert">
                <span>{errorMsg}</span>
              </div>
            )}

            <button type="submit" className="bf-btn bf-btn-primary" disabled={submitting}>
              {submitting ? "Submitting..." : "Submit custom request"}
            </button>
          </form>
        </section>
      )}
    </StorefrontLayout>
  );
}
