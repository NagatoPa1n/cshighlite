package gg.cshighlite.highlight;

import gg.cshighlite.highlight.Highlight.Type;
import gg.cshighlite.parse.ParseMessages.Clutch;
import gg.cshighlite.parse.ParseMessages.Kill;
import gg.cshighlite.parse.ParseMessages.ParseResult;
import gg.cshighlite.parse.ParseMessages.Player;
import gg.cshighlite.parse.ParseMessages.Round;
import gg.cshighlite.parse.ParseMessages.RoundPlayer;
import org.springframework.stereotype.Component;

import java.util.*;
import java.util.stream.Collectors;

/**
 * Turns parsed kills and clutches into scored highlights.
 * One highlight per player per round, combining everything that happened
 * (for example a 4K that also wins a 1v2 becomes "4K + 1v2").
 *
 * Rules (tune them after watching real results):
 *   ACE           5 kills in a round                      100
 *   4K            4 kills in a round                       70
 *   3K            3 kills in a round: within 8 s 45, slower 35
 *   Clutch won    last alive vs 2+ enemies, round won      60 + 15 per enemy
 *   Entry 2K      first 2 kills of the round within 5 s    30
 *   Special kill  no-scope, wallbang, smoke, blind         30 each (max 60)
 * Bonuses: all headshots +10, pistols only +10, overtime +15.
 */
@Component
public class HighlightDetector {

    private static final Set<String> PISTOLS = Set.of(
            "Glock-18", "USP-S", "P2000", "P250", "Five-SeveN", "Tec-9",
            "CZ75 Auto", "Dual Berettas", "Desert Eagle", "R8 Revolver");

    private static final double PRE_ROLL_SECONDS = 4;
    private static final double POST_ROLL_SECONDS = 3;
    private static final int REGULATION_ROUNDS = 24;
    private static final double QUICK_3K_SECONDS = 8;
    /** Kept after each kill except the last (which keeps POST_ROLL_SECONDS). */
    private static final double AFTER_KILL_SECONDS = 1;
    /** Kill windows closer than this are joined into one continuous shot. */
    private static final double MERGE_GAP_SECONDS = 1.5;

    public List<Highlight> detect(ParseResult r) {
        int tickRate = r.tickRate() > 0 ? r.tickRate() : 64;

        Map<String, String> names = safe(r.players()).stream()
                .collect(Collectors.toMap(Player::steamId, Player::name, (a, b) -> a));
        Map<Integer, Round> rounds = safe(r.rounds()).stream()
                .collect(Collectors.toMap(Round::number, x -> x, (a, b) -> a));

        // Real kills only: no team kills, no world/bomb deaths.
        List<Kill> kills = safe(r.kills()).stream()
                .filter(k -> !k.teamKill() && k.attacker() != null && !k.attacker().isBlank()
                        && !"0".equals(k.attacker()) && !k.attacker().equals(k.victim()))
                .sorted(Comparator.comparingInt(Kill::tick))
                .toList();

        // round -> attacker -> kills
        Map<Integer, Map<String, List<Kill>>> byRound = new TreeMap<>();
        for (Kill k : kills) {
            byRound.computeIfAbsent(k.round(), x -> new LinkedHashMap<>())
                    .computeIfAbsent(k.attacker(), x -> new ArrayList<>()).add(k);
        }

        // First two kills of each round, to spot entry multi-kills.
        Map<Integer, List<Kill>> roundOrder = kills.stream()
                .collect(Collectors.groupingBy(Kill::round, TreeMap::new, Collectors.toList()));

        Map<String, Clutch> wonClutches = new HashMap<>();
        for (Clutch c : safe(r.clutches())) {
            if (c.won() && c.vs() >= 2) {
                wonClutches.put(key(c.round(), c.steamId()), c);
            }
        }

        Set<String> candidates = new LinkedHashSet<>();
        byRound.forEach((round, map) -> map.keySet().forEach(p -> candidates.add(key(round, p))));
        candidates.addAll(wonClutches.keySet());

        List<Highlight> out = new ArrayList<>();
        for (String key : candidates) {
            int round = Integer.parseInt(key.substring(0, key.indexOf(':')));
            String steamId = key.substring(key.indexOf(':') + 1);
            List<Kill> mine = byRound.getOrDefault(round, Map.of()).getOrDefault(steamId, List.of());
            Clutch clutch = wonClutches.get(key);

            Highlight h = build(round, steamId, mine, clutch, roundOrder.getOrDefault(round, List.of()),
                    rounds.get(round), tickRate);
            if (h != null) {
                h.setPlayerName(names.getOrDefault(steamId, steamId));
                // Victims' in-game names, for the enemy POV cameras. Line breaks can't occur in names.
                if (!mine.isEmpty()) {
                    h.setKillVictims(mine.stream()
                            .map(k -> names.getOrDefault(k.victim(), "").replace("\n", " "))
                            .collect(Collectors.joining("\n")));
                }
                h.setVoiceSlots(teamSlots(rounds.get(round), steamId));
                out.add(h);
            }
        }
        out.sort(Comparator.comparingInt(Highlight::getScore).reversed());
        return out;
    }

