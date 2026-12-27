import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { BakeFlowLogo } from "../components/BakeFlowLogo.tsx";
import { resetPasswordWithToken } from "../lib/api.ts";

export function ResetPasswordPage() {
  const hashToken = window.location.hash.replace(/^#/, "").trim();
  const queryToken = new URLSearchParams(window.location.search).get("token")?.trim() ?? "";
  const token = hashToken || queryToken;
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!token) {
      setError("Reset token is missing from the URL.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await resetPasswordWithToken({ token, password });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="bf-form-panel" aria-labelledby="reset-heading">
      <div className="bf-card">
        <div style={{ marginBottom: "14px" }}>
          <BakeFlowLogo size="md" />
        </div>
        <p className="bf-eyebrow">Account recovery</p>
        <h1 id="reset-heading" className="bf-h1" style={{ fontSize: "2rem", marginBottom: 0 }}>
          Set a new password
        </h1>

        {done ? (
          <div className="bf-status bf-status-ok" role="status" style={{ marginTop: "14px" }}>
            <span>
              Password reset successful! <Link to="/login">Sign in with your new password</Link>.
            </span>
          </div>
        ) : (
          <form className="bf-form" style={{ marginTop: "14px" }} onSubmit={(e) => void handleSubmit(e)}>
            {error && (
              <div className="bf-status bf-status-error" role="alert">
                <span>{error}</span>
              </div>
            )}
            <div className="bf-field">
              <label htmlFor="reset-pw" className="bf-label">New Password (8+ characters)</label>
              <input
                id="reset-pw"
                type="password"
                className="bf-input"
                required
                minLength={8}
                value={password}
                disabled={busy}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="bf-field">
              <label htmlFor="reset-pw2" className="bf-label">Confirm New Password</label>
              <input
                id="reset-pw2"
                type="password"
                className="bf-input"
                required
                minLength={8}
                value={confirm}
                disabled={busy}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </div>
            <button type="submit" className="bf-btn bf-btn-primary" disabled={busy}>
              {busy ? "Resetting..." : "Reset password"}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
