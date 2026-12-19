-- Pro subscription bought with Payme.

-- When the paid Pro time ends. NULL with plan = 'PRO' means Pro with no end (given by hand).
ALTER TABLE users ADD COLUMN pro_until TIMESTAMPTZ;

-- One row per "Go Pro" click: what the user is buying and for how much.
CREATE TABLE payment_orders (
    id            BIGSERIAL PRIMARY KEY,
    user_id       BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider      VARCHAR(16) NOT NULL,           -- PAYME
    months        INT         NOT NULL,
    amount_tiyin  BIGINT      NOT NULL,           -- 1 so'm = 100 tiyin
    status        VARCHAR(16) NOT NULL,           -- NEW, PAID, CANCELLED
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    paid_at       TIMESTAMPTZ,
    cancelled_at  TIMESTAMPTZ
);
CREATE INDEX payment_orders_user_idx ON payment_orders (user_id, created_at DESC);

-- Payme Merchant API transactions. Times are milliseconds since 1970, as Payme sends them.
CREATE TABLE payme_transactions (
    id            BIGSERIAL PRIMARY KEY,
    payme_id      VARCHAR(64) NOT NULL UNIQUE,    -- Payme's transaction id
    order_id      BIGINT      NOT NULL REFERENCES payment_orders(id) ON DELETE CASCADE,
    amount_tiyin  BIGINT      NOT NULL,
    payme_time    BIGINT      NOT NULL,           -- when Payme created it
    create_time   BIGINT      NOT NULL,           -- when we created it
    perform_time  BIGINT      NOT NULL DEFAULT 0,
    cancel_time   BIGINT      NOT NULL DEFAULT 0,
    state         INT         NOT NULL,           -- 1 created, 2 paid, -1 cancelled, -2 refunded after payment
    reason        INT
);
CREATE INDEX payme_transactions_order_idx ON payme_transactions (order_id);
CREATE INDEX payme_transactions_time_idx ON payme_transactions (payme_time);
