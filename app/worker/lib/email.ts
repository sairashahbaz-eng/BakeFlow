export type EmailRecipientRole = "customer" | "owner" | "super_admin";
export type EmailTokenPurpose = "account_verify" | "business_verify" | "password_reset";

export interface EmailEnv {
  DB: D1Database;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  SUPER_ADMIN_EMAIL?: string;
  GMAIL_CLIENT_ID?: string;
  GMAIL_CLIENT_SECRET?: string;
  GMAIL_REFRESH_TOKEN?: string;
  GMAIL_USER?: string;
  BETTER_AUTH_URL?: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function createEmailToken(
  db: D1Database,
  input: {
    userId?: string | null;
    bakeryId?: string | null;
    email: string;
    purpose: EmailTokenPurpose;
    ttlMinutes?: number;
  }
): Promise<string> {
  const rawToken = `${crypto.randomUUID()}-${crypto.randomUUID()}`;
  const tokenHash = await sha256Hex(rawToken);
  const ttlMs = (input.ttlMinutes ?? 60) * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();

  await db
    .prepare(
      `INSERT INTO email_tokens (id, user_id, bakery_id, email, purpose, token_hash, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      crypto.randomUUID(),
      input.userId ?? null,
      input.bakeryId ?? null,
      input.email.trim().toLowerCase(),
      input.purpose,
      tokenHash,
      expiresAt
    )
    .run();

  return rawToken;
}

export async function consumeEmailToken(
  db: D1Database,
  input: { rawToken: string; purpose?: EmailTokenPurpose }
): Promise<
  | { ok: true; id: string; userId: string | null; bakeryId: string | null; email: string; purpose: EmailTokenPurpose }
  | { ok: false; code: "INVALID_TOKEN" | "EXPIRED_TOKEN" | "TOKEN_USED" }
> {
  const tokenHash = await sha256Hex(input.rawToken.trim());
  const row = await db
    .prepare(
      `SELECT id, user_id, bakery_id, email, purpose, expires_at, used_at
       FROM email_tokens
       WHERE token_hash = ?`
    )
    .bind(tokenHash)
    .first<{
      id: string;
      user_id: string | null;
      bakery_id: string | null;
      email: string;
      purpose: EmailTokenPurpose;
      expires_at: string;
      used_at: string | null;
    }>();

  if (!row) return { ok: false, code: "INVALID_TOKEN" };
  if (input.purpose && row.purpose !== input.purpose) return { ok: false, code: "INVALID_TOKEN" };
  if (row.used_at) return { ok: false, code: "TOKEN_USED" };
  if (Date.parse(row.expires_at) < Date.now()) return { ok: false, code: "EXPIRED_TOKEN" };

  const res = await db
    .prepare(
      `UPDATE email_tokens
       SET used_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND used_at IS NULL`
    )
    .bind(row.id)
    .run();

  if ((res.meta?.changes ?? 0) === 0) {
    return { ok: false, code: "TOKEN_USED" };
  }

  return {
    ok: true,
    id: row.id,
    userId: row.user_id,
    bakeryId: row.bakery_id,
    email: row.email,
    purpose: row.purpose,
  };
}

export function buildBakeFlowEmailTemplate(input: {
  role: EmailRecipientRole;
  greeting: string;
  heading: string;
  bodyLines: string[];
  actionLabel?: string;
  actionUrl?: string;
  footerNote?: string;
}): { html: string; text: string } {
  const roleLabel =
    input.role === "super_admin"
      ? "Platform Administration"
      : input.role === "owner"
        ? "Bakery Owner Portal"
        : "BakeFlow Orders & Updates";

  const safeLines = input.bodyLines.map((l) => `<p style="margin:0 0 12px;line-height:1.55;">${escapeHtml(l)}</p>`).join("");
  const actionHtml =
    input.actionLabel && input.actionUrl
      ? `<p style="margin:20px 0;"><a href="${escapeHtml(input.actionUrl)}" style="display:inline-block;background:#c44d71;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:700;">${escapeHtml(input.actionLabel)}</a></p>`
      : "";

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  </head>
  <body style="margin:0;padding:24px;background:#fcf8f4;font-family:'DM Sans',Arial,sans-serif;color:#381e28;">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #ebd8de;border-radius:16px;overflow:hidden;">
      <div style="background:#4b233d;color:#ffffff;padding:20px 24px;">
        <strong style="font-size:20px;">BakeFlow</strong>
        <span style="display:block;font-size:12px;opacity:0.85;margin-top:4px;">${escapeHtml(roleLabel)}</span>
      </div>
      <div style="padding:24px;">
        <h1 style="margin:0 0 12px;font-size:22px;color:#381e28;">${escapeHtml(input.heading)}</h1>
        <p style="margin:0 0 14px;">${escapeHtml(input.greeting)}</p>
        ${safeLines}
        ${actionHtml}
        <hr style="border:none;border-top:1px solid #ebd8de;margin:24px 0 14px;" />
        <p style="margin:0;font-size:12px;color:#7d5e69;">
          ${escapeHtml(input.footerNote ?? "BakeFlow Support | Need help? Reply to your bakery contact or visit BakeFlow.")}
        </p>
      </div>
    </div>
  </body>
</html>`;

  const text = [
    `BakeFlow - ${roleLabel}`,
    input.heading,
    "",
    input.greeting,
    ...input.bodyLines,
    input.actionLabel && input.actionUrl ? `${input.actionLabel}: ${input.actionUrl}` : "",
    "",
    input.footerNote ?? "BakeFlow Support",
  ]
    .filter(Boolean)
    .join("\n");

  return { html, text };
}

export async function sendBakeFlowEmail(
  env: EmailEnv,
  input: {
    eventKey: string;
    to: string;
    role: EmailRecipientRole;
    bakeryId?: string | null;
    subject: string;
    greeting: string;
    heading: string;
    bodyLines: string[];
    actionLabel?: string;
    actionUrl?: string;
    footerNote?: string;
  }
): Promise<{ ok: boolean; status: "sent" | "failed" | "skipped_unconfigured" | "duplicate" }> {
  const recipient = input.to.trim().toLowerCase();
  if (!isValidEmail(recipient)) {
    return { ok: false, status: "failed" };
  }

  const existing = await env.DB
    .prepare(`SELECT id FROM email_deliveries WHERE event_key = ?`)
    .bind(input.eventKey)
    .first<{ id: string }>();
  if (existing) {
    return { ok: true, status: "duplicate" };
  }

  const { html, text } = buildBakeFlowEmailTemplate({
    role: input.role,
    greeting: input.greeting,
    heading: input.heading,
    bodyLines: input.bodyLines,
    actionLabel: input.actionLabel,
    actionUrl: input.actionUrl,
    footerNote: input.footerNote,
  });

  const gmailClientId = env.GMAIL_CLIENT_ID?.trim();
  const gmailClientSecret = env.GMAIL_CLIENT_SECRET?.trim();
  const gmailRefreshToken = env.GMAIL_REFRESH_TOKEN?.trim();
  const gmailUser = env.GMAIL_USER?.trim() || "me";
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.EMAIL_FROM?.trim() || "BakeFlow <no-reply@bakeflow.local>";

  if (gmailClientId && gmailClientSecret && gmailRefreshToken) {
    try {
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: gmailClientId,
          client_secret: gmailClientSecret,
          refresh_token: gmailRefreshToken,
          grant_type: "refresh_token",
        }),
      });
      if (!tokenRes.ok) {
        const errText = await tokenRes.text().catch(() => `HTTP ${tokenRes.status}`);
        await env.DB
          .prepare(
            `INSERT OR IGNORE INTO email_deliveries (id, event_key, recipient_email, recipient_role, bakery_id, subject, status, error_message)
             VALUES (?, ?, ?, ?, ?, ?, 'failed', ?)`
          )
          .bind(crypto.randomUUID(), input.eventKey, recipient, input.role, input.bakeryId ?? null, input.subject, errText.slice(0, 300))
          .run();
        return { ok: false, status: "failed" };
      }
      const tokenData = (await tokenRes.json()) as { access_token?: string };
      if (!tokenData.access_token) {
        return { ok: false, status: "failed" };
      }

