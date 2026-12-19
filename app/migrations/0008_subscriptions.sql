-- Phase 12+: PayFast Pakistan subscription payment records
CREATE TABLE IF NOT EXISTS subscription_payments (
  id TEXT PRIMARY KEY NOT NULL,
  bakery_id TEXT NOT NULL REFERENCES bakeries(id) ON DELETE CASCADE,
  plan TEXT NOT NULL CHECK (plan IN ('pro', 'premium')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'PKR',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'successful', 'failed', 'cancelled', 'refunded')),
  gateway TEXT NOT NULL DEFAULT 'payfast',
  basket_id TEXT NOT NULL UNIQUE,
  transaction_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS subscription_payments_bakery_idx
  ON subscription_payments (bakery_id, created_at DESC);
