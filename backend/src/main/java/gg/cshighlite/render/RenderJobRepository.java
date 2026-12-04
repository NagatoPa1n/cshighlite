package gg.cshighlite.render;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface RenderJobRepository extends JpaRepository<RenderJob, UUID> {

    List<RenderJob> findByUserIdOrderByCreatedAtDesc(Long userId, Pageable page);

    List<RenderJob> findByUserIdAndStatusOrderByCreatedAtDesc(Long userId, RenderJob.Status status, Pageable page);

    long countByUserIdAndCreatedAtAfter(Long userId, Instant after);
}