      const subjectBytes = new TextEncoder().encode(input.subject);
      let subjectBin = "";
      for (const b of subjectBytes) subjectBin += String.fromCharCode(b);
      const encodedSubject = /[^\x20-\x7E]/.test(input.subject)
        ? `=?UTF-8?B?${btoa(subjectBin)}?=`
        : input.subject;

      const boundary = `bf_${crypto.randomUUID().replace(/-/g, "")}`;
      const mime = [
        `From: ${from}`,
        `To: ${recipient}`,
        `Subject: ${encodedSubject}`,
        "MIME-Version: 1.0",
        `Content-Type: multipart/alternative; boundary="${boundary}"`,
        "",
        `--${boundary}`,
        "Content-Type: text/plain; charset=UTF-8",
        "",
        text,
        "",
        `--${boundary}`,
        "Content-Type: text/html; charset=UTF-8",
        "",
        html,
        "",
        `--${boundary}--`,
      ].join("\r\n");

      const bytes = new TextEncoder().encode(mime);
      let bin = "";
      for (const b of bytes) bin += String.fromCharCode(b);
      const raw = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

      const sendRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/${encodeURIComponent(gmailUser)}/messages/send`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokenData.access_token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ raw }),
        }
      );

      if (!sendRes.ok) {
        const errText = await sendRes.text().catch(() => `HTTP ${sendRes.status}`);
        await env.DB
          .prepare(
            `INSERT OR IGNORE INTO email_deliveries (id, event_key, recipient_email, recipient_role, bakery_id, subject, status, error_message)
             VALUES (?, ?, ?, ?, ?, ?, 'failed', ?)`
          )
          .bind(crypto.randomUUID(), input.eventKey, recipient, input.role, input.bakeryId ?? null, input.subject, errText.slice(0, 300))
          .run();
        return { ok: false, status: "failed" };
      }

      const sendData = (await sendRes.json().catch(() => ({}))) as { id?: string };
      await env.DB
        .prepare(
          `INSERT OR IGNORE INTO email_deliveries (id, event_key, recipient_email, recipient_role, bakery_id, subject, status, provider_id)
           VALUES (?, ?, ?, ?, ?, ?, 'sent', ?)`
        )
        .bind(crypto.randomUUID(), input.eventKey, recipient, input.role, input.bakeryId ?? null, input.subject, sendData.id ?? null)
        .run();
      return { ok: true, status: "sent" };
    } catch (err) {
      await env.DB
        .prepare(
          `INSERT OR IGNORE INTO email_deliveries (id, event_key, recipient_email, recipient_role, bakery_id, subject, status, error_message)
           VALUES (?, ?, ?, ?, ?, ?, 'failed', ?)`
        )
        .bind(
          crypto.randomUUID(),
          input.eventKey,
          recipient,
          input.role,
          input.bakeryId ?? null,
          input.subject,
          err instanceof Error ? err.message.slice(0, 300) : "Gmail API error"
        )
        .run();
      return { ok: false, status: "failed" };
    }
  }

  if (!apiKey) {
    await env.DB
      .prepare(
        `INSERT OR IGNORE INTO email_deliveries (id, event_key, recipient_email, recipient_role, bakery_id, subject, status, error_message)
         VALUES (?, ?, ?, ?, ?, ?, 'skipped_unconfigured', 'RESEND_API_KEY not configured')`
      )
      .bind(
        crypto.randomUUID(),
        input.eventKey,
        recipient,
        input.role,
        input.bakeryId ?? null,
        input.subject
      )
      .run();
    return { ok: false, status: "skipped_unconfigured" };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [recipient],
        subject: input.subject,
        html,
        text,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => `HTTP ${res.status}`);
      await env.DB
        .prepare(
          `INSERT OR IGNORE INTO email_deliveries (id, event_key, recipient_email, recipient_role, bakery_id, subject, status, error_message)
           VALUES (?, ?, ?, ?, ?, ?, 'failed', ?)`
        )
        .bind(
          crypto.randomUUID(),
          input.eventKey,
          recipient,
          input.role,
          input.bakeryId ?? null,
          input.subject,
          errText.slice(0, 300)
        )
        .run();
      return { ok: false, status: "failed" };
    }

    const data = (await res.json().catch(() => ({}))) as { id?: string };
    await env.DB
      .prepare(
        `INSERT OR IGNORE INTO email_deliveries (id, event_key, recipient_email, recipient_role, bakery_id, subject, status, provider_id)
         VALUES (?, ?, ?, ?, ?, ?, 'sent', ?)`
      )
      .bind(
        crypto.randomUUID(),
        input.eventKey,
        recipient,
        input.role,
        input.bakeryId ?? null,
        input.subject,
        data.id ?? null
      )
      .run();

    return { ok: true, status: "sent" };
  } catch (err) {
    await env.DB
      .prepare(
        `INSERT OR IGNORE INTO email_deliveries (id, event_key, recipient_email, recipient_role, bakery_id, subject, status, error_message)
         VALUES (?, ?, ?, ?, ?, ?, 'failed', ?)`
      )
      .bind(
        crypto.randomUUID(),
        input.eventKey,
        recipient,
        input.role,
        input.bakeryId ?? null,
        input.subject,
        err instanceof Error ? err.message.slice(0, 300) : "Network error"
      )
      .run();
    return { ok: false, status: "failed" };
  }
}