    private Highlight build(int round, String steamId, List<Kill> mine, Clutch clutch,
                            List<Kill> allRoundKills, Round roundInfo, int tickRate) {
        int n = mine.size();
        double spanSec = n > 1 ? (mine.get(n - 1).tick() - mine.get(0).tick()) / (double) tickRate : 0;

        Type type = null;
        int score = 0;
        List<String> labels = new ArrayList<>();
        String title = null;

        // Multi-kills
        if (n >= 5) {
            type = Type.ACE; score = 100; labels.add("ACE");
            title = n + " kills in " + Math.round(spanSec) + " seconds";
        } else if (n == 4) {
            type = Type.FOUR_K; score = 70; labels.add("4K");
            title = "4 kills in " + Math.round(spanSec) + " seconds";
        } else if (n == 3) {
            // Every 3K is a highlight; quick ones score higher than spread-out ones.
            type = Type.THREE_K; score = spanSec <= QUICK_3K_SECONDS ? 45 : 35; labels.add("3K");
            title = "3 kills in " + Math.round(spanSec) + " seconds";
        } else if (n >= 2 && isEntry(steamId, allRoundKills, tickRate)) {
            type = Type.ENTRY; score = 30; labels.add("ENTRY " + n + "K");
            title = "Opening " + n + " kills";
        }

        // Clutch
        if (clutch != null) {
            score += 60 + 15 * clutch.vs();
            labels.add("1v" + clutch.vs());
            if (type == null) {
                type = Type.CLUTCH;
                title = "1v" + clutch.vs() + " clutch";
            } else {
                title = title + " to win a 1v" + clutch.vs();
            }
        }

        // Special kills
        List<String> specials = new ArrayList<>();
        for (Kill k : mine) {
            String s = special(k);
            if (s != null) specials.add(s);
        }
        if (!specials.isEmpty()) {
            score += Math.min(60, 30 * specials.size());
            specials.stream().distinct().forEach(labels::add);
            if (type == null) {
                type = Type.SPECIAL;
                title = specialTitle(specials.get(0), mine);
            }
        }

        if (type == null) {
            return null; // nothing worth a clip
        }

        // Bonuses
        long headshots = mine.stream().filter(Kill::headshot).count();
        if (n >= 2 && headshots == n) score += 10;
        if (n >= 3 && mine.stream().allMatch(k -> PISTOLS.contains(k.weapon()))) score += 10;
        if (round > REGULATION_ROUNDS) score += 15;

        // Clip window
        int first = n > 0 ? mine.get(0).tick() : Integer.MAX_VALUE;
        int last = n > 0 ? mine.get(n - 1).tick() : 0;
        if (clutch != null) {
            first = Math.min(first, clutch.startTick());
            last = Math.max(last, n > 0 ? last : clutch.endTick());
        }
        int start = first - (int) (PRE_ROLL_SECONDS * tickRate);
        int end = last + (int) (POST_ROLL_SECONDS * tickRate);
        if (roundInfo != null) {
            start = Math.max(start, roundInfo.startTick());
            if (roundInfo.endTick() > 0) end = Math.min(end, roundInfo.endTick() + (int) (POST_ROLL_SECONDS * tickRate));
        }
        start = Math.max(start, 0);

        Highlight h = new Highlight();
        h.setSteamId(steamId);
        h.setRound(round);
        h.setStartTick(start);
        h.setEndTick(Math.max(end, start + tickRate));
        h.setType(type);
        h.setLabel(String.join(" + ", labels));
        h.setTitle(title);
        h.setDetail(detail(mine, headshots));
        h.setScore(score);
        h.setKillCount(n);
        h.setClipParts(killWindows(mine, h.getStartTick(), h.getEndTick(), tickRate));
        h.setKillTicks(mine.isEmpty() ? null
                : mine.stream().map(k -> String.valueOf(k.tick())).collect(Collectors.joining(",")));
        return h;
    }

