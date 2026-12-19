-- Phase 12+: Separate gateway verification from admin approval on subscription_payments
ALTER TABLE subscription_payments ADD COLUMN admin_status TEXT NOT NULL DEFAULT 'pending' CHECK (admin_status IN ('pending', 'approved', 'rejected'));
ALTER TABLE subscription_payments ADD COLUMN admin_id TEXT REFERENCES "user"("id");
ALTER TABLE subscription_payments ADD COLUMN admin_reason TEXT;
ALTER TABLE subscription_payments ADD COLUMN reviewed_at TEXT;
