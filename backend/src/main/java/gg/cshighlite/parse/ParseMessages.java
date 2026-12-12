package gg.cshighlite.parse;

import com.fasterxml.jackson.databind.JsonNode;

import java.util.List;

/**
 * JSON contract with the Go parser service.
 * parse.jobs    : backend -> parser  (ParseJob)
 * parse.results : parser  -> backend (ParseResultMessage)
 */
public final class ParseMessages {

    private ParseMessages() {}

    public record ParseJob(long matchId, String demoUrl) {}

    /** replay: the 2D replay data. The backend stores it as it is (see ReplayStore). */
    public record ParseResultMessage(long matchId, boolean ok, String error, ParseResult result, JsonNode replay) {}

    public record ParseResult(
            String mapName,
            int tickRate,
            List<Player> players,
            List<Round> rounds,
            List<Kill> kills,
            List<Clutch> clutches) {}

    public record Player(String steamId, String name, String team) {}

    /** winner is "T" or "CT". */
    public record Round(int number, int startTick, int endTick, String winner, List<RoundPlayer> players) {}

    /** Who played on which side in a round; slot picks whose voice chat CS2 plays back. */
    public record RoundPlayer(String steamId, int slot, String team) {}

    public record Kill(
            int round,
            int tick,
            String attacker,
            String victim,
            String weapon,
            boolean headshot,
            boolean wallbang,
            boolean throughSmoke,
            boolean noScope,
            boolean attackerBlind,
            boolean teamKill,
            double distance) {}

    /** A player who was last alive on their team; vs = enemies alive at that moment. */
    public record Clutch(int round, String steamId, int vs, boolean won, int startTick, int endTick) {}
}
