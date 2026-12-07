package gg.cshighlite.render;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface RenderJobRepository extends JpaRepository<RenderJob, UUID> {

    /** The user's videos that aren't deleted, newest first. */
    List<RenderJob> findByUserIdAndDeletedAtIsNullOrderByCreatedAtDesc(Long userId, Pageable page);

    List<RenderJob> findByUserIdAndStatusAndDeletedAtIsNullOrderByCreatedAtDesc(Long userId, RenderJob.Status status,
                                                                             Pageable page);

    /** Includes deleted videos: deleting doesn't give renders back. */
    long countByUserIdAndCreatedAtAfter(Long userId, Instant after);
}
