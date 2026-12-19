-- Phase 12+: Store R2 proof_media_id on subscription_payments
ALTER TABLE subscription_payments ADD COLUMN proof_media_id TEXT;
