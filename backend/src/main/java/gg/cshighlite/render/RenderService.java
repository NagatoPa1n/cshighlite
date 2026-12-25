package gg.cshighlite.render;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import gg.cshighlite.config.AppProperties;
import gg.cshighlite.config.RabbitConfig;
import gg.cshighlite.highlight.Highlight;
import gg.cshighlite.highlight.HighlightRepository;
import gg.cshighlite.match.Match;
import gg.cshighlite.match.MatchImportService;
import gg.cshighlite.match.MatchRepository;
import gg.cshighlite.render.RenderMessages.RenderEvent;
import gg.cshighlite.render.RenderMessages.LinksRequest;
import gg.cshighlite.render.RenderMessages.Outro;
import gg.cshighlite.render.RenderMessages.RenderLinks;
import gg.cshighlite.render.RenderMessages.RenderJobMessage;
import gg.cshighlite.render.RenderMessages.Segment;
import gg.cshighlite.render.RenderMessages.VoiceLine;
import gg.cshighlite.replay.ReplayStore;
import gg.cshighlite.storage.StorageService;
import gg.cshighlite.user.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class RenderService {

    private static final int MAX_FRAGMOVIE_CLIPS = 10;
    /**
     * How long a job may wait for the render PC (it can be off for days): its demo and upload links work this
     * long. 7 days is the most that signed storage links allow. RenderProgress uses the same number.
     */
    private static final Duration LINKS_LAST = Duration.ofDays(7);

    private final RenderJobRepository jobs;
    private final HighlightRepository highlights;
    private final MatchRepository matches;
    private final MatchImportService importer;
    private final StorageService storage;
    private final RabbitTemplate rabbit;
    private final SseHub sse;
    private final AppProperties props;
    private final ObjectMapper json;
    private final ReplayStore replays;
    private final gg.cshighlite.telegram.TelegramService telegram;
    private final gg.cshighlite.telegram.RenderProgress telegramProgress;

    /** One render job per highlight. */
    @Transactional
    public List<RenderJob> createClips(User user, List<Long> highlightIds, JsonNode options) {
        if (highlightIds == null || highlightIds.isEmpty()) {
            throw bad("Pick at least one highlight");
        }
        checkDailyLimit(user, highlightIds.size());
        List<Highlight> list = loadOwned(user, highlightIds);
        checkCamera(list, options);
        List<RenderJob> created = new ArrayList<>();
        for (Highlight h : list) {
            RenderJob job = newJob(user, RenderJob.Kind.CLIP, h.getTitle(), List.of(h), options);
            created.add(job);
        }
        return created;
    }

    /** One video made of several highlights, in the given order. */
    @Transactional
    public RenderJob createFragmovie(User user, List<Long> highlightIds, String title, JsonNode options) {
        if (props.limits().fragmovieProOnly() && user.getPlan() != User.Plan.PRO) {
            throw new ResponseStatusException(HttpStatus.PAYMENT_REQUIRED, "Highlite Reels are a Pro feature");
        }
        if (highlightIds == null || highlightIds.size() < 2) {
            throw bad("A Highlite Reel needs at least 2 highlights");
        }
        if (highlightIds.size() > MAX_FRAGMOVIE_CLIPS) {
            throw bad("A Highlite Reel can have at most " + MAX_FRAGMOVIE_CLIPS + " highlights");
        }
        checkDailyLimit(user, 1);
        List<Highlight> list = loadOwned(user, highlightIds);
        checkCamera(list, options);
        String name = (title == null || title.isBlank()) ? "My Highlite Reel" : title.trim();
        return newJob(user, RenderJob.Kind.FRAGMOVIE, name, list, options);
    }

    public RenderJob get(User user, UUID id) {
        RenderJob job = jobs.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (!job.getUser().getId().equals(user.getId()) || job.getDeletedAt() != null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return job;
    }

    /**
     * Deletes one of the user's videos: the MP4 and thumbnail are removed from storage and the job
     * is hidden everywhere. The row stays (marked deleted) so it still counts toward the daily limit.
     * Not while it's still rendering, because the worker would upload the video afterwards.
     */
    @Transactional
    public void delete(User user, UUID id) {
        RenderJob job = get(user, id);
        if (job.getStatus() != RenderJob.Status.DONE && job.getStatus() != RenderJob.Status.FAILED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "This video is still rendering. Delete it once it's done.");
        }
        for (String key : new String[]{job.getVideoKey(), job.getThumbnailKey()}) {
            if (key == null) continue;
            try {
                storage.delete(key);
            } catch (Exception e) {
                // The job is still removed; a leftover file only takes space.
                log.warn("Could not delete {} from storage: {}", key, e.getMessage());
            }
        }
        job.setVideoKey(null);
        job.setThumbnailKey(null);
        job.setDeletedAt(Instant.now());
        job.setUpdatedAt(Instant.now());
        jobs.save(job);
        log.info("User {} deleted render {}", user.getId(), id);
    }

    /** Progress updates from render workers. */
    @RabbitListener(queues = RabbitConfig.RENDER_EVENTS)
    @Transactional
    public void onEvent(RenderEvent event) {
        RenderJob job = jobs.findById(event.jobId()).orElse(null);
        if (job == null) {
            log.warn("Event for unknown render job {}", event.jobId());
            return;
        }
        final RenderJob.Status status;
        try {
            status = RenderJob.Status.valueOf(event.status());
        } catch (IllegalArgumentException | NullPointerException e) {
            log.warn("Unknown render status {}", event.status());
            return;
        }
        boolean failedNow = status == RenderJob.Status.FAILED && job.getStatus() != RenderJob.Status.FAILED;
        job.setStatus(status);
        job.setProgress(Math.max(0, Math.min(100, event.progress())));
        job.setUpdatedAt(Instant.now());
        if (status == RenderJob.Status.DONE) {
            job.setProgress(100);
            job.setError(null); // a finished video whose upload failed first can still arrive later
            job.setVideoKey(videoKey(job.getId()));
            job.setThumbnailKey(thumbnailKey(job.getId()));
        }
        // The progress bar, then the finished video, in the player's Telegram chat, once saved (runs in the background).
        UUID id = job.getId();
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                if (failedNow) telegramProgress.failed(id);
                else if (status != RenderJob.Status.FAILED) telegramProgress.updateLater(id);
                if (status == RenderJob.Status.DONE) telegram.sendRenderLater(id);
            }
        });
        if (status == RenderJob.Status.FAILED) {
            job.setError(event.error() == null ? "Render failed" : event.error());
        }
        boolean finished = status == RenderJob.Status.DONE || status == RenderJob.Status.FAILED;
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("status", status.name());
        payload.put("progress", job.getProgress());
        if (job.getError() != null) payload.put("error", job.getError());
        sse.publish(job.getId(), payload, finished);
    }

    /** New storage links for a job, for a render worker whose links ran out. Never throws: that would ask again forever. */
    @RabbitListener(queues = RabbitConfig.RENDER_LINKS)
    @Transactional(readOnly = true)
    public RenderLinks onLinksRequest(LinksRequest req) {
        try {
            RenderJob job = req.jobId() == null ? null : jobs.findById(req.jobId()).orElse(null);
            if (job == null || job.getDeletedAt() != null) return new RenderLinks(true, null, null, null, null, null);
            Map<Long, String> demos = new HashMap<>();
            for (Highlight h : highlights.findAllById(job.highlightIdList())) {
                Match m = h.getMatch();
                if (m.getDemoKey() != null) demos.put(m.getId(), storage.internalGetUrl(m.getDemoKey(), LINKS_LAST));
            }
            return new RenderLinks(false, job.getStatus().name(),
                    storage.internalPutUrl(videoKey(job.getId()), LINKS_LAST),
                    storage.internalPutUrl(thumbnailKey(job.getId()), LINKS_LAST),
                    job.getUser().getTelegramChatId() != null && telegram.enabled()
                            ? storage.internalPutUrl(telegramKey(job.getId()), LINKS_LAST) : null, demos);
        } catch (RuntimeException e) {
            log.warn("New links for render {} failed: {}", req.jobId(), e.getMessage());
            return new RenderLinks(false, null, null, null, null, null);
        }
    }

    public String videoUrl(RenderJob job) {
        return job.getVideoKey() == null ? null : storage.publicGetUrl(job.getVideoKey(), Duration.ofHours(6));
    }

    /** Same video, but the browser saves it as "<title>.mp4" instead of playing it. */
    public String downloadUrl(RenderJob job) {
        if (job.getVideoKey() == null) return null;
        String title = job.getTitle() == null || job.getTitle().isBlank() ? "cshighlite-clip" : job.getTitle().trim();
        return storage.publicDownloadUrl(job.getVideoKey(), Duration.ofHours(6), title + ".mp4");
    }

    public String thumbnailUrl(RenderJob job) {
        return job.getThumbnailKey() == null ? null : storage.publicGetUrl(job.getThumbnailKey(), Duration.ofHours(6));
    }

    // --- helpers ---

    /**
     * The enemy cameras need the victims' names, which highlights found before they were stored
     * don't have. Say so instead of quietly rendering the player's POV.
     */
    private void checkCamera(List<Highlight> list, JsonNode options) {
        String camera = options == null ? "pov" : options.path("camera").asText("pov");
        if (!"enemy".equals(camera) && !"killcam".equals(camera) && !"replays".equals(camera)) return;
        // Highlights without kills (e.g. a clutch won on the bomb) have no victims and use the player's POV.
        List<Highlight> missing = list.stream().filter(h -> h.getKillCount() > 0 && h.getKillVictims() == null).toList();
        if (missing.isEmpty()) return;
        // Re-scan their matches now (does nothing if one is already being scanned). The re-scan keeps
        // the highlight ids, so the same selection works once it's done.
        boolean started = false;
        for (Long matchId : missing.stream().map(h -> h.getMatch().getId()).distinct().toList()) {
            started |= importer.reparse(matchId);
        }
        boolean scanning = started || missing.stream().anyMatch(h -> h.getMatch().getStatus() == Match.Status.PARSING);
        throw new ResponseStatusException(HttpStatus.CONFLICT, scanning
                ? "This match is being updated for Enemy POV. It takes about a minute: press Render again then."
                : "Enemy POV isn't available for this match because its demo is no longer stored. Pick My POV.");
    }

    /** End screen: the player's FACEIT level and ELO, then the CSHighlite ad. Null = no end screen. */
    private Outro outro(User user, RenderJob.Kind kind, String title, List<Highlight> list, JsonNode options) {
        if (props.render() == null || props.render().outroSeconds() <= 0) return null;
        boolean wantsHidden = options != null && options.path("hideOutro").asBoolean(false);
        if (wantsHidden && user.getPlan() == User.Plan.PRO && props.render().proCanHideOutro()) {
            return null;
        }
        String clipLine;
        if (kind == RenderJob.Kind.FRAGMOVIE || list.isEmpty()) {
            clipLine = title;
        } else {
            Highlight h = list.get(0);
            clipLine = h.getLabel() + " · " + prettyMap(h.getMatch().getMapName()) + " · Round " + h.getRound();
        }
        return new Outro(props.render().outroSeconds(), user.getNickname(), user.getFaceitLevel(),
                user.getFaceitElo(), levelColor(user.getFaceitLevel()), clipLine,
                props.render().siteUrl(), "#FF5A00");
    }

    /** Same colors as the end screen design: gray 1, green 2-3, yellow 4-7, orange 8-9, red 10. */
    static String levelColor(Integer level) {
        if (level == null) return "#D9D9D9";
        if (level >= 10) return "#FE3A1F";
        if (level >= 8) return "#FF7A1A";
        if (level >= 4) return "#FFC800";
        if (level >= 2) return "#3BD45F";
        return "#D9D9D9";
    }

    /** "de_mirage" -> "Mirage". */
    static String prettyMap(String map) {
        if (map == null || map.isBlank()) return "Unknown map";
        String m = map.startsWith("de_") ? map.substring(3) : map;
        return Character.toUpperCase(m.charAt(0)) + m.substring(1);
    }

    private RenderJob newJob(User user, RenderJob.Kind kind, String title, List<Highlight> list, JsonNode options) {
        RenderJob job = new RenderJob();
        job.setUser(user);
        job.setKind(kind);
        job.setTitle(title);
        job.setHighlightIds(list.stream().map(h -> h.getId().toString()).collect(Collectors.joining(",")));
        job.setOptionsJson(writeJson(options));
        jobs.save(job);

        List<Segment> segments = new ArrayList<>();
        Map<Long, JsonNode> replayCache = new HashMap<>();
        for (Highlight h : list) {
            Match m = h.getMatch();
            segments.add(new Segment(h.getId(), m.getId(),
                    storage.internalGetUrl(m.getDemoKey(), LINKS_LAST),
                    m.getMapName(), h.getSteamId(), h.getPlayerName(), slots(h.getVoiceSlots()),
                    h.getRound(), h.getStartTick(), h.getEndTick(),
                    h.getLabel(),
                    h.getClipParts() == null ? null
                            : h.parts().stream().map(p -> List.of(p[0], p[1])).toList(),
                    h.getKillTicks() == null ? null : h.killTickList(),
                    h.getKillVictims() == null ? null : h.killVictimList(),
                    voiceLines(m, h, replayCache)));
        }
        RenderJobMessage msg = new RenderJobMessage(job.getId(), kind.name(), title, options, segments,
                storage.internalPutUrl(videoKey(job.getId()), LINKS_LAST),
                storage.internalPutUrl(thumbnailKey(job.getId()), LINKS_LAST),
                outro(user, kind, title, list, options),
                user.getTelegramChatId() != null && telegram.enabled()
                        ? storage.internalPutUrl(telegramKey(job.getId()), LINKS_LAST) : null);

        // Send to the workers only once the job is saved.
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                rabbit.convertAndSend(RabbitConfig.RENDER_JOBS, msg);
                telegramProgress.updateLater(job.getId());
            }
        });
        return job;
    }

    /**
     * Who talked when during a highlight (plus a second either side), from the match's 2D replay.
     * Null when the match has no replay or it was made before voice was recorded: the worker then
     * writes subtitles without names.
     */
    private List<VoiceLine> voiceLines(Match m, Highlight h, Map<Long, JsonNode> cache) {
        if (m.getReplayKey() == null) return null;
        JsonNode replay = cache.computeIfAbsent(m.getId(), id -> {
            try {
                return replays.load(m.getReplayKey());
            } catch (Exception e) {
                log.warn("Match {}: could not read the 2D replay for subtitles: {}", id, e.getMessage());
                return null;
            }
        });
        if (replay == null) return null;
        int tickRate = Math.max(1, replay.path("tickRate").asInt(64));
        int from = h.getStartTick() - tickRate;
        int to = h.getEndTick() + tickRate;
        for (JsonNode round : replay.path("rounds")) {
            if (round.path("n").asInt() != h.getRound()) continue;
            if (!round.has("voice")) return null;
            Map<Integer, String> teams = new HashMap<>();
            for (JsonNode rp : round.path("players")) teams.put(rp.path("p").asInt(), rp.path("team").asText());
            JsonNode players = replay.path("players");
            List<VoiceLine> out = new ArrayList<>();
            for (JsonNode v : round.path("voice")) {
                int start = v.path("start").asInt();
                int end = v.path("end").asInt();
                if (end < from || start > to) continue;
                int p = v.path("p").asInt(-1);
                String name = p >= 0 && p < players.size() ? players.get(p).path("name").asText() : "";
                out.add(new VoiceLine(name, teams.getOrDefault(p, ""), start, end));
            }
            return out;
        }
        return null;
    }

    /** Loads highlights in the requested order and checks they come from the user's own matches. */
    private List<Highlight> loadOwned(User user, List<Long> ids) {
        Map<Long, Highlight> found = highlights.findAllById(ids).stream()
                .collect(Collectors.toMap(Highlight::getId, h -> h));
        List<Highlight> ordered = new ArrayList<>();
        for (Long id : ids) {
            Highlight h = found.get(id);
            if (h == null) throw bad("Unknown highlight " + id);
            Match m = h.getMatch();
            if (!matches.isLinked(user.getId(), m.getId())) throw bad("Unknown highlight " + id);
            if (m.getDemoKey() == null) throw bad("The demo for highlight " + id + " is not available");
            ordered.add(h);
        }
        return ordered;
    }

    private void checkDailyLimit(User user, int adding) {
        if (user.getPlan() == User.Plan.PRO) return;
        if (props.limits().freeRendersPerDay() <= 0) return; // 0 = no limit
        Instant startOfDay = LocalDate.now(ZoneOffset.UTC).atStartOfDay().toInstant(ZoneOffset.UTC);
        long today = jobs.countByUserIdAndCreatedAtAfter(user.getId(), startOfDay);
        if (today + adding > props.limits().freeRendersPerDay()) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "Free plan: " + props.limits().freeRendersPerDay() + " renders per day");
        }
    }

    private String writeJson(JsonNode node) {
        if (node == null) return null;
        try {
            return json.writeValueAsString(node);
        } catch (JsonProcessingException e) {
            throw bad("Invalid options");
        }
    }

    private static List<Integer> slots(String csv) {
        if (csv == null || csv.isBlank()) return null;
        return Arrays.stream(csv.split(",")).map(String::trim).map(Integer::valueOf).toList();
    }

    private static String videoKey(UUID id) { return "videos/" + id + ".mp4"; }
    private static String thumbnailKey(UUID id) { return "thumbnails/" + id + ".jpg"; }
    public static String telegramKey(UUID id) { return "telegram/" + id + ".mp4"; }

    private static ResponseStatusException bad(String msg) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, msg);
    }
}
