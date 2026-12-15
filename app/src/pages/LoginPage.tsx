import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

interface LoginErrors {
  email?: string;
  password?: string;
}

export function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<LoginErrors>({});
  const [notice, setNotice] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: LoginErrors = {};

    if (!email.trim() || !email.includes("@")) {
      nextErrors.email = "Enter a valid email address.";
    }
    if (password.length < 8) {
      nextErrors.password = "Password must be at least 8 characters.";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setNotice(null);
      return;
    }

    setNotice(
      "Validation passed. Real Better Auth sign-in against local D1 will be connected in Phase 02."
    );
  }

  return (
    <section className="bf-form-panel" aria-labelledby="login-heading">
      <div className="bf-card">
        <p className="bf-eyebrow">Owner &amp; admin access</p>
        <h1 id="login-heading" className="bf-h1" style={{ fontSize: "2rem", marginBottom: 0 }}>
          Sign in to BakeFlow
        </h1>

        <div className="bf-status bf-status-warn" role="note">
          <span>
            Phase 01 route shell: reloading <code className="bf-code">/login</code> is
            verified here. Session auth arrives in Phase 02.
          </span>
        </div>

        <form className="bf-form" onSubmit={handleSubmit} noValidate>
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
          </div>

          {notice && (
            <div className="bf-status bf-status-success" role="status">
              <span>{notice}</span>
            </div>
          )}

          <div className="bf-actions">
            <button type="submit" className="bf-btn bf-btn-primary">
              Continue
            </button>
            <Link to="/register" className="bf-btn bf-btn-secondary">
              Create my bakery
            </Link>
          </div>
        </form>
      </div>
    </section>
  );
}
