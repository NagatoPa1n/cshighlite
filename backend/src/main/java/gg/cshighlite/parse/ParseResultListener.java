package gg.cshighlite.parse;

import gg.cshighlite.config.RabbitConfig;
import gg.cshighlite.highlight.Highlight;
import gg.cshighlite.highlight.HighlightDetector;
import gg.cshighlite.highlight.HighlightRepository;
import gg.cshighlite.match.Match;
import gg.cshighlite.match.MatchRepository;
import gg.cshighlite.parse.ParseMessages.ParseResultMessage;
import gg.cshighlite.replay.ReplayStore;
import gg.cshighlite.notification.NotificationService;
import gg.cshighlite.telegram.TelegramService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Receives parsed demos from the Go parser and stores the detected highlights. */
@Slf4j
@Component
@RequiredArgsConstructor
public class ParseResultListener {

    private final MatchRepository matches;
    private final HighlightRepository highlights;
    private final HighlightDetector detector;
    private final ReplayStore replays;
    private final TelegramService telegram;
    private final NotificationService notifications;

    @RabbitListener(queues = RabbitConfig.PARSE_RESULTS)
    @Transactional
    public void onResult(ParseResultMessage msg) {
        Match match = matches.findById(msg.matchId()).orElse(null);
        if (match == null) {
            log.warn("Parse result for unknown match {}", msg.matchId());
            return;
        }
        if (!msg.ok() || msg.result() == null) {
            match.setStatus(Match.Status.FAILED);
            match.setError(msg.error() == null ? "Parser failed" : msg.error());
            return;
        }

        List<Highlight> found = detector.detect(msg.result());
        // A re-scan updates the highlights it finds again (same player and round) in place, so their
        // ids stay the same; it adds new ones and removes ones the current rules no longer pick.
        Map<String, Highlight> existing = new HashMap<>();
        for (Highlight h : highlights.findByMatchIdOrderByScoreDesc(match.getId())) {
            if (h.getType() == Highlight.Type.CUSTOM) continue; // cut by the player in the 2D replay: keep
            existing.put(key(h), h);
        }
        List<Highlight> keep = new ArrayList<>();
        for (Highlight h : found) {
            Highlight old = existing.remove(key(h));
            if (old != null) {
                old.updateFrom(h);
                keep.add(old);
            } else {
                h.setMatch(match);
                keep.add(h);
            }
        }
        highlights.deleteAll(existing.values());
        highlights.saveAll(keep);

        if (match.getMapName() == null && msg.result().mapName() != null && !msg.result().mapName().isBlank()) {
            match.setMapName(msg.result().mapName());
        }
        // A missing or broken replay never fails the match: highlights still work without it.
        if (msg.replay() != null && !msg.replay().isNull()) {
            try {
                match.setReplayKey(replays.save(match.getId(), msg.replay()));
            } catch (Exception e) {
                log.warn("Match {}: could not save the 2D replay: {}", match.getId(), e.getMessage());
            }
        }
        match.setStatus(Match.Status.READY);
        match.setError(null);
        log.info("Match {}: {} highlights", match.getFaceitMatchId(), found.size());
        // "You got an ACE": the bell on the site and the players' Telegram chats, once the highlights are saved.
        Long matchId = match.getId();
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                notifications.momentsFound(matchId);
                telegram.sendHighlightsLater(matchId); // in the background
            }
        });
    }

    private static String key(Highlight h) {
        return h.getSteamId() + ":" + h.getRound();
    }
}