    /**
     * Cuts the clip down to the moments around each kill, skipping the time in between:
     * 4 s before every kill to 1 s after it (3 s after the last). Windows that touch or nearly
     * touch are merged, so quick multi-kills stay one continuous shot.
     * Returns null when the whole clip is one window anyway.
     */
    private static String killWindows(List<Kill> mine, int start, int end, int tickRate) {
        if (mine.size() < 2) return null;
        int pre = (int) (PRE_ROLL_SECONDS * tickRate);
        int after = (int) (AFTER_KILL_SECONDS * tickRate);
        int mergeGap = (int) (MERGE_GAP_SECONDS * tickRate);

        List<int[]> windows = new ArrayList<>();
        for (int i = 0; i < mine.size(); i++) {
            int tick = mine.get(i).tick();
            boolean last = i == mine.size() - 1;
            int ws = Math.max(start, tick - pre);
            int we = last ? end : Math.min(end, tick + after);
            int[] prev = windows.isEmpty() ? null : windows.get(windows.size() - 1);
            if (prev != null && ws <= prev[1] + mergeGap) {
                prev[1] = Math.max(prev[1], we);
            } else {
                windows.add(new int[]{ws, we});
            }
        }
        if (windows.size() < 2) return null;
        return windows.stream().map(w -> w[0] + "-" + w[1]).collect(Collectors.joining(","));
    }

    /** Slots of the player and their teammates in that round, e.g. "1,2,3,4,7" (null if unknown). */
    private static String teamSlots(Round round, String steamId) {
        if (round == null || round.players() == null) return null;
        String team = round.players().stream().filter(p -> steamId.equals(p.steamId()))
                .map(RoundPlayer::team).findFirst().orElse(null);
        if (team == null) return null;
        return round.players().stream().filter(p -> team.equals(p.team()))
                .map(RoundPlayer::slot).sorted().map(String::valueOf).collect(Collectors.joining(","));
    }

    private static boolean isEntry(String steamId, List<Kill> roundKills, int tickRate) {
        if (roundKills.size() < 2) return false;
        Kill a = roundKills.get(0), b = roundKills.get(1);
        return steamId.equals(a.attacker()) && steamId.equals(b.attacker())
                && (b.tick() - a.tick()) <= 5 * tickRate;
    }

    private static String special(Kill k) {
        if (k.noScope()) return "NOSCOPE";
        if (k.throughSmoke()) return "SMOKE";
        if (k.wallbang()) return "WALLBANG";
        if (k.attackerBlind()) return "BLIND";
        return null;
    }

    private static String specialTitle(String special, List<Kill> mine) {
        String weapon = mine.isEmpty() ? "" : mine.get(0).weapon() + " ";
        return switch (special) {
            case "NOSCOPE" -> "No-scope " + weapon.trim();
            case "SMOKE" -> "Kill through smoke";
            case "WALLBANG" -> "Wallbang with the " + weapon.trim();
            case "BLIND" -> "Kill while flashed";
            default -> "Special kill";
        };
    }

    private static String detail(List<Kill> mine, long headshots) {
        String weapons = mine.stream().map(Kill::weapon).filter(Objects::nonNull).distinct()
                .collect(Collectors.joining(", "));
        if (mine.isEmpty()) return "Won the round";
        return weapons + " · " + headshots + (headshots == 1 ? " headshot" : " headshots");
    }

    private static String key(int round, String steamId) {
        return round + ":" + steamId;
    }

    private static <T> List<T> safe(List<T> list) {
        return list == null ? List.of() : list;
    }
}
