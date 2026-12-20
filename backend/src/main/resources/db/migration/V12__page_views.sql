-- Visits to the website, counted on our own server (no outside analytics, no cookies, no IP stored):
-- visitor is a hash of IP + browser that changes every day, enough to count people per day.
CREATE TABLE page_views (
    id         BIGSERIAL PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    day        DATE NOT NULL,           -- Tashkent date
    path       VARCHAR(200) NOT NULL,
    source     VARCHAR(32) NOT NULL,    -- where this visit came from: instagram, google, telegram, direct, ...
    landing    BOOLEAN NOT NULL DEFAULT FALSE, -- first page of a visit
    visitor    VARCHAR(24) NOT NULL,
    user_id    BIGINT
);
CREATE INDEX page_views_day ON page_views (day);
