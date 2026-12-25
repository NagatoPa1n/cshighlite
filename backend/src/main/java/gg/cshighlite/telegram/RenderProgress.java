package gg.cshighlite.telegram;

import gg.cshighlite.config.AppProperties;
import gg.cshighlite.render.RenderJob;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The progress bar in the player's Telegram chat: one silent message per video that the bot keeps editing
 * ("🟧🟧🟧⬜⬜… 30%"), and takes away once the video itself is in the chat. Everything here runs on one
 * background thread, in order, so a late percent can never come after the end.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class RenderProgress {

    /** The worker reports every percent; Telegram allows about one change per second in a chat. */
    private static final long EVERY_MS = 3_000;
    /** The upload links of a job last this long: older unfinished jobs are lost, not waiting. */
    private static final String ALIVE = "j.created_at > now() - interval '12 hours'";
    private static final Pattern RETRY_AFTER = Pattern.compile("retry after (\\d+)");

    private final AppProperties props;
    private final TelegramClient bot;
    private final JdbcTemplate db;
    private final ScheduledExecutorService worker = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "telegram-progress");
        t.setDaemon(true);
        return t;
    });
    private final Set<UUID> planned = ConcurrentHashMap.newKeySet();
    private final Map<UUID, Long> lastEdit = new ConcurrentHashMap<>();
    private volatile long quietUntil;

    private boolean enabled() {
        return props.telegram() != null && props.telegram().enabled();
    }

    /** A job was added or its state changed (call after it's saved): show that soon, at most every few seconds. */
    public void updateLater(UUID jobId) {
        if (!enabled() || !planned.add(jobId)) return; // already planned: that run reads the newest state
        long now = System.currentTimeMillis();
        long at = Math.max(quietUntil, lastEdit.getOrDefault(jobId, 0L) + EVERY_MS);
        worker.schedule(() -> {
            planned.remove(jobId);
            quietly(jobId, () -> update(jobId));
        }, Math.max(0, at - now), TimeUnit.MILLISECONDS);
    }

    /** The video is in the chat (or couldn't be sent there): the bar goes, or becomes a link to the video. */
    public void videoSent(UUID jobId, boolean sent) {
        if (!enabled()) return;
        worker.execute(() -> {
            quietly(jobId, () -> {
                Job j = load(jobId);
                Shown m = shown(jobId);
                if (j == null || m == null || m.messageId() == 0) return;
                Texts t = Texts.of(j.lang());
                if (sent) delete(m);
                else edit(m, t.videoReadyLink(name(j)), button(t.watch, "/renders/" + jobId));
            });
            forget(jobId);
            quietly(jobId, this::updateWaiting);
        });
    }

    /** The render failed: the bar goes and a normal message (with a sound) says so. */
    public void failed(UUID jobId) {
        if (!enabled()) return;
        worker.execute(() -> {
            quietly(jobId, () -> {
                Shown m = shown(jobId);
                if (m != null && m.messageId() != 0) delete(m);
            });
            quietly(jobId, () -> {
                Job j = load(jobId);
                if (j == null || j.chatId() == null) return;
                Texts t = Texts.of(j.lang());
                bot.call("sendMessage", TelegramClient.body("chat_id", j.chatId(), "text", t.renderFailed(name(j)),
                        "reply_markup", button(t.tryAgain, j.matchId() == null ? "/fragmovie"
                                : "/matches/" + j.matchId() + "?pick=" + j.highlightId())));
            });
            forget(jobId);
            quietly(jobId, this::updateWaiting);
        });
    }

    /* ---------- on the background thread ---------- */

    private record Job(RenderJob.Status status, int progress, String title, Long chatId, String lang,
                       Long matchId, Long highlightId, String label, String map) {}

    private record Shown(long chatId, long messageId) {}

    private void update(UUID jobId) {
        long wait = quietUntil - System.currentTimeMillis();
        if (wait > 0) { // Telegram asked for a pause after this was planned
            updateLater(jobId);
            return;
        }
        Job j = load(jobId);
        if (j == null || j.status() == RenderJob.Status.FAILED) return;
        Shown m = shown(jobId);
        if (m == null) {
            if (j.chatId() == null || j.status() == RenderJob.Status.DONE) return;
            // Several videos at once: one bar at a time, the others get theirs when their turn comes.
            if (j.status() == RenderJob.Status.QUEUED && hasOtherBar(jobId, j.chatId())) return;
            long id = 0;
            try {
                id = bot.call("sendMessage", TelegramClient.body("chat_id", j.chatId(), "text", text(jobId, j),
                        "disable_notification", true, "reply_markup", button(Texts.of(j.lang()).openOnSite, "/renders/" + jobId)))
                        .path("message_id").asLong();
            } catch (RuntimeException e) {
                if (!gone(e)) throw e;
            }
            db.update("INSERT INTO telegram_progress (job_id, chat_id, message_id) VALUES (?, ?, ?) ON CONFLICT (job_id) DO NOTHING",
                    jobId, j.chatId(), id);
        } else if (m.messageId() != 0) {
            try {
                edit(m, text(jobId, j), button(Texts.of(j.lang()).openOnSite, "/renders/" + jobId));
            } catch (RuntimeException e) {
                if (!gone(e)) throw e;
                db.update("UPDATE telegram_progress SET message_id = 0 WHERE job_id = ?", jobId);
            }
        }
        lastEdit.put(jobId, System.currentTimeMillis());
    }

    /** A place in the queue got free: the waiting bars move up, and a player's next video gets its bar. */
    private void updateWaiting() {
        db.queryForList("SELECT j.id FROM render_jobs j JOIN users u ON u.id = j.user_id WHERE j.status = 'QUEUED' AND "
                + ALIVE + " AND u.telegram_chat_id IS NOT NULL ORDER BY j.created_at LIMIT 50", UUID.class).forEach(this::updateLater);
    }

    private String text(UUID jobId, Job j) {
        Texts t = Texts.of(j.lang());
        int percent = j.status() == RenderJob.Status.QUEUED ? 0 : Math.max(0, Math.min(100, j.progress()));
        int full = percent / 10;
        String stage = switch (j.status()) {
            case QUEUED -> {
                int ahead = ahead(jobId);
                yield ahead == 0 ? t.queued : t.queuedAt(ahead + 1);
            }
            case RECORDING -> t.recording;
            case ENCODING -> t.encoding;
            default -> t.sending;
        };
        return "🎬 " + name(j) + "\n\n" + "🟧".repeat(full) + "⬜".repeat(10 - full) + "\n" + percent + "% · " + stage;
    }

    /** "ACE + SMOKE · Mirage" for a clip, the title for a Highlite Reel. */
    private static String name(Job j) {
        if (j.label() != null) {
            String map = TelegramService.mapName(j.map());
            return map.isEmpty() ? j.label() : j.label() + " · " + map;
        }
        return j.title() == null || j.title().isBlank() ? "CSHighlite" : j.title();
    }

    private Job load(UUID jobId) {
        List<Job> found = db.query("""
                SELECT j.status, j.progress, j.title, u.telegram_chat_id, u.telegram_lang, m.id AS match_id, h.id AS highlight_id, h.label, m.map_name
                FROM render_jobs j JOIN users u ON u.id = j.user_id
                LEFT JOIN highlights h ON j.kind = 'CLIP' AND j.highlight_ids = h.id::text
                LEFT JOIN matches m ON m.id = h.match_id
                WHERE j.id = ?""",
                (r, i) -> new Job(RenderJob.Status.valueOf(r.getString("status")), r.getInt("progress"), r.getString("title"),
                        r.getObject("telegram_chat_id", Long.class), r.getString("telegram_lang"), r.getObject("match_id", Long.class),
                        r.getObject("highlight_id", Long.class), r.getString("label"), r.getString("map_name")), jobId);
        return found.isEmpty() ? null : found.get(0);
    }

    private Shown shown(UUID jobId) {
        List<Shown> found = db.query("SELECT chat_id, message_id FROM telegram_progress WHERE job_id = ?",
                (r, i) -> new Shown(r.getLong(1), r.getLong(2)), jobId);
        return found.isEmpty() ? null : found.get(0);
    }

    private boolean hasOtherBar(UUID jobId, long chatId) {
        return !db.queryForList("SELECT 1 FROM telegram_progress p JOIN render_jobs j ON j.id = p.job_id WHERE p.chat_id = ? AND p.job_id <> ? "
                + "AND j.status NOT IN ('DONE', 'FAILED') AND " + ALIVE, chatId, jobId).isEmpty();
    }

    private int ahead(UUID jobId) {
        Integer n = db.queryForObject("SELECT count(*) FROM render_jobs j WHERE j.status NOT IN ('DONE', 'FAILED') AND " + ALIVE
                + " AND j.created_at < (SELECT created_at FROM render_jobs WHERE id = ?)", Integer.class, jobId);
        return n == null ? 0 : n;
    }

    private void edit(Shown m, String text, Map<String, Object> markup) {
        try {
            bot.call("editMessageText", TelegramClient.body("chat_id", m.chatId(), "message_id", m.messageId(), "text", text,
                    "reply_markup", markup, "link_preview_options", Map.of("is_disabled", true)));
        } catch (RuntimeException e) {
            if (!String.valueOf(e.getMessage()).contains("not modified")) throw e;
        }
    }

    private void delete(Shown m) {
        bot.call("deleteMessage", TelegramClient.body("chat_id", m.chatId(), "message_id", m.messageId()));
    }

    private void forget(UUID jobId) {
        lastEdit.remove(jobId);
        quietly(jobId, () -> db.update("DELETE FROM telegram_progress WHERE job_id = ?", jobId));
    }

    private Map<String, Object> button(String text, String path) {
        String site = props.frontendUrl().replaceAll("/+$", "");
        return Map.of("inline_keyboard", List.of(List.of(Map.of("text", text, "web_app", Map.of("url", site + path)))));
    }

    /** The player blocked the bot or deleted the message: no point in trying again. */
    private static boolean gone(RuntimeException e) {
        String m = String.valueOf(e.getMessage());
        return m.contains("Forbidden") || m.contains("chat not found") || m.contains("message to edit not found")
                || m.contains("message can't be edited");
    }

    /** The bar is an extra: nothing that goes wrong with it may stop the thread or reach the render. */
    private void quietly(UUID jobId, Runnable work) {
        try {
            work.run();
        } catch (RuntimeException e) {
            Matcher m = RETRY_AFTER.matcher(String.valueOf(e.getMessage()));
            if (m.find()) quietUntil = System.currentTimeMillis() + Long.parseLong(m.group(1)) * 1000L + 500;
            log.warn("Telegram: progress of render {}: {}", jobId, e.getMessage());
        }
    }
}
