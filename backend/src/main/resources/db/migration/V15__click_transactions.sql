-- Click SHOP API payments (Prepare / Complete). One row per payment attempt Click tells us about.
CREATE TABLE click_transactions (
    id               BIGSERIAL PRIMARY KEY,          -- merchant_prepare_id and merchant_confirm_id for Click
    click_trans_id   BIGINT      NOT NULL UNIQUE,    -- Click's id of the attempt
    click_paydoc_id  BIGINT,                         -- payment number the customer sees in Click
    order_id         BIGINT      NOT NULL REFERENCES payment_orders(id) ON DELETE CASCADE,
    amount_tiyin     BIGINT      NOT NULL,
    state            VARCHAR(16) NOT NULL,           -- PREPARED, PAID, CANCELLED
    error            INT,                            -- Click's code when it cancelled the attempt
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at      TIMESTAMPTZ
);
CREATE INDEX click_transactions_order_idx ON click_transactions (order_id);
