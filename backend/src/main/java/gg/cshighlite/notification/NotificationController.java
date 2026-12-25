package gg.cshighlite.notification;

import gg.cshighlite.user.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** The signed-in player's bell. */
@RestController
@RequestMapping("/api/notifications")
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationService notifications;
    private final UserService userService;

    @GetMapping
    public List<NotificationService.Item> list(@AuthenticationPrincipal OAuth2User principal) {
        return notifications.list(userService.current(principal).getId());
    }

    public record Seen(long upTo) {}

    @PostMapping("/seen")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void seen(@AuthenticationPrincipal OAuth2User principal, @RequestBody Seen body) {
        notifications.seen(userService.current(principal).getId(), body.upTo());
    }
}
