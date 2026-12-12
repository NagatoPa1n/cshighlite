package gg.cshighlite.match;

import gg.cshighlite.user.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.HashSet;
import java.util.Set;

@Entity
@Table(name = "matches")
@Getter
@Setter
@NoArgsConstructor
public class Match {

    public enum Status { NEW, DOWNLOADING, PARSING, READY, NO_DEMO, FAILED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "faceit_match_id", nullable = false, unique = true)
    private String faceitMatchId;

    @Column(name = "map_name")
    private String mapName;

    private Integer score1;
    private Integer score2;

    @Column(name = "finished_at")
    private Instant finishedAt;

    @Column(name = "demo_key")
    private String demoKey;

    /** Storage key of the 2D replay; null until the demo has been parsed with replay support. */
    @Column(name = "replay_key")
    private String replayKey;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Status status = Status.NEW;

    private String error;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @ManyToMany
    @JoinTable(name = "user_matches",
            joinColumns = @JoinColumn(name = "match_id"),
            inverseJoinColumns = @JoinColumn(name = "user_id"))
    private Set<User> users = new HashSet<>();
}
