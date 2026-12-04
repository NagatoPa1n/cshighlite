package gg.cshighlite.match;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface MatchRepository extends JpaRepository<Match, Long> {

    Optional<Match> findByFaceitMatchId(String faceitMatchId);

    @Query("select m from Match m join m.users u where u.id = :userId " +
           "order by m.finishedAt desc nulls last, m.createdAt desc")
    List<Match> findForUser(@Param("userId") Long userId, Pageable page);

    @Query("select count(m) > 0 from Match m join m.users u where u.id = :userId and m.id = :matchId")
    boolean isLinked(@Param("userId") Long userId, @Param("matchId") Long matchId);
}
