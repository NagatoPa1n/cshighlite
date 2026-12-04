package gg.cshighlite.parse;

import gg.cshighlite.config.RabbitConfig;
import gg.cshighlite.highlight.Highlight;
import gg.cshighlite.highlight.HighlightDetector;
import gg.cshighlite.highlight.HighlightRepository;
import gg.cshighlite.match.Match;
import gg.cshighlite.match.MatchRepository;
import gg.cshighlite.parse.ParseMessages.ParseResultMessage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/** Receives parsed demos from the Go parser and stores the detected highlights. */
@Slf4j
@Component
@RequiredArgsConstructor
public class ParseResultListener {

    private final MatchRepository matches;
    private final HighlightRepository highlights;
    private final HighlightDetector detector;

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
        highlights.deleteByMatchId(match.getId());
        for (Highlight h : found) {
            h.setMatch(match);
        }
        highlights.saveAll(found);

        if (match.getMapName() == null && msg.result().mapName() != null && !msg.result().mapName().isBlank()) {
            match.setMapName(msg.result().mapName());
        }
        match.setStatus(Match.Status.READY);
        match.setError(null);
        log.info("Match {}: {} highlights", match.getFaceitMatchId(), found.size());
    }
}
