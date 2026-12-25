-- The bell on the site: one line per player and match with best moments. What it says (label, round, how
-- many) is read from the match's highlights, so it stays right after a re-scan.
CREATE TABLE notifications (
    id         BIGSERIAL PRIMARY KEY,
    user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    match_id   BIGINT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, match_id)
);

-- The newest line the player has seen; newer ones count as new.
ALTER TABLE users ADD COLUMN notifications_seen_id BIGINT NOT NULL DEFAULT 0;

-- Matches that were read before the bell worked: listed, but not as new.
INSERT INTO notifications (user_id, match_id, created_at)
SELECT um.user_id, um.match_id, COALESCE(m.finished_at, m.created_at) AS at
FROM user_matches um JOIN matches m ON m.id = um.match_id
WHERE m.status = 'READY'
ORDER BY at;

UPDATE users u SET notifications_seen_id =
    COALESCE((SELECT max(n.id) FROM notifications n WHERE n.user_id = u.id), 0);
