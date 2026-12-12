package gg.cshighlite.highlight;

import gg.cshighlite.match.Match;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "highlights")
@Getter
@Setter
@NoArgsConstructor
public class Highlight {

    /** CUSTOM: a clip the player cut by hand in the 2D replay; re-scans keep it. */
    public enum Type { ACE, FOUR_K, THREE_K, CLUTCH, ENTRY, SPECIAL, CUSTOM }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "match_id")
    private Match match;

    @Column(name = "steam_id", nullable = false)
    private String steamId;

    @Column(name = "player_name")
    private String playerName;

    @Column(nullable = false)
    private int round;

    @Column(name = "start_tick", nullable = false)
    private int startTick;

    @Column(name = "end_tick", nullable = false)
    private int endTick;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Type type;

    /** Short badge, e.g. "ACE", "4K + 1v2", "NOSCOPE". */
    @Column(nullable = false)
    private String label;

    /** e.g. "5 kills in 9 seconds". */
    @Column(nullable = false)
    private String title;

    /** e.g. "AK-47 · 4 headshots". */
    private String detail;

    @Column(nullable = false)
    private int score;

    /** Demo slots of the player and their teammates in that round, e.g. "1,2,3,4,7": whose voice chat the clip plays. */
    @Column(name = "voice_slots")
    private String voiceSlots;

    @Column(name = "kill_count", nullable = false)
    private int killCount;

    /** Tick windows the clip is cut from, e.g. "1200-1520,3400-3720". Null = one window, startTick to endTick. */
    @Column(name = "clip_parts")
    private String clipParts;

    /** Ticks of the player's kills, e.g. "1520,1710,3650". Null for highlights found before this was stored. */
    @Column(name = "kill_ticks")
    private String killTicks;

    /** Kill ticks in order; empty if unknown. */
    public List<Integer> killTickList() {
        List<Integer> out = new ArrayList<>();
        if (killTicks != null && !killTicks.isBlank()) {
            for (String t : killTicks.split(",")) {
                if (!t.isBlank()) out.add(Integer.parseInt(t.trim()));
            }
        }
        return out;
    }

    /**
     * Takes everything the detector found from a newer scan of the same moment (same match,
     * player and round), keeping this highlight's id so selections and links stay valid.
     */
    public void updateFrom(Highlight newer) {
        playerName = newer.playerName;
        startTick = newer.startTick;
        endTick = newer.endTick;
        type = newer.type;
        label = newer.label;
        title = newer.title;
        detail = newer.detail;
        score = newer.score;
        voiceSlots = newer.voiceSlots;
        killCount = newer.killCount;
        clipParts = newer.clipParts;
        killTicks = newer.killTicks;
        killVictims = newer.killVictims;
    }

    /** In-game names of the killed players, one per line, matching killTicks. Null for older highlights. */
    @Column(name = "kill_victims")
    private String killVictims;

    /** Victim names in kill order; empty if unknown. */
    public List<String> killVictimList() {
        if (killVictims == null || killVictims.isBlank()) return List.of();
        return List.of(killVictims.split("\n", -1));
    }

    /** The clip's tick windows in play order: [start, end] pairs. */
    public List<int[]> parts() {
        List<int[]> out = new ArrayList<>();
        if (clipParts != null && !clipParts.isBlank()) {
            for (String p : clipParts.split(",")) {
                String[] se = p.trim().split("-");
                if (se.length == 2) out.add(new int[]{Integer.parseInt(se[0]), Integer.parseInt(se[1])});
            }
        }
        if (out.isEmpty()) out.add(new int[]{startTick, endTick});
        return out;
    }

    /** Length of the finished clip in seconds (only the cut windows). */
    public double clipSeconds(int tickRate) {
        return parts().stream().mapToInt(p -> p[1] - p[0]).sum() / (double) tickRate;
    }

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();
}
