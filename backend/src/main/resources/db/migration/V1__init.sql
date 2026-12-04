CREATE TABLE users (
    id              BIGSERIAL PRIMARY KEY,
    faceit_id       VARCHAR(64)  NOT NULL UNIQUE,
    nickname        VARCHAR(64)  NOT NULL,
    steam_id        VARCHAR(32),
    avatar_url      TEXT,
    plan            VARCHAR(16)  NOT NULL DEFAULT 'FREE',
    auto_import     BOOLEAN      NOT NULL DEFAULT TRUE,
    last_synced_at  TIMESTAMPTZ,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE matches (
    id               BIGSERIAL PRIMARY KEY,
    faceit_match_id  VARCHAR(80) NOT NULL UNIQUE,
    map_name         VARCHAR(40),
    score1           INT,
    score2           INT,
    finished_at      TIMESTAMPTZ,
    demo_key         TEXT,
    status           VARCHAR(16) NOT NULL,
    error            TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE user_matches (
    user_id   BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    match_id  BIGINT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, match_id)
);

CREATE TABLE highlights (
    id           BIGSERIAL PRIMARY KEY,
    match_id     BIGINT      NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    steam_id     VARCHAR(32) NOT NULL,
    player_name  VARCHAR(64),
    round        INT         NOT NULL,
    start_tick   INT         NOT NULL,
    end_tick     INT         NOT NULL,
    type         VARCHAR(16) NOT NULL,
    label        VARCHAR(64) NOT NULL,
    title        VARCHAR(120) NOT NULL,
    detail       VARCHAR(200),
    score        INT         NOT NULL,
    kill_count   INT         NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_highlights_match ON highlights(match_id);
CREATE INDEX idx_highlights_steam ON highlights(steam_id);

CREATE TABLE render_jobs (
    id             UUID PRIMARY KEY,
    user_id        BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind           VARCHAR(16) NOT NULL,
    status         VARCHAR(16) NOT NULL,
    progress       INT         NOT NULL DEFAULT 0,
    title          VARCHAR(120),
    highlight_ids  TEXT        NOT NULL,
    options_json   TEXT,
    video_key      TEXT,
    thumbnail_key  TEXT,
    error          TEXT,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_render_jobs_user ON render_jobs(user_id, created_at DESC);
