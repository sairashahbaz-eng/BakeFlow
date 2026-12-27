import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { BakeFlowLogo } from "../components/BakeFlowLogo.tsx";
import { requestPasswordReset } from "../lib/api.ts";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await requestPasswordReset(email.trim());
      setMessage(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="bf-form-panel" aria-labelledby="forgot-heading">
      <div className="bf-card">
        <div style={{ marginBottom: "14px" }}>
          <BakeFlowLogo size="md" />
        </div>
        <p className="bf-eyebrow">Account recovery</p>
        <h1 id="forgot-heading" className="bf-h1" style={{ fontSize: "2rem", marginBottom: 0 }}>
          Forgot your password?
        </h1>
        <p className="bf-hint">
          Enter your registered email address and we will send you a secure password reset link.
        </p>

        {message && (
          <div className="bf-status bf-status-ok" role="status" style={{ marginBottom: "12px" }}>
            <span>{message}</span>
          </div>
        )}
        {error && (
          <div className="bf-status bf-status-error" role="alert" style={{ marginBottom: "12px" }}>
            <span>{error}</span>
          </div>
        )}

        <form className="bf-form" onSubmit={(e) => void handleSubmit(e)}>
          <div className="bf-field">
            <label htmlFor="forgot-email" className="bf-label">Registered Email</label>
            <input
              id="forgot-email"
              type="email"
              className="bf-input"
              required
              value={email}
              disabled={busy}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@bakery.local"
            />
          </div>
          <button type="submit" className="bf-btn bf-btn-primary" disabled={busy}>
            {busy ? "Sending..." : "Send reset link"}
          </button>
        </form>

        <p className="bf-hint" style={{ marginTop: "14px", marginBottom: 0 }}>
          Remembered it? <Link to="/login">Back to sign in</Link>
        </p>
      </div>
    </section>
  );
}
