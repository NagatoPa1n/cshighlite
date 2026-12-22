package gg.cshighlite.web;

import com.fasterxml.jackson.databind.JsonNode;
import gg.cshighlite.highlight.Highlight;
import gg.cshighlite.match.Match;
import gg.cshighlite.render.RenderJob;
import gg.cshighlite.user.User;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;

/** JSON shapes the website uses. */
public final class Dtos {

    private Dtos() {}

    public record MeDto(Long id, String nickname, String avatarUrl, String steamId, String plan,
                        boolean autoImport, Instant lastSyncedAt, Instant proUntil, boolean admin) {
        public static MeDto of(User u) {
            return of(u, false);
        }

        /** admin: may confirm Click payments (see app.payments.admin-nicknames). */
        public static MeDto of(User u, boolean admin) {
            boolean pro = u.getPlan() == User.Plan.PRO;
            return new MeDto(u.getId(), u.getNickname(), u.getAvatarUrl(), u.getSteamId(),
                    u.getPlan().name(), u.isAutoImport(), u.getLastSyncedAt(), pro ? u.getProUntil() : null, admin);
        }
    }

    public record UpdateMeRequest(Boolean autoImport) {}

    public record MatchDto(Long id, String faceitMatchId, String mapName, String mapImageUrl, Integer score1, Integer score2,
                           Instant finishedAt, String status, String error,
                           int myHighlights, List<String> myTags, boolean hasReplay) {
        public static MatchDto of(Match m, List<Highlight> mine, String mapImageUrl) {
            // Up to 3 different tags in highlight order; repeats are counted: "3K ×2", not "3K", "3K".
            Map<String, Long> counts = mine.stream().map(Highlight::getLabel).filter(Objects::nonNull)
                    .collect(Collectors.groupingBy(l -> l, LinkedHashMap::new, Collectors.counting()));
            List<String> tags = counts.entrySet().stream().limit(3)
                    .map(e -> e.getValue() > 1 ? e.getKey() + " ×" + e.getValue() : e.getKey())
                    .toList();
            return new MatchDto(m.getId(), m.getFaceitMatchId(), m.getMapName(), mapImageUrl, m.getScore1(), m.getScore2(),
                    m.getFinishedAt(), m.getStatus().name(), m.getError(), mine.size(), tags, m.getReplayKey() != null);
        }
    }

    public record HighlightDto(Long id, Long matchId, String mapName, String steamId, String playerName,
                               int round, String type, String label, String title, String detail,
                               int score, int killCount, double seconds) {
        public static HighlightDto of(Highlight h, int tickRate) {
            Match m = h.getMatch();
            double secs = h.clipSeconds(tickRate);
            return new HighlightDto(h.getId(), m.getId(), m.getMapName(), h.getSteamId(), h.getPlayerName(),
                    h.getRound(), h.getType().name(), h.getLabel(), h.getTitle(), h.getDetail(),
                    h.getScore(), h.getKillCount(), Math.round(secs * 10) / 10.0);
        }
    }

    /** A clip cut by hand in the 2D replay: whose eyes (steamId), which round and which ticks. */
    public record CreateCutRequest(@NotNull Integer round, @NotNull Integer startTick, @NotNull Integer endTick,
                                   @NotBlank String steamId, String title) {}

    public record CreateClipsRequest(@NotEmpty List<Long> highlightIds, JsonNode options) {}

    public record CreateFragmovieRequest(@NotEmpty @Size(min = 2, max = 20) List<Long> highlightIds,
                                         @Size(max = 120) String title, JsonNode options) {}

    public record RenderDto(UUID id, String kind, String title, String status, int progress, String error,
                            List<Long> highlightIds, String videoUrl, String downloadUrl,
                            String thumbnailUrl, Instant createdAt,
                            List<Double> killTimes) { // seconds into the video; empty = unknown
        /** Without links: for jobs that aren't finished or lists that don't show videos. */
        public static RenderDto of(RenderJob j) {
            return of(j, null, null, null);
        }

        public static RenderDto of(RenderJob j, String videoUrl, String downloadUrl, String thumbnailUrl) {
            return new RenderDto(j.getId(), j.getKind().name(), j.getTitle(), j.getStatus().name(),
                    j.getProgress(), j.getError(), j.highlightIdList(), videoUrl, downloadUrl, thumbnailUrl,
                    j.getCreatedAt(), j.killTimeList());
        }
    }
}
