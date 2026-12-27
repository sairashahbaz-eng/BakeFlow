-- Phase 12+: BakeFlow Email System, Verification Tokens, Delivery Logs & Bakery Email Settings
ALTER TABLE bakeries ADD COLUMN business_email TEXT;
ALTER TABLE bakeries ADD COLUMN business_email_verified INTEGER NOT NULL DEFAULT 0 CHECK (business_email_verified IN (0, 1));
ALTER TABLE bakeries ADD COLUMN business_email_public INTEGER NOT NULL DEFAULT 0 CHECK (business_email_public IN (0, 1));
ALTER TABLE bakeries ADD COLUMN notification_email TEXT;

CREATE TABLE IF NOT EXISTS email_tokens (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT REFERENCES "user"("id") ON DELETE CASCADE,
  bakery_id TEXT REFERENCES bakeries(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('account_verify', 'business_verify', 'password_reset')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS email_tokens_hash_idx ON email_tokens (token_hash);

CREATE TABLE IF NOT EXISTS email_deliveries (
  id TEXT PRIMARY KEY NOT NULL,
  event_key TEXT NOT NULL UNIQUE,
  recipient_email TEXT NOT NULL,
  recipient_role TEXT NOT NULL CHECK (recipient_role IN ('customer', 'owner', 'super_admin')),
  bakery_id TEXT,
  subject TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed', 'skipped_unconfigured')),
  provider_id TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS email_deliveries_bakery_idx ON email_deliveries (bakery_id, created_at DESC);

CREATE TABLE IF NOT EXISTS email_preferences (
  email TEXT PRIMARY KEY NOT NULL,
  promo_opt_in INTEGER NOT NULL DEFAULT 0 CHECK (promo_opt_in IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
