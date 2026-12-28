import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  CreateBakerySchema,
  UpdateOwnerStoreSchema,
  normalizeSlug,
  type OwnerBakeryRecord,
} from "../../shared/bakery.ts";
import {
  ApiRequestError,
  createBakery,
  fetchOwnerStore,
  fetchSubscriptionPayments,
  updateOwnerStore,
  uploadSubscriptionProof,
  type SubscriptionPaymentItem,
} from "../lib/api.ts";
import { formatPkr } from "../../shared/plans.ts";
import { useAuth } from "../lib/auth-hook.ts";

type LoadState =
  | { status: "loading" }
  | { status: "unauthenticated" }
  | { status: "error"; message: string }
  | { status: "ready"; bakery: OwnerBakeryRecord | null };

function statusBannerClass(status: OwnerBakeryRecord["status"]): string {
  switch (status) {
    case "approved":
      return "bf-status bf-status-success";
    case "rejected":
    case "suspended":
      return "bf-status bf-status-error";
    case "pending":
      return "bf-status bf-status-warn";
  }
}

export function SetupPage() {
  const { refreshMe } = useAuth();
  const [loadState, setLoadState] = useState<LoadState>({ status: "loading" });

  const [name, setName] = useState("");
  const [slugInput, setSlugInput] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [city, setCity] = useState("");
  const [phone, setPhone] = useState("");
  const [accent, setAccent] = useState("#633054");
  const [about, setAbout] = useState("");
  const [faq, setFaq] = useState("");

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverMessage, setServerMessage] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [searchParams] = useSearchParams();
  const initialPlanParam = searchParams.get("plan")?.toLowerCase();
  const [selectedPlan, setSelectedPlan] = useState<"pro" | "premium">(
    initialPlanParam === "premium" ? "premium" : "pro"
  );
  const [subPayments, setSubPayments] = useState<SubscriptionPaymentItem[]>([]);
  const navigate = useNavigate();

  useEffect(() => {
    void fetchSubscriptionPayments().then(setSubPayments).catch(() => {});
  }, []);

  function hydrateForm(bakery: OwnerBakeryRecord | null) {
    if (!bakery) return;
    setName(bakery.name);
    setSlugInput(bakery.slug);
    setSlugEdited(true);
    setCity(bakery.city);
    setPhone(bakery.phone);
    setAccent(bakery.accent);
    setAbout(bakery.about);
    setFaq(bakery.faq);
  }

  useEffect(() => {
    const controller = new AbortController();
    fetchOwnerStore(controller.signal)
      .then((bakery) => {
        if (controller.signal.aborted) return;
        hydrateForm(bakery);
        setLoadState({ status: "ready", bakery });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiRequestError && err.status === 401) {
          setLoadState({ status: "unauthenticated" });
          return;
        }
        setLoadState({
          status: "error",
          message: err instanceof Error ? err.message : "Could not load store setup.",
        });
      });

    return () => controller.abort();
  }, []);

  const effectiveSlug = normalizeSlug(slugEdited ? slugInput : name);
  const bakery = loadState.status === "ready" ? loadState.bakery : null;
  const isSuspended = bakery?.status === "suspended";

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setServerMessage(null);

    const parsed = CreateBakerySchema.safeParse({
      name,
      slug: effectiveSlug,
      city,
      phone,
      accent,
      about,
      faq,
    });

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
      const created = await createBakery(parsed.data);
      hydrateForm(created);
      setLoadState({ status: "ready", bakery: created });
      await refreshMe();
      setServerMessage({
        kind: "success",
        text: "Bakery application submitted! It is pending administrator approval and remains hidden from public browsing until approved and published.",
      });
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setFieldErrors(err.fields ?? {});
        setServerMessage({ kind: "error", text: err.message });
      } else {
        setServerMessage({
          kind: "error",
          text: err instanceof Error ? err.message : "Could not create bakery.",
        });
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveProfile(
    event: FormEvent<HTMLFormElement>,
    options: { resubmit?: boolean } = {}
  ) {
    event.preventDefault();
    if (!bakery) return;
    setFieldErrors({});
    setServerMessage(null);

    const parsed = UpdateOwnerStoreSchema.safeParse({
      name,
      city,
      phone,
      accent,
      about,
      faq,
      ...(options.resubmit ? { resubmit: true } : {}),
    });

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
      const updated = await updateOwnerStore(parsed.data);
      hydrateForm(updated);
      setLoadState({ status: "ready", bakery: updated });
      await refreshMe();
      setServerMessage({
        kind: "success",
        text: options.resubmit
          ? "Application revised and resubmitted for administrator approval."
          : "Store details saved.",
      });
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setFieldErrors(err.fields ?? {});
        setServerMessage({ kind: "error", text: err.message });
      } else {
        setServerMessage({
          kind: "error",
          text: err instanceof Error ? err.message : "Could not save store changes.",
        });
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTogglePublish() {
    if (!bakery) return;
    setFieldErrors({});
    setServerMessage(null);
    setSubmitting(true);

    try {
      const updated = await updateOwnerStore({ published: !bakery.published });
      hydrateForm(updated);
      setLoadState({ status: "ready", bakery: updated });
      await refreshMe();
      setServerMessage({
        kind: "success",
        text: updated.published
          ? `Storefront is now published at /store/${updated.slug}.`
          : "Storefront unpublished and hidden from public browsing.",
      });
    } catch (err) {
      setServerMessage({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not change publication status.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section aria-labelledby="setup-heading">
      <p className="bf-eyebrow">Store onboarding &amp; settings</p>
      <h1 id="setup-heading" className="bf-h1">
        {bakery ? bakery.name : "Set up your bakery"}
      </h1>

      {loadState.status === "loading" && (
        <div className="bf-status" role="status" aria-live="polite">
          <span>Loading your store configuration...</span>
        </div>
      )}

      {loadState.status === "unauthenticated" && (
        <div className="bf-card">
          <div className="bf-status bf-status-warn" role="alert">
            <span>Sign in as a bakery owner to create or edit your store.</span>
          </div>
          <div className="bf-actions">
            <Link to="/login" className="bf-btn bf-btn-primary">
              Sign in
            </Link>
            <Link to="/register" className="bf-btn bf-btn-secondary">
              Create owner account
            </Link>
          </div>
        </div>
      )}

      {loadState.status === "error" && (
        <div className="bf-status bf-status-error" role="alert">
          <span>{loadState.message}</span>
        </div>
      )}

      {loadState.status === "ready" && (
        <div className="bf-grid" style={{ gap: "24px" }}>
          {bakery && (
            <article className="bf-card" aria-labelledby="store-status-heading">
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                }}
              >
                <div>
                  <h2 id="store-status-heading" style={{ margin: 0, fontSize: "1.25rem" }}>
                    Approval &amp; publication
                  </h2>
                  <p className="bf-hint">
                    Frozen slug: <code className="bf-code">/store/{bakery.slug}</code> &bull;
                    Plan: <strong>{bakery.plan.toUpperCase()}</strong>
                  </p>
                </div>
                <span className="bf-badge">
                  {bakery.status.toUpperCase()} &bull;{" "}
                  {bakery.published ? "PUBLISHED" : "UNPUBLISHED"}
                </span>
              </div>

              <div className={statusBannerClass(bakery.status)} role="status">
                {bakery.status === "pending" && (
                  <span>
                    Pending administrator review. Your store stays hidden from public
                    browsing until approved and explicitly published.
                  </span>
                )}
              </div>
              {bakery.status === "pending" && (
                <div style={{ marginTop: "14px", paddingTop: "14px", borderTop: "1px solid var(--bf-border)" }}>
                  {subPayments.some((p) => p.status === "successful") ? (
                    <>
                    <div className="bf-status bf-status-ok" role="status">
                      <span>
                        <strong>Payment Received &ndash; Awaiting Admin Approval.</strong> Your subscription payment is verified and under admin review.
                      </span>
                    </div>
                    <div style={{ marginTop: "10px" }}>
                      <label htmlFor="sub-proof-file" className="bf-label">
                        Upload Payment Receipt (JPEG, PNG, WebP, or PDF)
                      </label>
                      <input
                        id="sub-proof-file"
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            await uploadSubscriptionProof(file);
                            const next = await fetchSubscriptionPayments();
                            setSubPayments(next);
                            setServerMessage({ kind: "success", text: "Payment receipt uploaded for admin review." });
                          } catch (err) {
                            setServerMessage({
                              kind: "error",
                              text: err instanceof Error ? err.message : "Could not upload receipt.",
                            });
                          }
                        }}
                      />
                    </div>
                    </>
                  ) : (
                    <>
                      <h3 style={{ margin: "0 0 8px", fontSize: "1.1rem" }}>
                        Step 2: Select Subscription Plan &amp; Pay with PayFast
                      </h3>
                      <div className="bf-grid bf-grid-2" style={{ marginBottom: "12px" }}>
                        <button
                          type="button"
                          className={`bf-card ${selectedPlan === "pro" ? "bf-status-ok" : ""}`}
                          style={{ textAlign: "left", cursor: "pointer", border: selectedPlan === "pro" ? "2px solid var(--bf-primary)" : undefined }}
                          onClick={() => setSelectedPlan("pro")}
                        >
                          <strong>Pro Plan</strong>
                          <div>PKR 1,500 / month</div>
                          <div className="bf-hint">Custom cake quotes &amp; expanded catalog</div>
                        </button>
                        <button
                          type="button"
                          className={`bf-card ${selectedPlan === "premium" ? "bf-status-ok" : ""}`}
                          style={{ textAlign: "left", cursor: "pointer", border: selectedPlan === "premium" ? "2px solid var(--bf-primary)" : undefined }}
                          onClick={() => setSelectedPlan("premium")}
                        >
                          <strong>Premium Plan</strong>
                          <div>PKR 3,500 / month</div>
                          <div className="bf-hint">Full analytics, gallery &amp; custom quotes</div>
                        </button>
                      </div>
                      <p className="bf-hint" style={{ margin: "0 0 10px" }}>
                        <strong>Payment Summary:</strong> {bakery.name} &bull; {selectedPlan.toUpperCase()} &bull;{" "}
                        {formatPkr(selectedPlan === "pro" ? 1500 : 3500)} / month
                      </p>
                      <button
                        type="button"
                        className="bf-btn bf-btn-primary"
                        onClick={() =>
                          navigate(
                            `/checkout/demo?plan=${encodeURIComponent(selectedPlan)}&bakery=${encodeURIComponent(bakery.name)}`
                          )
                        }
                      >
                        Proceed to Secure Checkout ({selectedPlan === "pro" ? "PKR 1,500" : "PKR 3,500"})
                      </button>
                    </>
                  )}
                </div>
              )}
                {bakery.status === "approved" && (
                  <span>
                    Approved! Publication is independent: use the button below to make{" "}
                    <code className="bf-code">/store/{bakery.slug}</code> public or keep it
                    hidden as a draft.
                  </span>
                )}
                {bakery.status === "rejected" && (
                  <span>
                    Application rejected:{" "}
                    <strong>
                      {bakery.rejectionReason ?? "Please revise your details and resubmit."}
                    </strong>
                  </span>
                )}
                {bakery.status === "suspended" && (
                  <span>
                    This store is suspended. Public browsing and owner edits are blocked
                    until an administrator reinstates it.
                  </span>
                )}

              <div className="bf-actions">
                <button
                  type="button"
                  className={
                    bakery.published ? "bf-btn bf-btn-secondary" : "bf-btn bf-btn-primary"
                  }
                  disabled={submitting || bakery.status !== "approved"}
                  onClick={() => void handleTogglePublish()}
                >
                  {bakery.published ? "Unpublish storefront" : "Publish storefront"}
                </button>

                {bakery.status === "approved" && bakery.published && (
                  <Link
                    to={`/store/${bakery.slug}`}
                    className="bf-btn bf-btn-secondary"
                  >
                    View live storefront
                  </Link>
                )}

                <Link to="/dashboard" className="bf-btn bf-btn-secondary">
                  Back to dashboard
                </Link>
              </div>
            </article>
          )}

          {(!bakery || bakery.status === "approved" || bakery.status === "rejected") && (
            <article className="bf-card">
            <h2 style={{ margin: 0, fontSize: "1.25rem" }}>
              {bakery ? "Bakery profile" : "Create your bakery application"}
            </h2>

            <form
              className="bf-form"
              onSubmit={(e) =>
                void (bakery ? handleSaveProfile(e) : handleCreate(e))
              }
              noValidate
            >
              <div className="bf-grid bf-grid-2">
                <div className="bf-field">
                  <label htmlFor="bakery-name" className="bf-label">
                    Bakery name
                  </label>
                  <input
                    id="bakery-name"
                    name="name"
                    type="text"
                    className="bf-input"
                    value={name}
                    disabled={submitting || isSuspended}
                    onChange={(e) => setName(e.target.value)}
                    aria-invalid={fieldErrors.name ? "true" : undefined}
                  />
                  {fieldErrors.name && (
                    <p className="bf-field-error">{fieldErrors.name}</p>
                  )}
                </div>

                <div className="bf-field">
                  <label htmlFor="bakery-slug" className="bf-label">
                    Store URL slug {bakery ? "(frozen after creation)" : ""}
                  </label>
                  <input
                    id="bakery-slug"
                    name="slug"
                    type="text"
                    className="bf-input"
                    value={bakery ? bakery.slug : slugEdited ? slugInput : effectiveSlug}
                    disabled={Boolean(bakery) || submitting}
                    onChange={(e) => {
                      setSlugEdited(true);
                      setSlugInput(e.target.value);
                    }}
                    aria-invalid={fieldErrors.slug ? "true" : undefined}
                  />
                  <p className="bf-hint">
                    Normalized URL:{" "}
                    <code className="bf-code">
                      /store/{bakery ? bakery.slug : effectiveSlug || "your-bakery"}
                    </code>{" "}
                    (max 40 chars)
                  </p>
                  {fieldErrors.slug && (
                    <p className="bf-field-error">{fieldErrors.slug}</p>
                  )}
                </div>
              </div>

              <div className="bf-grid bf-grid-2">
                <div className="bf-field">
                  <label htmlFor="bakery-city" className="bf-label">
                    City
                  </label>
                  <input
                    id="bakery-city"
                    name="city"
                    type="text"
                    className="bf-input"
                    placeholder="e.g. Lahore or Karachi"
                    value={city}
                    disabled={submitting || isSuspended}
                    onChange={(e) => setCity(e.target.value)}
                    aria-invalid={fieldErrors.city ? "true" : undefined}
                  />
                  {fieldErrors.city && (
                    <p className="bf-field-error">{fieldErrors.city}</p>
                  )}
                </div>

                <div className="bf-field">
                  <label htmlFor="bakery-phone" className="bf-label">
                    Contact / WhatsApp phone
                  </label>
                  <input
                    id="bakery-phone"
                    name="phone"
                    type="tel"
                    className="bf-input"
                    placeholder="0300-0000000"
                    value={phone}
                    disabled={submitting || isSuspended}
                    onChange={(e) => setPhone(e.target.value)}
                    aria-invalid={fieldErrors.phone ? "true" : undefined}
                  />
                  {fieldErrors.phone && (
                    <p className="bf-field-error">{fieldErrors.phone}</p>
                  )}
                </div>
              </div>

              <div className="bf-field">
                <label htmlFor="bakery-accent-hex" className="bf-label">
                  Brand accent color
                </label>
                <div className="bf-color-row">
                  <input
                    id="bakery-accent-picker"
                    aria-label="Pick accent color"
                    type="color"
                    className="bf-color-picker"
                    value={/^#[0-9a-fA-F]{6}$/.test(accent) ? accent : "#633054"}
                    disabled={submitting || isSuspended}
                    onChange={(e) => setAccent(e.target.value)}
                  />
                  <input
                    id="bakery-accent-hex"
                    name="accent"
                    type="text"
                    className="bf-input"
                    style={{ maxWidth: "180px" }}
                    value={accent}
                    disabled={submitting || isSuspended}
                    onChange={(e) => setAccent(e.target.value)}
                    aria-invalid={fieldErrors.accent ? "true" : undefined}
                  />
                </div>
                {fieldErrors.accent && (
                  <p className="bf-field-error">{fieldErrors.accent}</p>
                )}
              </div>

              <div className="bf-field">
                <label htmlFor="bakery-about" className="bf-label">
                  About your bakery
                </label>
                <textarea
                  id="bakery-about"
                  name="about"
                  className="bf-input bf-textarea"
                  value={about}
                  disabled={submitting || isSuspended}
                  onChange={(e) => setAbout(e.target.value)}
                  aria-invalid={fieldErrors.about ? "true" : undefined}
                />
                {fieldErrors.about && (
                  <p className="bf-field-error">{fieldErrors.about}</p>
                )}
              </div>

              <div className="bf-field">
                <label htmlFor="bakery-faq" className="bf-label">
                  Store FAQ (optional)
                </label>
                <textarea
                  id="bakery-faq"
                  name="faq"
                  className="bf-input bf-textarea"
                  value={faq}
                  disabled={submitting || isSuspended}
                  onChange={(e) => setFaq(e.target.value)}
                  aria-invalid={fieldErrors.faq ? "true" : undefined}
                />
                {fieldErrors.faq && (
                  <p className="bf-field-error">{fieldErrors.faq}</p>
                )}
              </div>

              {serverMessage && (
                <div
                  className={
                    serverMessage.kind === "success"
                      ? "bf-status bf-status-success"
                      : "bf-status bf-status-error"
                  }
                  role={serverMessage.kind === "error" ? "alert" : "status"}
                >
                  <span>{serverMessage.text}</span>
                </div>
              )}

              <div className="bf-actions">
                <button
                  type="submit"
                  className="bf-btn bf-btn-primary"
                  disabled={submitting || isSuspended}
                >
                  {submitting
                    ? "Saving..."
                    : bakery
                      ? "Save store profile"
                      : "Submit bakery for approval"}
                </button>

                {bakery?.status === "rejected" && (
                  <button
                    type="button"
                    className="bf-btn bf-btn-secondary"
                    disabled={submitting}
                    onClick={(e) =>
                      void handleSaveProfile(
                        e as unknown as FormEvent<HTMLFormElement>,
                        { resubmit: true }
                      )
                    }
                  >
                    Revise &amp; resubmit for approval
                  </button>
                )}
              </div>
            </form>
          </article>
          )}
        </div>
      )}
    </section>
  );
}
