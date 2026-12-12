package gg.cshighlite.replay;

import com.fasterxml.jackson.databind.JsonNode;
import gg.cshighlite.highlight.Highlight;
import gg.cshighlite.highlight.HighlightRepository;
import gg.cshighlite.match.Match;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/**
 * Clips the player cuts by hand in the 2D replay. Each cut becomes a highlight of type CUSTOM, with the
 * kills, victims and voice slots read from the stored replay, so the render worker treats it like any
 * other highlight (all cameras, slow motion and fragmovies work).
 */
@Service
public class CutService {

    static final int MIN_SECONDS = 2;
    static final int MAX_SECONDS = 60;
    /** A cut may run a little past the round end (the parser's round end is when the winner is known). */
    static final int AFTER_ROUND_SECONDS = 5;

    private final ReplayStore replays;
    private final HighlightRepository highlights;

    public CutService(ReplayStore replays, HighlightRepository highlights) {
        this.replays = replays;
        this.highlights = highlights;
    }

    public Highlight create(Match match, int roundNumber, int startTick, int endTick, String steamId, String title) {
        if (match.getReplayKey() == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This match has no 2D replay yet. Re-scan it first.");
        }
        if (match.getDemoKey() == null) {
            throw bad("The demo of this match is no longer stored, so it can't be rendered.");
        }
        JsonNode replay;
        try {
            replay = replays.load(match.getReplayKey());
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Could not read the 2D replay");
        }
        int tickRate = Math.max(1, replay.path("tickRate").asInt(64));

        JsonNode round = null;
        for (JsonNode r : replay.path("rounds")) {
            if (r.path("n").asInt() == roundNumber) round = r;
        }
        if (round == null) throw bad("Round " + roundNumber + " is not in this match");

        int roundStart = round.path("start").asInt();
        int roundEnd = round.path("end").asInt() + AFTER_ROUND_SECONDS * tickRate;
        if (endTick <= startTick) throw bad("The end of the cut must come after its start");
        if (startTick < roundStart || endTick > roundEnd) throw bad("The cut must stay inside round " + roundNumber);
        int seconds = Math.round((endTick - startTick) / (float) tickRate);
        if (endTick - startTick < MIN_SECONDS * tickRate) throw bad("A cut must be at least " + MIN_SECONDS + " seconds long");
        if (endTick - startTick > MAX_SECONDS * tickRate) throw bad("A cut can be at most " + MAX_SECONDS + " seconds long");

        // Whose eyes: the player must have played this round.
        JsonNode players = replay.path("players");
        int idx = -1;
        for (int i = 0; i < players.size(); i++) {
            if (steamId.equals(players.get(i).path("steamId").asText())) idx = i;
        }
        JsonNode me = null;
        for (JsonNode rp : round.path("players")) {
            if (rp.path("p").asInt(-2) == idx) me = rp;
        }
        if (idx < 0 || me == null) throw bad("That player didn't play round " + roundNumber);
        String name = players.get(idx).path("name").asText();
        String team = me.path("team").asText();

        // Their kills inside the cut, for slow motion and the enemy cameras.
        List<Integer> killTicks = new ArrayList<>();
        List<String> victims = new ArrayList<>();
        for (JsonNode k : round.path("kills")) {
            int tick = k.path("tick").asInt();
            int victim = k.path("v").asInt(-1);
            if (k.path("a").asInt(-1) != idx || victim == idx || tick < startTick || tick > endTick) continue;
            killTicks.add(tick);
            victims.add(victim >= 0 && victim < players.size() ? players.get(victim).path("name").asText() : "");
        }

        // Voice chat of the player's team (replays made before slots were stored have none: everyone is heard).
        List<String> slots = new ArrayList<>();
        for (JsonNode rp : round.path("players")) {
            if (rp.has("slot") && team.equals(rp.path("team").asText())) slots.add(String.valueOf(rp.path("slot").asInt()));
        }

        int kills = killTicks.size();
        Highlight h = new Highlight();
        h.setMatch(match);
        h.setSteamId(steamId);
        h.setPlayerName(name);
        h.setRound(roundNumber);
        h.setStartTick(startTick);
        h.setEndTick(endTick);
        h.setType(Highlight.Type.CUSTOM);
        h.setLabel(kills > 0 ? "CUT · " + kills + "K" : "CUT");
        String fallback = "Round " + roundNumber + " cut" + (kills > 0 ? " · " + kills + (kills == 1 ? " kill" : " kills") : "");
        String clean = title == null ? "" : title.strip();
        h.setTitle(clean.isEmpty() ? fallback : clean.length() > 120 ? clean.substring(0, 120) : clean);
        h.setDetail(name + " · " + clock((startTick - roundStart) / tickRate) + "–" + clock((endTick - roundStart) / tickRate)
                + " · " + seconds + " s");
        h.setScore(5 + kills * 10);
        h.setKillCount(kills);
        h.setKillTicks(kills == 0 ? null : join(killTicks));
        h.setKillVictims(kills == 0 ? null : String.join("\n", victims));
        h.setVoiceSlots(slots.isEmpty() ? null : String.join(",", slots));
        return highlights.save(h);
    }

    private static String clock(int seconds) {
        return (seconds / 60) + ":" + String.format("%02d", seconds % 60);
    }

    private static String join(List<Integer> list) {
        StringBuilder b = new StringBuilder();
        for (Integer i : list) {
            if (b.length() > 0) b.append(',');
            b.append(i);
        }
        return b.toString();
    }

    private static ResponseStatusException bad(String msg) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, msg);
    }
}
