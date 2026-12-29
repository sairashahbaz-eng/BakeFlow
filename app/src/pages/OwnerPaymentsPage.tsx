import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { PaymentRecord } from "../../shared/payments.ts";
import { formatPkr } from "../../shared/plans.ts";
import {
  ApiRequestError,
  fetchOwnerPayments,
  reviewOwnerPaymentApi,
} from "../lib/api.ts";

type State =
  | { status: "loading" }
  | { status: "unauthenticated" }
  | { status: "error"; message: string }
  | { status: "ready"; payments: PaymentRecord[] };

function escapePdfText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function buildReceiptPdfBlob(p: PaymentRecord): Blob {
  const ref = p.orderReference ?? p.orderId;
  const lines = [
    "BakeFlow Payment Receipt",
    "----------------------------------------",
    `Reference: ${ref}`,
    `Payment ID: ${p.id}`,
    `Method: ${p.method.toUpperCase()}`,
    `Amount: ${formatPkr(p.amount)}`,
    `Status: ${p.status.toUpperCase()}`,
    `Generated: ${new Date().toISOString().slice(0, 19).replace("T", " ")} UTC`,
  ];

  const streamLines = [
    "BT",
    "/F1 16 Tf",
    "50 750 Td",
    `(${escapePdfText(lines[0])}) Tj`,
    "/F1 11 Tf",
    "0 -22 Td",
    `(${escapePdfText(lines[1])}) Tj`,
    ...lines.slice(2).flatMap((line) => ["0 -20 Td", `(${escapePdfText(line)}) Tj`]),
    "ET",
  ].join("\n");

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${streamLines.length} >>\nstream\n${streamLines}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return new Blob([pdf], { type: "application/pdf" });
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function OwnerPaymentsPage() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const reload = useCallback(async (statusFilter: string) => {
    try {
      const payments = await fetchOwnerPayments(statusFilter);
      setState({ status: "ready", payments });
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        setState({ status: "unauthenticated" });
        return;
      }
      setState({
        status: "error",
        message: err instanceof Error ? err.message : "Could not load payments.",
      });
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchOwnerPayments(filter)
      .then((payments) => {
        if (active) setState({ status: "ready", payments });
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiRequestError && err.status === 401) {
          setState({ status: "unauthenticated" });
          return;
        }
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "Could not load payments.",
        });
      });
    return () => {
      active = false;
    };
  }, [filter]);

  async function handleReview(paymentId: string, action: "verify" | "reject") {
    setBusy(true);
    setFeedback(null);
    try {
      await reviewOwnerPaymentApi(paymentId, action);
      setFeedback({
        kind: "success",
        text: action === "verify" ? "Payment verified." : "Payment rejected.",
      });
      await reload(filter);
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not review payment.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDownload(p: PaymentRecord) {
    const ref = (p.orderReference ?? p.orderId).replace(/[^a-zA-Z0-9_-]/g, "-");
    setFeedback(null);
    try {
      if (p.proofId) {
        const res = await fetch(`/api/owner/media/${p.proofId}`, { credentials: "include" });
        if (!res.ok) {
          throw new Error("Could not download payment proof.");
        }
        const blob = await res.blob();
        const mime = (res.headers.get("content-type") || blob.type || "").toLowerCase();
        const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
        triggerBlobDownload(blob, `BakeFlow-${ref}-Payment-Proof.${ext}`);
      } else {
        const pdfBlob = buildReceiptPdfBlob(p);
        triggerBlobDownload(pdfBlob, `BakeFlow-${ref}-Receipt.pdf`);
      }
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Download failed.",
      });
    }
  }

  return (
    <section aria-labelledby="payments-heading">
      <div className="bf-row-between" style={{ marginBottom: "16px" }}>
        <div>
          <p className="bf-eyebrow">Manual receipts &amp; cash</p>
          <h1 id="payments-heading" className="bf-h1" style={{ marginBottom: 0 }}>
            Payments
          </h1>
        </div>
        <Link to="/dashboard" className="bf-btn bf-btn-secondary">
          Back to dashboard
        </Link>
      </div>

      <div className="bf-card" style={{ marginBottom: "16px" }}>
        <div className="bf-field" style={{ maxWidth: "220px" }}>
          <label htmlFor="payment-filter" className="bf-label">
            Filter by status
          </label>
          <select
            id="payment-filter"
            className="bf-input"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">All</option>
            <option value="pending">Pending</option>
            <option value="verified">Verified</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      </div>

      {feedback && (
        <div
          className={
            feedback.kind === "success"
              ? "bf-status bf-status-success"
              : "bf-status bf-status-error"
          }
          role={feedback.kind === "error" ? "alert" : "status"}
          style={{ marginBottom: "16px" }}
        >
          <span>{feedback.text}</span>
        </div>
      )}

      {state.status === "loading" && <p>Loading payments...</p>}
      {state.status === "unauthenticated" && (
        <Link to="/login" className="bf-btn bf-btn-primary">
          Sign in
        </Link>
      )}
      {state.status === "error" && <p>{state.message}</p>}

      {state.status === "ready" && (
        <div className="bf-grid">
          {state.payments.length === 0 ? (
            <p className="bf-hint">No payment entries match this filter.</p>
          ) : (
            state.payments.map((p) => (
              <article key={p.id} className="bf-card">
                <div className="bf-row-between">
                  <strong>
                    {p.orderReference ?? p.orderId} &bull; {p.method.toUpperCase()} &mdash;{" "}
                    {formatPkr(p.amount)}
                  </strong>
                  <span className="bf-badge">{p.status.toUpperCase()}</span>
                </div>
                {p.proofId && (
                  <img
                    src={`/api/owner/media/${p.proofId}`}
                    alt="Customer payment receipt"
                    className="bf-media-preview"
                    style={{ maxWidth: "320px" }}
                  />
                )}
                <div className="bf-actions">
                  {p.status === "pending" && (
                    <>
                      <button
                        type="button"
                        className="bf-btn bf-btn-primary"
                        disabled={busy}
                        onClick={() => void handleReview(p.id, "verify")}
                      >
                        Verify
                      </button>
                      <button
                        type="button"
                        className="bf-btn bf-btn-secondary"
                        disabled={busy}
                        onClick={() => void handleReview(p.id, "reject")}
                      >
                        Reject
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="bf-btn bf-btn-secondary"
                    disabled={busy}
                    onClick={() => void handleDownload(p)}
                  >
                    Download
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      )}
    </section>
  );
}
