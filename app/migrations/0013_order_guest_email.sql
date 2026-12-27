-- Add customer email to orders for order confirmation emails
ALTER TABLE orders ADD COLUMN guest_email TEXT;
