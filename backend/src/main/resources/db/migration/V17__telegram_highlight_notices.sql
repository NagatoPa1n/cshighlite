-- "You got an ACE" messages from the Telegram bot: at most one per player and match.
ALTER TABLE users ADD COLUMN telegram_highlights BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE highlight_notices (
    user_id  BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    match_id BIGINT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    sent_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, match_id)
);

-- Matches that were read before this existed: reading them again must not send a message.
INSERT INTO highlight_notices (user_id, match_id)
SELECT um.user_id, um.match_id FROM user_matches um JOIN matches m ON m.id = um.match_id WHERE m.status = 'READY';
