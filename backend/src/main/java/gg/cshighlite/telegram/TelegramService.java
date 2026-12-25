package gg.cshighlite.telegram;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import gg.cshighlite.config.AppProperties;
import gg.cshighlite.highlight.Highlight;
import gg.cshighlite.highlight.HighlightRepository;
import gg.cshighlite.match.Match;
import gg.cshighlite.match.MatchRepository;
import gg.cshighlite.render.RenderJob;
import gg.cshighlite.render.RenderJobRepository;
import gg.cshighlite.render.RenderService;
import gg.cshighlite.storage.StorageService;
import gg.cshighlite.user.User;
import gg.cshighlite.user.UserRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * @CSHighliteBot: links a player's Telegram chat to their CSHighlite account (a /start link from the
 * site, or opening the Mini App while signed in), sends each finished video to that chat, and tells
 * the player about their best moments once a match has been read.
 */
@Slf4j
@Service
public class TelegramService {

    /** Telegram bots may upload at most 50 MB; the render worker makes a copy under this. */
    static final long MAX_VIDEO_BYTES = 49L * 1024 * 1024;
    /** Best moments are only news for a while: importing a player's older matches sends nothing. */
    static final Duration NEWS = Duration.ofHours(48);
    /** Moments listed in one message; the rest is a number. */
    private static final int LISTED = 3;

