package gg.cshighlite.user;

import com.fasterxml.jackson.databind.JsonNode;
import gg.cshighlite.faceit.FaceitClient;
import gg.cshighlite.match.MatchSyncService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Slf4j
@Service
@RequiredArgsConstructor
public class UserService {

    private final UserRepository users;
    private final FaceitClient faceit;
    private final MatchSyncService sync;

    /**
     * Called after FACEIT login: create or update the user, then import their recent matches.
     * Not one transaction on purpose: the user must be saved before the background sync starts.
     */
    public User onLogin(OAuth2User principal) {
        String faceitId = principal.getName();
        String nickname = attr(principal, "nickname", faceitId);

        User user = users.findByFaceitId(faceitId).orElseGet(User::new);
        user.setFaceitId(faceitId);
        user.setNickname(nickname);

        try {
            JsonNode player = faceit.getPlayer(faceitId);
            user.applyFaceitPlayer(player); // nickname, avatar, Steam ID, FACEIT level and ELO
        } catch (Exception e) {
            log.warn("Could not load FACEIT player {}: {}", faceitId, e.getMessage());
        }

        User saved = users.save(user);
        sync.syncUserAsync(saved.getId());
        return saved;
    }

    public User current(OAuth2User principal) {
        if (principal == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        return users.findByFaceitId(principal.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
    }

    private static String attr(OAuth2User p, String name, String fallback) {
        Object v = p.getAttributes().get(name);
        return v == null ? fallback : v.toString();
    }
}
