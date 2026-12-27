-- Add customer email to custom order requests
ALTER TABLE requests ADD COLUMN guest_email TEXT;
