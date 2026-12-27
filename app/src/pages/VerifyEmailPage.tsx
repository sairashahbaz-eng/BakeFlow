import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BakeFlowLogo } from "../components/BakeFlowLogo.tsx";
import { verifyEmailWithToken } from "../lib/api.ts";

export function VerifyEmailPage() {
  const token = window.location.hash.replace(/^#/, "").trim();
  const [status, setStatus] = useState<"loading" | "ok" | "error">(token ? "loading" : "error");
  const [message, setMessage] = useState<string>(
    token ? "Verifying your email..." : "Verification token is missing."
  );

  useEffect(() => {
    if (!token) return;
    verifyEmailWithToken(token)
      .then((res) => {
        setStatus("ok");
        setMessage(
          res.purpose === "business_verify"
            ? "Your bakery business email has been verified."
            : "Your BakeFlow account email has been verified."
        );
      })
      .catch((err) => {
        setStatus("error");
        setMessage(err instanceof Error ? err.message : "Verification link is invalid or expired.");
      });
  }, [token]);

  return (
    <section className="bf-form-panel" aria-labelledby="verify-heading">
      <div className="bf-card">
        <div style={{ marginBottom: "14px" }}>
          <BakeFlowLogo size="md" />
        </div>
        <h1 id="verify-heading" className="bf-h1" style={{ fontSize: "2rem", marginBottom: "12px" }}>
          Email Verification
        </h1>
        <div
          className={`bf-status ${status === "ok" ? "bf-status-ok" : status === "error" ? "bf-status-error" : ""}`}
          role="status"
        >
          <span>{message}</span>
        </div>
        <div className="bf-actions" style={{ marginTop: "16px" }}>
          <Link to="/dashboard" className="bf-btn bf-btn-primary">
            Go to Dashboard
          </Link>
          <Link to="/login" className="bf-btn bf-btn-secondary">
            Sign in
          </Link>
        </div>
      </div>
    </section>
  );
}