    private final AppProperties props;
    private final TelegramClient bot;
    private final UserRepository users;
    private final RenderJobRepository jobs;
    private final MatchRepository matches;
    private final HighlightRepository highlights;
    private final StorageService storage;
    private final TransactionTemplate tx;
    private final ObjectMapper json;
    private final JdbcTemplate db;
    private final RenderProgress progress;
    private final ExecutorService sender = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "telegram-sender");
        t.setDaemon(true);
        return t;
    });

    public TelegramService(AppProperties props, TelegramClient bot, UserRepository users, RenderJobRepository jobs,
                           MatchRepository matches, HighlightRepository highlights, StorageService storage, PlatformTransactionManager txm, ObjectMapper json, JdbcTemplate db,
                           RenderProgress progress) {
        this.props = props;
        this.bot = bot;
        this.users = users;
        this.jobs = jobs;
        this.matches = matches;
        this.highlights = highlights;
        this.storage = storage;
        this.tx = new TransactionTemplate(txm);
        this.json = json;
        this.db = db;
        this.progress = progress;
    }

    public boolean enabled() {
        return props.telegram() != null && props.telegram().enabled();
    }

    public String botUsername() {
        return props.telegram() == null ? null : props.telegram().botUsername();
    }

    private String site() {
        return props.frontendUrl().replaceAll("/+$", "");
    }

    /* ---------- setup ---------- */

    /** Webhook, the Mini App menu button, commands and descriptions: set again at every start. */
    @EventListener(ApplicationReadyEvent.class)
    public void setup() {
        if (!enabled()) return;
        try {
            bot.call("setWebhook", TelegramClient.body(
                    "url", site() + TelegramController.WEBHOOK,
                    "secret_token", secret(),
                    "allowed_updates", List.of("message"),
                    "drop_pending_updates", false));
            bot.call("setChatMenuButton", TelegramClient.body("menu_button", Map.of(
                    "type", "web_app", "text", "CSHighlite", "web_app", Map.of("url", site() + "/matches"))));
            for (String lang : List.of("uz", "ru", "en")) {
                Texts t = Texts.of(lang);
                Map<String, Object> commands = TelegramClient.body("commands", List.of(
                        Map.of("command", "start", "description", t.cmdStart),
                        Map.of("command", "alerts", "description", t.cmdAlerts),
                        Map.of("command", "help", "description", t.cmdHelp)));
                if (!lang.equals("en")) commands.put("language_code", lang);
                bot.call("setMyCommands", commands);
                Map<String, Object> desc = TelegramClient.body("description", t.description);
                Map<String, Object> shortDesc = TelegramClient.body("short_description", t.shortDescription);
                if (!lang.equals("en")) {
                    desc.put("language_code", lang);
                    shortDesc.put("language_code", lang);
                }
                bot.call("setMyDescription", desc);
                bot.call("setMyShortDescription", shortDesc);
            }
            log.info("Telegram bot @{} ready (webhook, Mini App button, commands)", botUsername());
        } catch (RuntimeException e) {
            log.warn("Telegram bot setup failed: {}", e.getMessage());
        }
        setPhoto();
    }

    /**
     * The bot's animated profile picture (resources/telegram/bot-photo.mp4). Sent once per bot and picture:
     * the server remembers what it sent, so a restart doesn't upload it again or undo a picture set by hand later.
     */
    private void setPhoto() {
        try {
            byte[] video;
            try (var in = getClass().getResourceAsStream("/telegram/bot-photo.mp4")) {
                if (in == null) return;
                video = in.readAllBytes();
            }
            String botId = props.telegram().botToken().split(":")[0].trim();
            String wanted = botId + ":" + HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(video));
            if (!db.queryForList("SELECT 1 FROM app_settings WHERE name = 'telegram_photo' AND value = ?", wanted).isEmpty()) return;
            bot.multipart("setMyProfilePhoto",
                    Map.of("photo", "{\"type\":\"animated\",\"animation\":\"attach://logo\",\"main_frame_timestamp\":0}"),
                    Map.of("logo", new TelegramClient.FilePart("logo.mp4", "video/mp4", video)));
            db.update("INSERT INTO app_settings (name, value) VALUES ('telegram_photo', ?) "
                    + "ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value", wanted);
            log.info("Telegram bot got its animated picture");
        } catch (Exception e) {
            log.warn("Telegram bot picture not set: {}", e.getMessage());
        }
    }

    /** The secret Telegram sends back in X-Telegram-Bot-Api-Secret-Token (set, or derived from the token). */
    String secret() {
        String s = props.telegram().webhookSecret();
        if (s != null && !s.isBlank()) return s.replaceAll("[^A-Za-z0-9_-]", "");
        return hex(hmac("webhook".getBytes(StandardCharsets.UTF_8), props.telegram().botToken())).substring(0, 48);
    }

    /* ---------- linking ---------- */

    /** The /start parameter that links this user: "L<id>_<signature>" (letters, digits, _ and - only). */
    public String linkToken(long userId) {
        String sig = Base64.getUrlEncoder().withoutPadding()
                .encodeToString(Arrays.copyOf(hmac(secret().getBytes(StandardCharsets.UTF_8), "link:" + userId), 12));
        return "L" + userId + "_" + sig;
    }

    /** The user id in a link token, or null when it isn't one of ours. */
    Long userFromToken(String token) {
        if (token == null || !token.matches("L\\d{1,18}_[A-Za-z0-9_-]{16}")) return null;
        long id = Long.parseLong(token.substring(1, token.indexOf('_')));
        return MessageDigest.isEqual(linkToken(id).getBytes(StandardCharsets.UTF_8), token.getBytes(StandardCharsets.UTF_8)) ? id : null;
    }

    public String linkUrl(long userId) {
        return "https://t.me/" + botUsername() + "?start=" + linkToken(userId);
    }

    /** Telegram user checked from a Mini App's initData, or null when it isn't signed by our bot. */
    public record TgUser(long id, String username, String lang) {}

    public TgUser verifyInitData(String initData) {
        if (!enabled() || initData == null || initData.isBlank() || initData.length() > 8192) return null;
        Map<String, String> fields = new TreeMap<>();
        String hash = null;
        for (String pair : initData.split("&")) {
            int eq = pair.indexOf('=');
            if (eq <= 0) continue;
            String k = URLDecoder.decode(pair.substring(0, eq), StandardCharsets.UTF_8);
            String v = URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8);
            if (k.equals("hash")) hash = v;
            else fields.put(k, v);
        }
        if (hash == null) return null;
        StringBuilder check = new StringBuilder();
        for (var e : fields.entrySet()) {
            if (!check.isEmpty()) check.append('\n');
            check.append(e.getKey()).append('=').append(e.getValue());
        }
        byte[] key = hmac("WebAppData".getBytes(StandardCharsets.UTF_8), props.telegram().botToken());
        String expected = hex(hmac(key, check.toString()));
        if (!MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8), hash.toLowerCase().getBytes(StandardCharsets.UTF_8))) return null;
        try {
            long authDate = Long.parseLong(fields.getOrDefault("auth_date", "0"));
            if (Instant.now().getEpochSecond() - authDate > 24 * 3600) return null; // older than a day
            JsonNode u = json.readTree(fields.getOrDefault("user", "{}"));
            if (!u.has("id")) return null;
            return new TgUser(u.get("id").asLong(), u.path("username").asText(null), u.path("language_code").asText(null));
        } catch (Exception e) {
            return null;
        }
    }

    /** Links a chat to an account (a chat belongs to one account at a time). Returns the saved user. */
    public User link(long userId, long chatId, String username, String lang) {
        User saved = tx.execute(s -> {
            users.findByTelegramChatId(chatId).filter(other -> !other.getId().equals(userId)).ifPresent(other -> {
                other.setTelegramChatId(null);
                other.setTelegramLinkedAt(null);
                users.saveAndFlush(other);
            });
            User u = users.findById(userId).orElseThrow();
            boolean already = Long.valueOf(chatId).equals(u.getTelegramChatId());
            u.setTelegramChatId(chatId);
            u.setTelegramUsername(username);
            u.setTelegramLang(Texts.lang(lang));
            if (!already) u.setTelegramLinkedAt(Instant.now());
            return users.save(u);
        });
        log.info("Telegram chat linked to user {}", userId);
        return saved;
    }

    public void unlink(long userId) {
        tx.executeWithoutResult(s -> users.findById(userId).ifPresent(u -> {
            u.setTelegramChatId(null);
            u.setTelegramLinkedAt(null);
            users.save(u);
        }));
    }

    /* ---------- updates (messages to the bot) ---------- */

    public void onUpdate(JsonNode update) {
        JsonNode msg = update.path("message");
        if (msg.isMissingNode() || !"private".equals(msg.path("chat").path("type").asText())) return;
        long chatId = msg.path("chat").path("id").asLong();
        JsonNode from = msg.path("from");
        String lang = Texts.lang(from.path("language_code").asText(null));
        String text = msg.path("text").asText("").trim();
        Texts t = Texts.of(lang);
        try {
            if (text.startsWith("/start")) {
                String payload = text.length() > 6 ? text.substring(6).trim() : "";
                Long userId = userFromToken(payload);
                if (userId != null && users.existsById(userId)) {
                    User u = link(userId, chatId, from.path("username").asText(null), lang);
                    send(chatId, t.linked(u.getNickname()), openButton(t.openApp, "/matches"));
                    return;
                }
                Optional<User> me = users.findByTelegramChatId(chatId);
                send(chatId, me.isPresent() ? t.welcomeBack(me.get().getNickname()) : t.welcome, openButton(t.openApp, "/matches"));
                return;
            }
            Optional<User> me = users.findByTelegramChatId(chatId);
            if (me.isPresent() && text.startsWith("/alerts")) {
                send(chatId, toggleHighlights(me.get().getId()) ? t.alertsOn : t.alertsOff, openButton(t.openApp, "/matches"));
                return;
            }
            send(chatId, me.isPresent() ? t.help : t.helpNotLinked, openButton(t.openApp, "/matches"));
        } catch (RuntimeException e) {
            log.warn("Telegram reply failed: {}", e.getMessage());
        }
    }

    private Map<String, Object> openButton(String text, String path) {
        return Map.of("inline_keyboard", List.of(List.of(Map.of("text", text, "web_app", Map.of("url", site() + path)))));
    }

    private void send(long chatId, String text, Map<String, Object> markup) {
        bot.call("sendMessage", TelegramClient.body("chat_id", chatId, "text", text, "reply_markup", markup,
                "link_preview_options", Map.of("is_disabled", true)));
    }

    /* ---------- best moments of a match ---------- */

    private boolean toggleHighlights(long userId) {
        return Boolean.TRUE.equals(tx.execute(s -> {
            User u = users.findById(userId).orElseThrow();
            u.setTelegramHighlights(!u.isTelegramHighlights());
            return users.save(u).isTelegramHighlights();
        }));
    }

    /** After a match's highlights are saved: tell its players about their own, in the background. */
    public void sendHighlightsLater(Long matchId) {
        if (!enabled()) return;
        sender.submit(() -> {
            try {
                sendHighlights(matchId);
            } catch (RuntimeException e) {
                log.warn("Telegram: could not send the highlights of match {}: {}", matchId, e.getMessage());
            }
        });
    }

    private record Moment(long id, int round, String label, boolean ace) {}

    private record News(long userId, long chatId, String lang, String map, List<Moment> moments) {}

    void sendHighlights(Long matchId) {
        List<News> news = tx.execute(s -> {
            Match match = matches.findById(matchId).orElse(null);
            if (match == null || match.getStatus() != Match.Status.READY) return List.<News>of();
            Instant played = match.getFinishedAt() == null ? match.getCreatedAt() : match.getFinishedAt();
            if (played.isBefore(Instant.now().minus(NEWS))) return List.<News>of();
            List<News> out = new ArrayList<>();
            for (User u : match.getUsers()) {
                if (u.getTelegramChatId() == null || u.getSteamId() == null || !u.isTelegramHighlights()) continue;
                List<Moment> own = highlights.findByMatchIdAndSteamIdOrderByScoreDesc(matchId, u.getSteamId()).stream()
                        .filter(h -> h.getType() != Highlight.Type.CUSTOM) // cut by the player, not found by us
                        .map(h -> new Moment(h.getId(), h.getRound(), h.getLabel(), h.getType() == Highlight.Type.ACE))
                        .toList();
                if (!own.isEmpty()) out.add(new News(u.getId(), u.getTelegramChatId(), u.getTelegramLang(), mapName(match.getMapName()), own));
            }
            return out;
        });
        for (News n : news) {
            // Noted first, so a match that is read twice at the same time still gives one message.
            if (db.update("INSERT INTO highlight_notices (user_id, match_id) VALUES (?, ?) ON CONFLICT DO NOTHING", n.userId(), matchId) == 0) continue;
            Texts t = Texts.of(n.lang());
            Moment best = n.moments().get(0);
            StringBuilder text = new StringBuilder(best.ace() ? t.gotAce(n.map()) : t.gotMoment(best.label(), n.map())).append("\n");
            n.moments().stream().limit(LISTED).forEach(m -> text.append("\n• ").append(t.moment(m.round(), m.label())));
            if (n.moments().size() > LISTED) text.append("\n").append(t.more(n.moments().size() - LISTED));
            try {
                send(n.chatId(), text.toString(), openButton(t.makeVideo, "/matches/" + matchId + "?pick=" + best.id()));
                log.info("Telegram: told user {} about {} moments of match {}", n.userId(), n.moments().size(), matchId);
            } catch (RuntimeException e) {
                db.update("DELETE FROM highlight_notices WHERE user_id = ? AND match_id = ?", n.userId(), matchId);
                log.warn("Telegram: could not tell user {} about match {}: {}", n.userId(), matchId, e.getMessage());
            }
        }
    }

    /** "de_mirage" -> "Mirage", "de_dust2" -> "Dust2"; empty when the map isn't known. */
    static String mapName(String map) {
        if (map == null || map.isBlank()) return "";
        String s = map.trim().replaceFirst("^(de|cs|ar)_", "");
        return s.isEmpty() ? "" : Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }

    /* ---------- finished videos ---------- */

    /** After a render is saved as done: send it to the player's chat, in the background. */
    public void sendRenderLater(UUID jobId) {
        if (!enabled()) return;
        sender.submit(() -> {
            boolean sent = false;
            try {
                sendRender(jobId);
                sent = true;
            } catch (RuntimeException e) {
                log.warn("Telegram: could not send render {}: {}", jobId, e.getMessage());
            }
            progress.videoSent(jobId, sent);
        });
    }

    private record Delivery(long chatId, String lang, String title, boolean vertical) {}

    void sendRender(UUID jobId) {
        Delivery d = tx.execute(s -> {
            RenderJob job = jobs.findById(jobId).orElse(null);
            if (job == null || job.getStatus() != RenderJob.Status.DONE) return null;
            User u = job.getUser();
            if (u.getTelegramChatId() == null) return null;
            boolean vertical = job.getOptionsJson() != null && job.getOptionsJson().contains("\"9:16\"");
            return new Delivery(u.getTelegramChatId(), u.getTelegramLang(), job.getTitle(), vertical);
        });
        if (d == null) return;
        Texts t = Texts.of(d.lang());
        String caption = t.videoReady(d.title() == null || d.title().isBlank() ? "CSHighlite" : d.title());
        Map<String, Object> markup = openButton(t.makeAnother, "/matches");
        byte[] video = null;
        try {
            video = storage.download(RenderService.telegramKey(jobId));
        } catch (RuntimeException e) {
            log.info("Telegram: no Telegram copy for render {} ({}), sending a link", jobId, e.getMessage());
        }
        if (video != null && video.length > 0 && video.length <= MAX_VIDEO_BYTES) {
            try {
                bot.multipart("sendVideo", new LinkedHashMap<>(Map.of(
                                "chat_id", String.valueOf(d.chatId()),
                                "caption", caption,
                                "supports_streaming", "true",
                                "width", d.vertical() ? "1080" : "1920",
                                "height", d.vertical() ? "1920" : "1080",
                                "reply_markup", json.writeValueAsString(markup))),
                        Map.of("video", new TelegramClient.FilePart("cshighlite.mp4", "video/mp4", video)));
                log.info("Telegram: render {} sent ({} MB)", jobId, video.length / 1_000_000);
                try {
                    storage.delete(RenderService.telegramKey(jobId)); // Telegram keeps its own copy
                } catch (RuntimeException ignored) {
                    // left for later cleanup
                }
                return;
            } catch (Exception e) {
                log.warn("Telegram: sending the video of render {} failed ({}), sending a link", jobId, e.getMessage());
            }
        }
        send(d.chatId(), t.videoReadyLink(d.title() == null ? "CSHighlite" : d.title()),
                Map.of("inline_keyboard", List.of(List.of(Map.of("text", t.watch, "web_app", Map.of("url", site() + "/renders/" + jobId))))));
    }

    /* ---------- helpers ---------- */

    private static byte[] hmac(byte[] key, String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static String hex(byte[] b) {
        return HexFormat.of().formatHex(b);
    }
}
