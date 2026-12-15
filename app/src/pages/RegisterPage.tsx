import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { toSlugPreview } from "../../shared/plans.ts";

interface RegisterErrors {
  ownerName?: string;
  email?: string;
  password?: string;
  bakeryName?: string;
}

export function RegisterPage() {
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [bakeryName, setBakeryName] = useState("");
  const [errors, setErrors] = useState<RegisterErrors>({});
  const [notice, setNotice] = useState<string | null>(null);

  const slugPreview = toSlugPreview(bakeryName);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: RegisterErrors = {};

    if (ownerName.trim().length < 2) {
      nextErrors.ownerName = "Enter the bakery owner name (at least 2 characters).";
    }
    if (!email.trim() || !email.includes("@")) {
      nextErrors.email = "Enter a valid email address.";
    }
    if (password.length < 8) {
      nextErrors.password = "Choose a password of at least 8 characters.";
    }
    if (slugPreview.length < 3) {
      nextErrors.bakeryName = "Enter a bakery name that produces at least a 3-letter slug.";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setNotice(null);
      return;
    }

    setNotice(
      `Form validated for slug "/store/${slugPreview}". Account and store creation persist to D1 in Phases 02–03.`
    );
  }

  return (
    <section className="bf-form-panel" aria-labelledby="register-heading">
      <div className="bf-card">
        <p className="bf-eyebrow">Bakery onboarding preview</p>
        <h1
          id="register-heading"
          className="bf-h1"
          style={{ fontSize: "2rem", marginBottom: 0 }}
        >
          Create my bakery
        </h1>

        <div className="bf-status bf-status-warn" role="note">
          <span>
            Phase 01 route shell: inputs and slug preview work locally. Persistence and
            admin approval are implemented in Phases 02–03.
          </span>
        </div>

        <form className="bf-form" onSubmit={handleSubmit} noValidate>
          <div className="bf-field">
            <label htmlFor="reg-owner" className="bf-label">
              Owner name
            </label>
            <input
              id="reg-owner"
              name="ownerName"
              type="text"
              autoComplete="name"
              className="bf-input"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              aria-invalid={errors.ownerName ? "true" : undefined}
              aria-describedby={errors.ownerName ? "reg-owner-error" : undefined}
            />
            {errors.ownerName && (
              <p id="reg-owner-error" className="bf-field-error">
                {errors.ownerName}
              </p>
            )}
          </div>

          <div className="bf-field">
            <label htmlFor="reg-bakery" className="bf-label">
              Bakery name
            </label>
            <input
              id="reg-bakery"
              name="bakeryName"
              type="text"
              className="bf-input"
              placeholder="e.g. Cocoa House"
              value={bakeryName}
              onChange={(e) => setBakeryName(e.target.value)}
              aria-invalid={errors.bakeryName ? "true" : undefined}
              aria-describedby="reg-slug-preview"
            />
            <p id="reg-slug-preview" className="bf-hint">
              Store URL preview:{" "}
              <code className="bf-code">/store/{slugPreview || "your-bakery"}</code>
            </p>
            {errors.bakeryName && (
              <p className="bf-field-error">{errors.bakeryName}</p>
            )}
          </div>

          <div className="bf-field">
            <label htmlFor="reg-email" className="bf-label">
              Owner email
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

          {notice && (
            <div className="bf-status bf-status-success" role="status">
              <span>{notice}</span>
            </div>
          )}

          <div className="bf-actions">
            <button type="submit" className="bf-btn bf-btn-primary">
              Preview registration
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
