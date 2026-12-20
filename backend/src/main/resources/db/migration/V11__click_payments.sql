-- Click (self-employed): the user pays by QR in the Click app and presses "I've paid";
-- the owner checks Click Business and confirms or rejects the order by hand.
ALTER TABLE payment_orders ADD COLUMN claimed_at  TIMESTAMPTZ;   -- when the user pressed "I've paid"
ALTER TABLE payment_orders ADD COLUMN reviewed_by VARCHAR(64);   -- admin who confirmed or rejected
CREATE INDEX payment_orders_status_idx ON payment_orders (status, created_at DESC);
