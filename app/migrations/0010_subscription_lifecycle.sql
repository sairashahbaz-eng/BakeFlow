-- Phase 12+: Monthly subscription lifecycle & cancellation state
ALTER TABLE bakeries ADD COLUMN subscription_status TEXT NOT NULL DEFAULT 'active' CHECK (subscription_status IN ('active', 'cancelled', 'suspended', 'past_due'));
ALTER TABLE bakeries ADD COLUMN current_period_start TEXT;
ALTER TABLE bakeries ADD COLUMN current_period_end TEXT;
