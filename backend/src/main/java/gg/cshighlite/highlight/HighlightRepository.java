package gg.cshighlite.highlight;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface HighlightRepository extends JpaRepository<Highlight, Long> {

    List<Highlight> findByMatchIdOrderByScoreDesc(Long matchId);

    List<Highlight> findByMatchIdAndSteamIdOrderByScoreDesc(Long matchId, String steamId);

    /** All of a player's highlights from matches linked to their account, best first (fragmovie library). */
    @Query("select h from Highlight h join h.match m join m.users u " +
           "where u.id = :userId and h.steamId = :steamId order by h.score desc")
    List<Highlight> findBestForUser(@Param("userId") Long userId, @Param("steamId") String steamId, Pageable page);

    /** Matches with highlights found before victims were stored (they can't use the enemy cameras). */
    @Query("select distinct h.match.id from Highlight h where h.killCount > 0 and h.killVictims is null")
    List<Long> findMatchIdsMissingVictims();

    @Modifying
    @Query("delete from Highlight h where h.match.id = :matchId")
    void deleteByMatchId(@Param("matchId") Long matchId);
}
