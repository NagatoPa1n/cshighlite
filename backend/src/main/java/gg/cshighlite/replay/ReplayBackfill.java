package gg.cshighlite.replay;

import com.fasterxml.jackson.databind.JsonNode;
import gg.cshighlite.match.Match;
import gg.cshighlite.match.MatchImportService;
import gg.cshighlite.match.MatchRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Matches parsed before the current 2D replay format (no replay at all, or one without voice data for
 * subtitle names) are re-scanned from their stored demos on startup, so nobody has to press Re-scan.
 * Re-scans keep highlight ids and the player's own cuts. Once every match is current this does nothing.
 */
@Component
public class ReplayBackfill {

    /** Replay format the parser writes now (Replay.Version in parser/replay.go). */
    static final int CURRENT_VERSION = 2;

    private static final Logger log = LoggerFactory.getLogger(ReplayBackfill.class);

    private final MatchRepository matches;
    private final MatchImportService importer;
    private final ReplayStore replays;

    public ReplayBackfill(MatchRepository matches, MatchImportService importer, ReplayStore replays) {
        this.matches = matches;
        this.importer = importer;
        this.replays = replays;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void run() {
        int queued = 0;
        int checked = 0;
        try {
            for (Match m : matches.findAll()) {
                if (m.getDemoKey() == null || m.getStatus() != Match.Status.READY) continue;
                checked++;
                if (!outdated(m)) continue;
                try {
                    if (importer.reparse(m.getId())) queued++;
                } catch (Exception e) {
                    log.warn("Could not re-scan match {}: {}", m.getId(), e.getMessage());
                }
            }
        } catch (Exception e) {
            log.warn("Could not look for matches with an old 2D replay: {}", e.getMessage());
            return;
        }
        if (queued > 0) log.info("Re-scanning {} of {} matches for the new 2D replay data (voice chat)", queued, checked);
    }

    private boolean outdated(Match m) {
        if (m.getReplayKey() == null) return true;
        try {
            JsonNode replay = replays.load(m.getReplayKey());
            return replay.path("v").asInt(0) < CURRENT_VERSION;
        } catch (Exception e) {
            return true; // missing or unreadable file: make it again
        }
    }
}
