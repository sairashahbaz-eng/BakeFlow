import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { authClient } from "../lib/auth-client.ts";
import { useAuth } from "../lib/auth-hook.ts";
import { BakeFlowLogo } from "../components/BakeFlowLogo.tsx";

interface LoginErrors {
  email?: string;
  password?: string;
}

export function LoginPage() {
  const { me, refreshMe } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<LoginErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: LoginErrors = {};

    if (!email.trim() || !email.includes("@")) {
      nextErrors.email = "Enter a valid email address.";
    }
    if (password.length < 8) {
      nextErrors.password = "Password must be at least 8 characters.";
    }

    setErrors(nextErrors);
    setServerError(null);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      const result = await authClient.signIn.email({
        email: email.trim(),
        password,
      });

      if (result.error) {
        setServerError(result.error.message ?? "Invalid email or password.");
        return;
      }

      const nextMe = await refreshMe();
      navigate(nextMe?.role === "admin" ? "/admin" : "/dashboard");
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Could not sign in right now.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="bf-form-panel" aria-labelledby="login-heading">
      <div className="bf-card">
        <div style={{ marginBottom: "14px" }}>
          <BakeFlowLogo size="md" />
        </div>
        <p className="bf-eyebrow">Owner &amp; admin sign-in</p>
        <h1
          id="login-heading"
          className="bf-h1"
          style={{ fontSize: "2rem", marginBottom: 0 }}
        >
          Sign in to BakeFlow
        </h1>

        {me && (
          <div className="bf-status bf-status-success" role="status">
            <span>
              Signed in as <strong>{me.user.email}</strong> ({me.role}).
            </span>
            <Link to="/dashboard" className="bf-btn bf-btn-secondary">
              Go to dashboard
            </Link>
          </div>
        )}

        <form className="bf-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
          <div className="bf-field">
            <label htmlFor="login-email" className="bf-label">
              Email address
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              className="bf-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={errors.email ? "true" : undefined}
              aria-describedby={errors.email ? "login-email-error" : undefined}
            />
            {errors.email && (
              <p id="login-email-error" className="bf-field-error">
                {errors.email}
              </p>
            )}
          </div>

          <div className="bf-field">
            <label htmlFor="login-password" className="bf-label">
              Password
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              className="bf-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={errors.password ? "true" : undefined}
              aria-describedby={errors.password ? "login-password-error" : undefined}
            />
            {errors.password && (
              <p id="login-password-error" className="bf-field-error">
                {errors.password}
              </p>
            )}
            <div style={{ marginTop: "6px", textAlign: "right" }}>
              <Link
                to="/forgot-password"
                className="bf-link"
                style={{ fontSize: "0.9rem", fontWeight: 500, display: "inline-block", padding: "4px 0" }}
              >
                Forgot Password?
              </Link>
            </div>
          </div>

          {serverError && (
            <div className="bf-status bf-status-error" role="alert">
              <span>{serverError}</span>
            </div>
          )}

          <div className="bf-actions">
            <button type="submit" className="bf-btn bf-btn-primary" disabled={submitting}>
              {submitting ? "Signing in..." : "Sign in"}
            </button>
            <Link to="/register" className="bf-btn bf-btn-secondary">
              Create owner account
            </Link>
          </div>
        </form>
      </div>
    </section>
  );
}
