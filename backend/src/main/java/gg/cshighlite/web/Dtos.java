package gg.cshighlite.web;

import com.fasterxml.jackson.databind.JsonNode;
import gg.cshighlite.highlight.Highlight;
import gg.cshighlite.match.Match;
import gg.cshighlite.render.RenderJob;
import gg.cshighlite.user.User;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** JSON shapes the website uses. */
public final class Dtos {

    private Dtos() {}

    public record MeDto(Long id, String nickname, String avatarUrl, String steamId, String plan,
                        boolean autoImport, Instant lastSyncedAt) {
        public static MeDto of(User u) {
            return new MeDto(u.getId(), u.getNickname(), u.getAvatarUrl(), u.getSteamId(),
                    u.getPlan().name(), u.isAutoImport(), u.getLastSyncedAt());
        }
    }

    public record UpdateMeRequest(Boolean autoImport) {}

    public record MatchDto(Long id, String faceitMatchId, String mapName, String mapImageUrl, Integer score1, Integer score2,
                           Instant finishedAt, String status, String error,
                           int myHighlights, List<String> myTags) {
        public static MatchDto of(Match m, List<Highlight> mine, String mapImageUrl) {
            List<String> tags = mine.stream().limit(3).map(Highlight::getLabel).toList();
            return new MatchDto(m.getId(), m.getFaceitMatchId(), m.getMapName(), mapImageUrl, m.getScore1(), m.getScore2(),
                    m.getFinishedAt(), m.getStatus().name(), m.getError(), mine.size(), tags);
        }
    }

    public record HighlightDto(Long id, Long matchId, String mapName, String steamId, String playerName,
                               int round, String type, String label, String title, String detail,
                               int score, int killCount, double seconds) {
        public static HighlightDto of(Highlight h, int tickRate) {
            Match m = h.getMatch();
            double secs = (h.getEndTick() - h.getStartTick()) / (double) tickRate;
            return new HighlightDto(h.getId(), m.getId(), m.getMapName(), h.getSteamId(), h.getPlayerName(),
                    h.getRound(), h.getType().name(), h.getLabel(), h.getTitle(), h.getDetail(),
                    h.getScore(), h.getKillCount(), Math.round(secs * 10) / 10.0);
        }
    }

    public record CreateClipsRequest(@NotEmpty List<Long> highlightIds, JsonNode options) {}

    public record CreateFragmovieRequest(@NotEmpty @Size(min = 2, max = 20) List<Long> highlightIds,
                                         @Size(max = 120) String title, JsonNode options) {}

    public record RenderDto(UUID id, String kind, String title, String status, int progress, String error,
                            List<Long> highlightIds, String videoUrl, String thumbnailUrl,
                            Instant createdAt) {
        public static RenderDto of(RenderJob j, String videoUrl, String thumbnailUrl) {
            return new RenderDto(j.getId(), j.getKind().name(), j.getTitle(), j.getStatus().name(),
                    j.getProgress(), j.getError(), j.highlightIdList(), videoUrl, thumbnailUrl, j.getCreatedAt());
        }
    }
}
