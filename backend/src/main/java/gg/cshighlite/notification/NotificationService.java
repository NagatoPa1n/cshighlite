package gg.cshighlite.notification;

import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;

/** The bell on the site: "You got an ACE", one line per player and match. */
@Slf4j
@Service
public class NotificationService {

    /** Same as the Telegram message: importing a player's older matches isn't news. */
    private static final Duration NEWS = Duration.ofHours(48);
    private static final int LISTED = 20;

    private final JdbcTemplate db;
    private final TransactionTemplate tx;

    public NotificationService(JdbcTemplate db, PlatformTransactionManager txManager) {
        this.db = db;
        this.tx = new TransactionTemplate(txManager);
        // Called right after another transaction commits, so this needs one of its own.
        this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /** After a match's highlights are saved: a line for each of its players who has some. Never throws. */
    public void momentsFound(Long matchId) {
        try {
            tx.executeWithoutResult(s -> db.update("""
                    INSERT INTO notifications (user_id, match_id)
                    SELECT u.id, m.id
                    FROM matches m JOIN user_matches um ON um.match_id = m.id JOIN users u ON u.id = um.user_id
                    WHERE m.id = ? AND m.status = 'READY' AND COALESCE(m.finished_at, m.created_at) >= ?
                      AND EXISTS (SELECT 1 FROM highlights h
                                  WHERE h.match_id = m.id AND h.steam_id = u.steam_id AND h.type <> 'CUSTOM')
                    ON CONFLICT DO NOTHING""", matchId, Timestamp.from(Instant.now().minus(NEWS))));
        } catch (RuntimeException e) {
            log.warn("Could not save the notifications of match {}: {}", matchId, e.getMessage());
        }
    }

    /** highlightId, label and round are the player's best moment of the match; moments is how many there are. */
    public record Item(long id, long matchId, String mapName, long highlightId, String label, int round, boolean ace,
                       int moments, boolean unread, Instant createdAt) {}

    /** The player's newest notifications, newest first. */
    public List<Item> list(long userId) {
        return db.query("""
                SELECT n.id, n.match_id, m.map_name, h.id AS highlight_id, h.label, h.round, h.type, h.moments,
                       n.id > u.notifications_seen_id AS unread, n.created_at
                FROM notifications n JOIN users u ON u.id = n.user_id JOIN matches m ON m.id = n.match_id
                CROSS JOIN LATERAL (
                    SELECT x.id, x.label, x.round, x.type, count(*) OVER () AS moments FROM highlights x
                    WHERE x.match_id = m.id AND x.steam_id = u.steam_id AND x.type <> 'CUSTOM'
                    ORDER BY x.score DESC, x.id LIMIT 1) h
                WHERE n.user_id = ? ORDER BY n.id DESC LIMIT ?""",
                (r, i) -> new Item(r.getLong("id"), r.getLong("match_id"), r.getString("map_name"),
                        r.getLong("highlight_id"), r.getString("label"), r.getInt("round"), "ACE".equals(r.getString("type")),
                        r.getInt("moments"), r.getBoolean("unread"), r.getTimestamp("created_at").toInstant()),
                userId, LISTED);
    }

    /** The player opened the bell: everything up to this line is no longer new. */
    public void seen(long userId, long upTo) {
        db.update("""
                UPDATE users SET notifications_seen_id = GREATEST(notifications_seen_id,
                    COALESCE((SELECT max(id) FROM notifications WHERE user_id = users.id AND id <= ?), 0))
                WHERE id = ?""", upTo, userId);
    }
}
