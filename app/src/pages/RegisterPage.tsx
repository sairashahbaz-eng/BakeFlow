import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { authClient } from "../lib/auth-client.ts";
import { useAuth } from "../lib/auth-hook.ts";
import { BakeFlowLogo } from "../components/BakeFlowLogo.tsx";

const VALID_PLANS = new Set(["free", "pro", "premium"]);

interface RegisterErrors {
  name?: string;
  email?: string;
  password?: string;
}

export function RegisterPage() {
  const { refreshMe } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawPlan = searchParams.get("plan")?.toLowerCase() ?? "";
  const selectedPlan = VALID_PLANS.has(rawPlan) ? rawPlan : null;

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<RegisterErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: RegisterErrors = {};

    if (name.trim().length < 2) {
      nextErrors.name = "Enter your full name (at least 2 characters).";
    }
    if (!email.trim() || !email.includes("@")) {
      nextErrors.email = "Enter a valid email address.";
    }
    if (password.length < 8) {
      nextErrors.password = "Choose a password of at least 8 characters.";
    }

    setErrors(nextErrors);
    setServerError(null);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      const result = await authClient.signUp.email({
        name: name.trim(),
        email: email.trim(),
        password,
      });

      if (result.error) {
        setServerError(result.error.message ?? "Registration failed. Try another email.");
        return;
      }

      await refreshMe();
      navigate(
        selectedPlan && selectedPlan !== "free"
          ? `/setup?plan=${encodeURIComponent(selectedPlan)}`
          : selectedPlan === "free"
            ? "/setup"
            : "/dashboard"
      );
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : "Could not create account right now."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="bf-form-panel" aria-labelledby="register-heading">
      <div className="bf-card">
        <div style={{ marginBottom: "14px" }}>
          <BakeFlowLogo size="md" />
        </div>
        <p className="bf-eyebrow">Bakery owner signup</p>
        <h1
          id="register-heading"
          className="bf-h1"
          style={{ fontSize: "2rem", marginBottom: 0 }}
        >
          Create owner account
        </h1>

        <p className="bf-hint">
          Public registration creates a bakery owner account. After signing up, you can set up your store profile and launch right away.
        </p>

        {selectedPlan && (
          <div className="bf-badge" style={{ marginBottom: "12px" }}>
            Selected plan: {selectedPlan.toUpperCase()}
          </div>
        )}

        <form className="bf-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
          <div className="bf-field">
            <label htmlFor="reg-name" className="bf-label">
              Owner full name
            </label>
            <input
              id="reg-name"
              name="name"
              type="text"
              autoComplete="name"
              className="bf-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={errors.name ? "true" : undefined}
              aria-describedby={errors.name ? "reg-name-error" : undefined}
            />
            {errors.name && (
              <p id="reg-name-error" className="bf-field-error">
                {errors.name}
              </p>
            )}
          </div>

          <div className="bf-field">
            <label htmlFor="reg-email" className="bf-label">
              Email address
            </label>
            <input
              id="reg-email"
              name="email"
              type="email"
              autoComplete="email"
              className="bf-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={errors.email ? "true" : undefined}
              aria-describedby={errors.email ? "reg-email-error" : undefined}
            />
            {errors.email && (
              <p id="reg-email-error" className="bf-field-error">
                {errors.email}
              </p>
            )}
          </div>

          <div className="bf-field">
            <label htmlFor="reg-password" className="bf-label">
              Password
            </label>
            <input
              id="reg-password"
              name="password"
              type="password"
              autoComplete="new-password"
              className="bf-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={errors.password ? "true" : undefined}
              aria-describedby={errors.password ? "reg-password-error" : undefined}
            />
            {errors.password && (
              <p id="reg-password-error" className="bf-field-error">
                {errors.password}
              </p>
            )}
          </div>

          {serverError && (
            <div className="bf-status bf-status-error" role="alert">
              <span>{serverError}</span>
            </div>
          )}

          <div className="bf-actions">
            <button type="submit" className="bf-btn bf-btn-primary" disabled={submitting}>
              {submitting ? "Creating account..." : "Create account"}
            </button>
            <Link to="/login" className="bf-btn bf-btn-secondary">
              Already registered? Login
            </Link>
          </div>
        </form>
      </div>
    </section>
  );
}
