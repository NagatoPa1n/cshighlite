package gg.cshighlite.highlight;

import gg.cshighlite.match.Match;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "highlights")
@Getter
@Setter
@NoArgsConstructor
public class Highlight {

    public enum Type { ACE, FOUR_K, THREE_K, CLUTCH, ENTRY, SPECIAL }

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

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();
}
