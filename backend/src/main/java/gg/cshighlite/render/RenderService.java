package gg.cshighlite.render;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import gg.cshighlite.config.AppProperties;
import gg.cshighlite.config.RabbitConfig;
import gg.cshighlite.highlight.Highlight;
import gg.cshighlite.highlight.HighlightRepository;
import gg.cshighlite.match.Match;
import gg.cshighlite.match.MatchRepository;
import gg.cshighlite.render.RenderMessages.RenderEvent;
import gg.cshighlite.render.RenderMessages.RenderJobMessage;
import gg.cshighlite.render.RenderMessages.Segment;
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

    private static final int MAX_FRAGMOVIE_CLIPS = 20;

    private final RenderJobRepository jobs;
    private final HighlightRepository highlights;
    private final MatchRepository matches;
    private final StorageService storage;
    private final RabbitTemplate rabbit;
    private final SseHub sse;
    private final AppProperties props;
    private final ObjectMapper json;

    /** One render job per highlight. */
    @Transactional
    public List<RenderJob> createClips(User user, List<Long> highlightIds, JsonNode options) {
        if (highlightIds == null || highlightIds.isEmpty()) {
            throw bad("Pick at least one highlight");
        }
        checkDailyLimit(user, highlightIds.size());
        List<Highlight> list = loadOwned(user, highlightIds);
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
            throw new ResponseStatusException(HttpStatus.PAYMENT_REQUIRED, "Fragmovies are a Pro feature");
        }
        if (highlightIds == null || highlightIds.size() < 2) {
            throw bad("A fragmovie needs at least 2 highlights");
        }
        if (highlightIds.size() > MAX_FRAGMOVIE_CLIPS) {
            throw bad("A fragmovie can have at most " + MAX_FRAGMOVIE_CLIPS + " highlights");
        }
        checkDailyLimit(user, 1);
        List<Highlight> list = loadOwned(user, highlightIds);
        String name = (title == null || title.isBlank()) ? "My fragmovie" : title.trim();
        return newJob(user, RenderJob.Kind.FRAGMOVIE, name, list, options);
    }

    public RenderJob get(User user, UUID id) {
        RenderJob job = jobs.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (!job.getUser().getId().equals(user.getId())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return job;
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
        RenderJob.Status status;
        try {
            status = RenderJob.Status.valueOf(event.status());
        } catch (IllegalArgumentException | NullPointerException e) {
            log.warn("Unknown render status {}", event.status());
            return;
        }
        job.setStatus(status);
        job.setProgress(Math.max(0, Math.min(100, event.progress())));
        job.setUpdatedAt(Instant.now());
        if (status == RenderJob.Status.DONE) {
            job.setProgress(100);
            job.setVideoKey(videoKey(job.getId()));
            job.setThumbnailKey(thumbnailKey(job.getId()));
        }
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

    public String videoUrl(RenderJob job) {
        return job.getVideoKey() == null ? null : storage.publicGetUrl(job.getVideoKey(), Duration.ofHours(6));
    }

    public String thumbnailUrl(RenderJob job) {
        return job.getThumbnailKey() == null ? null : storage.publicGetUrl(job.getThumbnailKey(), Duration.ofHours(6));
    }

    // --- helpers ---

    private RenderJob newJob(User user, RenderJob.Kind kind, String title, List<Highlight> list, JsonNode options) {
        RenderJob job = new RenderJob();
        job.setUser(user);
        job.setKind(kind);
        job.setTitle(title);
        job.setHighlightIds(list.stream().map(h -> h.getId().toString()).collect(Collectors.joining(",")));
        job.setOptionsJson(writeJson(options));
        jobs.save(job);

        List<Segment> segments = new ArrayList<>();
        for (Highlight h : list) {
            Match m = h.getMatch();
            segments.add(new Segment(h.getId(), m.getId(),
                    storage.internalGetUrl(m.getDemoKey(), Duration.ofHours(12)),
                    m.getMapName(), h.getSteamId(), h.getPlayerName(), slots(h.getVoiceSlots()),
                    h.getRound(), h.getStartTick(), h.getEndTick(),
                    h.getLabel()));
        }
        RenderJobMessage msg = new RenderJobMessage(job.getId(), kind.name(), title, options, segments,
                storage.internalPutUrl(videoKey(job.getId()), Duration.ofHours(12)),
                storage.internalPutUrl(thumbnailKey(job.getId()), Duration.ofHours(12)));

        // Send to the workers only once the job is saved.
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                rabbit.convertAndSend(RabbitConfig.RENDER_JOBS, msg);
            }
        });
        return job;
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

    private static ResponseStatusException bad(String msg) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, msg);
    }
}
