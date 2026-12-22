package gg.cshighlite.render;

import gg.cshighlite.user.User;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.stream.Collectors;

/** A video to make: one clip, or a fragmovie made of several highlights. */
@Entity
@Table(name = "render_jobs")
@Getter
@Setter
@NoArgsConstructor
public class RenderJob {

    public enum Kind { CLIP, FRAGMOVIE }
    public enum Status { QUEUED, RECORDING, ENCODING, DONE, FAILED }

    @Id
    private UUID id = UUID.randomUUID();

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id")
    private User user;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Kind kind;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Status status = Status.QUEUED;

    @Column(nullable = false)
    private int progress;

    private String title;

    /** Highlight ids in play order, comma separated. */
    @Column(name = "highlight_ids", nullable = false)
    private String highlightIds;

    /** Render options as JSON (format, camera, music, transitions...). */
    @Column(name = "options_json")
    private String optionsJson;

    @Column(name = "video_key")
    private String videoKey;

    @Column(name = "thumbnail_key")
    private String thumbnailKey;

    private String error;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    /** When the user deleted the video; null = not deleted. Kept so it still counts toward the daily limit. */
    @Column(name = "deleted_at")
    private Instant deletedAt;

    /** When each kill happens in the finished video: seconds, comma separated. Null for older videos. */
    @Column(name = "kill_times")
    private String killTimes;

    public List<Double> killTimeList() {
        if (killTimes == null || killTimes.isBlank()) return List.of();
        return Arrays.stream(killTimes.split(",")).map(Double::valueOf).toList();
    }

    /** Keeps at most 60 sensible times, in order. */
    public void setKillTimeList(List<Double> seconds) {
        killTimes = seconds == null ? null : seconds.stream()
                .filter(s -> s != null && Double.isFinite(s) && s >= 0 && s < 36000)
                .sorted().limit(60)
                .map(s -> String.format(Locale.ROOT, "%.1f", s))
                .collect(Collectors.joining(","));
    }

    public List<Long> highlightIdList() {
        return Arrays.stream(highlightIds.split(",")).filter(s -> !s.isBlank()).map(Long::valueOf).toList();
    }
}
