-- Phase 09: Manual payment proofs, owner review, and cash collection

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY NOT NULL,
  bakery_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('bank', 'jazzcash', 'easypaisa', 'cash')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  proof_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  reviewed_at TEXT,
  retry_hash TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (bakery_id, order_id) REFERENCES orders(bakery_id, id) ON DELETE CASCADE,
  FOREIGN KEY (bakery_id, proof_id) REFERENCES media(bakery_id, id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS payments_order_status_idx ON payments (order_id, status);
CREATE INDEX IF NOT EXISTS payments_bakery_status_idx ON payments (bakery_id, status, created_at);
