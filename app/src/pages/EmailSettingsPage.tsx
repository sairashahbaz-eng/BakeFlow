import { useEffect, useState, type FormEvent } from "react";
import {
  fetchOwnerEmailSettings,
  resendBusinessEmailVerification,
  updateOwnerEmailSettings,
} from "../lib/api.ts";

export function EmailSettingsPage() {
  const [loginEmail, setLoginEmail] = useState("");
  const [businessEmail, setBusinessEmail] = useState("");
  const [businessEmailVerified, setBusinessEmailVerified] = useState(false);
  const [businessEmailPublic, setBusinessEmailPublic] = useState(false);
  const [notificationEmail, setNotificationEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    fetchOwnerEmailSettings()
      .then((data) => {
        setLoginEmail(data.loginEmail);
        setBusinessEmail(data.businessEmail);
        setBusinessEmailVerified(data.businessEmailVerified);
        setBusinessEmailPublic(data.businessEmailPublic);
        setNotificationEmail(data.notificationEmail);
      })
      .catch((err) => {
        setMsg({
          kind: "error",
          text: err instanceof Error ? err.message : "Could not load email settings.",
        });
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await updateOwnerEmailSettings({
        businessEmail,
        businessEmailPublic,
        notificationEmail,
      });
      setMsg({
        kind: "success",
        text: res.verificationSent
          ? "Email settings saved. A verification link was sent to your business email."
          : "Email settings saved.",
      });
      const refreshed = await fetchOwnerEmailSettings();
      setBusinessEmailVerified(refreshed.businessEmailVerified);
    } catch (err) {
      setMsg({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not save email settings.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="email-settings-heading">
      <p className="bf-eyebrow">Bakery Owner</p>
      <h1 id="email-settings-heading" className="bf-h1" style={{ marginBottom: "16px" }}>
        Email Settings
      </h1>

      <article className="bf-card" style={{ maxWidth: "640px" }}>
        {loading ? (
          <p className="bf-hint">Loading email settings...</p>
        ) : (
          <form className="bf-form" onSubmit={(e) => void handleSave(e)}>
            {msg && (
              <div className={`bf-status ${msg.kind === "error" ? "bf-status-error" : "bf-status-ok"}`} role="status">
                <span>{msg.text}</span>
              </div>
            )}

            <div className="bf-field">
              <span className="bf-label">Owner Login Email (Account Security)</span>
              <input className="bf-input" value={loginEmail} disabled />
            </div>

            <div className="bf-field">
              <label htmlFor="biz-email" className="bf-label">
                Business / Customer-Facing Email
              </label>
              <input
                id="biz-email"
                type="email"
                className="bf-input"
                value={businessEmail}
                disabled={busy}
                onChange={(e) => setBusinessEmail(e.target.value)}
                placeholder="orders@yourbakery.com"
              />
              <div style={{ display: "flex", gap: "8px", alignItems: "center", marginTop: "6px" }}>
                <span className="bf-badge">
                  {businessEmail ? (businessEmailVerified ? "VERIFIED" : "UNVERIFIED") : "NOT SET"}
                </span>
                {businessEmail && !businessEmailVerified && (
                  <button
                    type="button"
                    className="bf-btn bf-btn-secondary"
                    style={{ padding: "4px 10px", fontSize: "0.8rem" }}
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await resendBusinessEmailVerification();
                        setMsg({ kind: "success", text: "Verification link resent to your business email." });
                      } catch (err) {
                        setMsg({
                          kind: "error",
                          text: err instanceof Error ? err.message : "Could not resend verification.",
                        });
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Resend verification
                  </button>
                )}
              </div>
            </div>

            <label style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
              <input
                type="checkbox"
                checked={businessEmailPublic}
                disabled={busy}
                onChange={(e) => setBusinessEmailPublic(e.target.checked)}
              />
              <span>Show verified business email publicly on storefront Contact section</span>
            </label>

            <div className="bf-field">
              <label htmlFor="notif-email" className="bf-label">
                Order &amp; Payment Notification Email
              </label>
              <input
                id="notif-email"
                type="email"
                className="bf-input"
                required
                value={notificationEmail}
                disabled={busy}
                onChange={(e) => setNotificationEmail(e.target.value)}
              />
            </div>

            <button type="submit" className="bf-btn bf-btn-primary" disabled={busy}>
              {busy ? "Saving..." : "Save Email Settings"}
            </button>
          </form>
        )}
      </article>
    </section>
  );
}
