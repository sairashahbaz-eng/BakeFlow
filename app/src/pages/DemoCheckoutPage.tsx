import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { formatPkr } from "../../shared/plans.ts";
import { submitDemoSubscriptionPayment } from "../lib/api.ts";

function luhnCheck(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

function detectBrand(digits: string): "Visa" | "Mastercard" | "Card" {
  if (digits.startsWith("4")) return "Visa";
  if (/^(5[1-5]|2[2-7])/.test(digits)) return "Mastercard";
  return "Card";
}

function isExpiryValid(mmYy: string): boolean {
  const match = /^(\d{2})\/(\d{2})$/.exec(mmYy.trim());
  if (!match) return false;
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  if (month < 1 || month > 12) return false;
  const now = new Date();
  const exp = new Date(year, month, 0, 23, 59, 59);
  return exp >= now;
}

export function DemoCheckoutPage() {
  const [params] = useSearchParams();
  const plan = params.get("plan") === "premium" ? "premium" : "pro";
  const bakeryName = params.get("bakery") || "Your Bakery";
  const amount = plan === "pro" ? 1500 : 3500;

  const [cardholder, setCardholder] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [expiry, setExpiry] = useState("");
  const [cvv, setCvv] = useState("");
  const [country, setCountry] = useState("Pakistan");

  const [stage, setStage] = useState<"form" | "processing" | "success" | "declined">("form");
  const [txnRef, setTxnRef] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const digits = cardNumber.replace(/\D/g, "");
  const brand = detectBrand(digits);
  const cardValid = luhnCheck(digits);
  const expiryValid = isExpiryValid(expiry);
  const cvvValid = /^\d{3,4}$/.test(cvv.trim());
  const nameValid = cardholder.trim().length >= 2;
  const formValid = nameValid && cardValid && expiryValid && cvvValid;

  async function handlePay(e: FormEvent) {
    e.preventDefault();
    if (!formValid) return;
    setErrorMsg(null);
    setStage("processing");

    const isDeclineDemo = digits === "4000000000000002";
    await new Promise((r) => setTimeout(r, 1200));

    try {
      const res = await submitDemoSubscriptionPayment({
        plan,
        outcome: isDeclineDemo ? "failed" : "successful",
      });
      setTxnRef(res.transactionId);
      setStage(res.status === "successful" ? "success" : "declined");
    } catch (err) {
      setStage("form");
      setErrorMsg(err instanceof Error ? err.message : "Could not process demo payment.");
    }
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#f6f8fb",
        padding: "32px 16px",
        fontFamily: "var(--bf-font-body)",
        color: "#1a1f36",
      }}
    >
      <div style={{ maxWidth: "920px", margin: "0 auto" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
            marginBottom: "24px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span aria-hidden="true" style={{ fontSize: "1.35rem" }}>🔒</span>
            <div>
              <strong style={{ fontSize: "1.15rem", display: "block" }}>BakeFlow Secure Checkout</strong>
              <span style={{ fontSize: "0.8rem", color: "#697386" }}>
                256-bit Encrypted Checkout &bull; Instant PKR Verification
              </span>
            </div>
          </div>
          <span
            style={{
              background: "#eef2ff",
              color: "#3730a3",
              padding: "4px 10px",
              borderRadius: "999px",
              fontSize: "0.78rem",
              fontWeight: 700,
            }}
          >
            SECURE CHECKOUT
          </span>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
            gap: "24px",
            alignItems: "start",
          }}
        >
          <aside
            style={{
              background: "#ffffff",
              borderRadius: "14px",
              padding: "24px",
              border: "1px solid #e3e8ee",
              boxShadow: "0 4px 16px rgba(26, 31, 54, 0.05)",
            }}
          >
            <p style={{ margin: "0 0 6px", fontSize: "0.82rem", color: "#697386", fontWeight: 600 }}>
              ORDER SUMMARY
            </p>
            <h1 style={{ margin: "0 0 16px", fontSize: "1.5rem", fontFamily: "var(--bf-font-display)" }}>
              {bakeryName}
            </h1>
            <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderBottom: "1px solid #e3e8ee" }}>
              <span>BakeFlow {plan.toUpperCase()} Plan (Monthly)</span>
              <strong>{formatPkr(amount)}</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", padding: "14px 0 0", fontSize: "1.1rem" }}>
              <strong>Total due</strong>
              <strong>{formatPkr(amount)}</strong>
            </div>
            <div style={{ marginTop: "18px", padding: "12px", background: "#f8fafc", borderRadius: "10px", fontSize: "0.8rem", color: "#4f566b" }}>
              <strong>Demo Test Cards (No real charge):</strong>
              <div>Success (Visa): <code className="bf-code">4242 4242 4242 4242</code></div>
              <div>Declined: <code className="bf-code">4000 0000 0000 0002</code></div>
            </div>
          </aside>

          <section
            style={{
              background: "#ffffff",
              borderRadius: "14px",
              padding: "24px",
              border: "1px solid #e3e8ee",
              boxShadow: "0 4px 16px rgba(26, 31, 54, 0.05)",
            }}
          >
            {stage === "processing" && (
              <div role="status" aria-live="polite" style={{ textAlign: "center", padding: "40px 16px" }}>
                <div style={{ fontSize: "2rem", marginBottom: "12px" }} aria-hidden="true">⏳</div>
                <h2 style={{ margin: "0 0 8px" }}>Authorizing your payment...</h2>
                <p style={{ margin: 0, color: "#697386" }}>
                  Please do not close or refresh this window.
                </p>
              </div>
            )}

            {stage === "success" && (
              <div role="status" style={{ textAlign: "center", padding: "24px 8px" }}>
                <div style={{ fontSize: "2.4rem", color: "#15803d", marginBottom: "10px" }} aria-hidden="true">✔</div>
                <h2 style={{ margin: "0 0 8px", color: "#15803d" }}>Payment Successful</h2>
                <p style={{ margin: "0 0 14px", color: "#4f566b" }}>
                  {formatPkr(amount)} for <strong>{plan.toUpperCase()}</strong> has been recorded and sent for Admin Approval.
                </p>
                <p style={{ margin: "0 0 18px", fontSize: "0.85rem" }}>
                  Transaction Ref: <code className="bf-code">{txnRef}</code>
                </p>
                <Link to="/setup" className="bf-btn bf-btn-primary">
                  Back to BakeFlow
                </Link>
              </div>
            )}

            {stage === "declined" && (
              <div role="alert" style={{ textAlign: "center", padding: "24px 8px" }}>
                <div style={{ fontSize: "2.2rem", color: "#b91c1c", marginBottom: "10px" }} aria-hidden="true">✖</div>
                <h2 style={{ margin: "0 0 8px", color: "#b91c1c" }}>Payment Declined</h2>
                <p style={{ margin: "0 0 14px", color: "#4f566b" }}>
                  Your demo card was declined. Ref: <code className="bf-code">{txnRef}</code>
                </p>
                <div className="bf-actions" style={{ justifyContent: "center" }}>
                  <button type="button" className="bf-btn bf-btn-primary" onClick={() => setStage("form")}>
                    Try another card
                  </button>
                  <Link to="/setup" className="bf-btn bf-btn-secondary">
                    Back to BakeFlow
                  </Link>
                </div>
              </div>
            )}

            {stage === "form" && (
              <form onSubmit={(e) => void handlePay(e)} style={{ display: "grid", gap: "14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <h2 style={{ margin: 0, fontSize: "1.15rem" }}>Pay with card</h2>
                  <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#4f566b" }}>
                    VISA &bull; MASTERCARD ({brand})
                  </span>
                </div>

                {errorMsg && (
                  <div className="bf-status bf-status-error" role="alert">
                    <span>{errorMsg}</span>
                  </div>
                )}

                <div className="bf-field">
                  <label htmlFor="demo-name" className="bf-label">Cardholder Name</label>
                  <input
                    id="demo-name"
                    className="bf-input"
                    value={cardholder}
                    onChange={(e) => setCardholder(e.target.value)}
                    placeholder="Ayesha Khan"
                    required
                  />
                </div>

                <div className="bf-field">
                  <label htmlFor="demo-card" className="bf-label">Card Number</label>
                  <input
                    id="demo-card"
                    className="bf-input"
                    inputMode="numeric"
                    value={cardNumber}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/\D/g, "").slice(0, 16);
                      setCardNumber(raw.replace(/(\d{4})(?=\d)/g, "$1 "));
                    }}
                    placeholder="4242 4242 4242 4242"
                    required
                  />
                  {digits.length > 0 && !cardValid && (
                    <span className="bf-hint" style={{ color: "#b91c1c" }}>Enter a valid card number.</span>
                  )}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div className="bf-field">
                    <label htmlFor="demo-exp" className="bf-label">Expiry (MM/YY)</label>
                    <input
                      id="demo-exp"
                      className="bf-input"
                      value={expiry}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/\D/g, "").slice(0, 4);
                        setExpiry(raw.length > 2 ? `${raw.slice(0, 2)}/${raw.slice(2)}` : raw);
                      }}
                      placeholder="12/28"
                      required
                    />
                    {expiry.length > 0 && !expiryValid && (
                      <span className="bf-hint" style={{ color: "#b91c1c" }}>Invalid or expired.</span>
                    )}
                  </div>
                  <div className="bf-field">
                    <label htmlFor="demo-cvv" className="bf-label">CVV</label>
                    <input
                      id="demo-cvv"
                      className="bf-input"
                      inputMode="numeric"
                      maxLength={4}
                      value={cvv}
                      onChange={(e) => setCvv(e.target.value.replace(/\D/g, ""))}
                      placeholder="123"
                      required
                    />
                    {cvv.length > 0 && !cvvValid && (
                      <span className="bf-hint" style={{ color: "#b91c1c" }}>3–4 digits.</span>
                    )}
                  </div>
                </div>

                <div className="bf-field">
                  <label htmlFor="demo-country" className="bf-label">Billing Country</label>
                  <select
                    id="demo-country"
                    className="bf-input"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                  >
                    <option value="Pakistan">Pakistan</option>
                    <option value="United Arab Emirates">United Arab Emirates</option>
                    <option value="United Kingdom">United Kingdom</option>
                  </select>
                </div>

                <button type="submit" className="bf-btn bf-btn-primary" disabled={!formValid}>
                  Pay Now &bull; {formatPkr(amount)}
                </button>
              </form>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
