package gg.cshighlite.match;

import com.fasterxml.jackson.databind.JsonNode;
import gg.cshighlite.config.AppProperties;
import gg.cshighlite.faceit.FaceitClient;
import gg.cshighlite.user.User;
import gg.cshighlite.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Async;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * Keeps each signed-in player's match list up to date, so they never paste links.
 * Runs on a timer for everyone with auto-import on, and right after login.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class MatchSyncService {

    private final UserRepository users;
    private final FaceitClient faceit;
    private final MatchImportService importer;
    private final AppProperties props;
    private final MapImageService mapImages;
    private final MatchRepository matches;

    @Scheduled(fixedDelayString = "${app.sync.interval-ms}", initialDelay = 60_000)
    public void syncAll() {
        for (User user : users.findByAutoImportTrue()) {
            try {
                syncUser(user);
            } catch (Exception e) {
                log.warn("Sync failed for {}: {}", user.getNickname(), e.getMessage());
            }
        }
    }

    @Async
    public void syncUserAsync(Long userId) {
        users.findById(userId).ifPresent(this::syncUser);
    }

    /**
     * Map pictures come with FACEIT match details (the map vote). For the user's FACEIT matches whose
     * map has no picture yet, fetch the details again; stops calling FACEIT once every map is known.
     */
    private void learnMapImages(User user) {
        Map<String, String> known = mapImages.all();
        Set<String> tried = new HashSet<>();
        for (Match m : matches.findForUser(user.getId(), PageRequest.of(0, props.sync().matchesPerSync()))) {
            String map = m.getMapName();
            if (map == null || known.containsKey(map) || m.getFaceitMatchId().startsWith("upload-") || !tried.add(map)) {
                continue;
            }
            try {
                mapImages.learnFrom(faceit.getMatch(m.getFaceitMatchId()));
                known = mapImages.all();
            } catch (Exception e) {
                log.warn("Could not load map images: {}", e.getMessage());
            }
        }
    }

    public void syncUser(User user) {
        try {
            user.applyFaceitPlayer(faceit.getPlayer(user.getFaceitId())); // keep level and ELO current
        } catch (Exception e) {
            log.warn("Could not refresh FACEIT level for {}: {}", user.getNickname(), e.getMessage());
        }
        JsonNode history = faceit.getHistory(user.getFaceitId(), props.sync().matchesPerSync());
        if (history == null) return;

        for (JsonNode item : history.path("items")) {
            String status = item.path("status").asText("");
            if (!status.isEmpty() && !"finished".equalsIgnoreCase(status)) {
                continue; // still being played
            }
            String matchId = item.path("match_id").asText(null);
            if (matchId == null) continue;

            Long id = importer.link(matchId, user.getId());
            importer.process(id); // does nothing if this match was already imported
        }
        learnMapImages(user);
        user.setLastSyncedAt(Instant.now());
        users.save(user);
    }
}
