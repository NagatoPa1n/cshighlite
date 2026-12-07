package gg.cshighlite.highlight;

import gg.cshighlite.match.MatchImportService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Highlights found before victims' names were stored can't be rendered with the enemy cameras.
 * On startup, re-scans their matches from the stored demos; the re-scan updates the highlights
 * in place (same ids), so nobody has to press Re-scan or pick their highlights again.
 * Once every match is done this finds nothing and does nothing.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class VictimBackfill {

    private final HighlightRepository highlights;
    private final MatchImportService importer;

    @EventListener(ApplicationReadyEvent.class)
    public void run() {
        List<Long> matchIds;
        try {
            matchIds = highlights.findMatchIdsMissingVictims();
        } catch (Exception e) {
            log.warn("Could not look for highlights without victims: {}", e.getMessage());
            return;
        }
        if (matchIds.isEmpty()) return;
        int queued = 0;
        for (Long id : matchIds) {
            try {
                if (importer.reparse(id)) queued++;
            } catch (Exception e) {
                log.warn("Could not re-scan match {}: {}", id, e.getMessage());
            }
        }
        log.info("Re-scanning {} of {} matches to add the victims needed for Enemy POV", queued, matchIds.size());
    }
}
