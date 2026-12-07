package gg.cshighlite.match;

import com.fasterxml.jackson.databind.JsonNode;
import gg.cshighlite.config.RabbitConfig;
import gg.cshighlite.faceit.FaceitClient;
import gg.cshighlite.parse.ParseMessages.ParseJob;
import gg.cshighlite.storage.StorageService;
import gg.cshighlite.user.User;
import gg.cshighlite.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/**
 * Imports a FACEIT match: reads match info, downloads the demo through the
 * Downloads API, stores it, and asks the parser to read it.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class MatchImportService {

    private final MatchRepository matches;
    private final UserRepository users;
    private final FaceitClient faceit;
    private final StorageService storage;
    private final RabbitTemplate rabbit;
    private final MapImageService mapImages;

    /** Creates the match if needed and links it to the user. Returns the match id. */
    @Transactional
    public Long link(String faceitMatchId, Long userId) {
        User user = users.getReferenceById(userId);
        Match match = matches.findByFaceitMatchId(faceitMatchId).orElseGet(() -> {
            Match m = new Match();
            m.setFaceitMatchId(faceitMatchId);
            return m;
        });
        match.getUsers().add(user);
        return matches.save(match).getId();
    }

    /** Downloads and queues the demo for parsing. Runs in the background. */
    @Async
    public void process(Long matchId) {
        Match match = matches.findById(matchId).orElse(null);
        if (match == null || match.getStatus() != Match.Status.NEW) {
            return;
        }
        update(match, Match.Status.DOWNLOADING, null);

        Path tmp = null;
        try {
            JsonNode info = faceit.getMatch(match.getFaceitMatchId());
            applyMatchInfo(match, info);

            JsonNode demoUrls = info.path("demo_url");
            if (!demoUrls.isArray() || demoUrls.isEmpty()) {
                update(match, Match.Status.NO_DEMO, "FACEIT has no demo for this match");
                return;
            }
            String resourceUrl = demoUrls.get(0).asText();
            String signedUrl = faceit.getSignedDemoUrl(resourceUrl);

            tmp = Files.createTempFile("demo-", ".bin");
            faceit.downloadTo(signedUrl, tmp);

            String key = "demos/" + match.getFaceitMatchId() + extension(resourceUrl);
            storage.upload(key, tmp);
            match.setDemoKey(key);
            update(match, Match.Status.PARSING, null);
            sendToParser(match);
        } catch (Exception e) {
            log.warn("Import of match {} failed", match.getFaceitMatchId(), e);
            update(match, Match.Status.FAILED, shorten(e.getMessage()));
        } finally {
            if (tmp != null) {
                try { Files.deleteIfExists(tmp); } catch (IOException ignored) { }
            }
        }
    }

    /** Fallback while Downloads API access is pending: the user uploads a .dem file. */
    @Transactional
    public Long importUpload(MultipartFile file, Long userId) throws IOException {
        Match match = new Match();
        match.setFaceitMatchId("upload-" + UUID.randomUUID());
        match.setFinishedAt(Instant.now());
        match.getUsers().add(users.getReferenceById(userId));
        String name = file.getOriginalFilename() == null ? "demo.dem" : file.getOriginalFilename();
        String key = "demos/" + match.getFaceitMatchId() + extension(name);
        try (InputStream in = file.getInputStream()) {
            storage.upload(key, in, file.getSize());
        }
        match.setDemoKey(key);
        match.setStatus(Match.Status.PARSING);
        Match saved = matches.save(match);
        sendToParser(saved);
        return saved.getId();
    }

    /**
     * Parses a stored demo again, e.g. after the highlight rules changed.
     * Returns false if the match has no stored demo or is still being imported.
     */
    // Own transaction: callers may fail afterwards (a render asking the player to wait) without undoing this.
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public boolean reparse(Long matchId) {
        Match match = matches.findById(matchId).orElse(null);
        if (match == null || match.getDemoKey() == null) return false;
        if (match.getStatus() != Match.Status.READY && match.getStatus() != Match.Status.FAILED) return false;
        match.setStatus(Match.Status.PARSING);
        match.setError(null);
        matches.save(match);
        sendToParser(match);
        return true;
    }

    private void sendToParser(Match match) {
        String url = storage.parserGetUrl(match.getDemoKey(), Duration.ofHours(2));
        rabbit.convertAndSend(RabbitConfig.PARSE_JOBS, new ParseJob(match.getId(), url));
    }

    private void applyMatchInfo(Match match, JsonNode info) {
        try {
            mapImages.learnFrom(info);
        } catch (Exception e) {
            log.warn("Could not save map images: {}", e.getMessage());
        }
        JsonNode pick = info.path("voting").path("map").path("pick");
        if (pick.isArray() && !pick.isEmpty()) {
            match.setMapName(pick.get(0).asText());
        }
        JsonNode score = info.path("results").path("score");
        if (score.has("faction1")) match.setScore1(score.get("faction1").asInt());
        if (score.has("faction2")) match.setScore2(score.get("faction2").asInt());
        long finished = info.path("finished_at").asLong(0);
        if (finished > 0) match.setFinishedAt(Instant.ofEpochSecond(finished));
    }

    private void update(Match match, Match.Status status, String error) {
        match.setStatus(status);
        match.setError(error);
        matches.save(match);
    }

    private static String extension(String name) {
        String lower = name.toLowerCase();
        if (lower.endsWith(".dem.gz")) return ".dem.gz";
        if (lower.endsWith(".dem.zst")) return ".dem.zst";
        if (lower.endsWith(".gz")) return ".gz";
        if (lower.endsWith(".zst")) return ".zst";
        return ".dem";
    }

    private static String shorten(String s) {
        if (s == null) return "Unknown error";
        return s.length() > 500 ? s.substring(0, 500) : s;
    }
}
