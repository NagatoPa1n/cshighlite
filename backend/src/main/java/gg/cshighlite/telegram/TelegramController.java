package gg.cshighlite.telegram;

import com.fasterxml.jackson.databind.JsonNode;
import gg.cshighlite.user.User;
import gg.cshighlite.user.UserService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/** The bot's webhook (Telegram's servers) and the site's "link Telegram" calls (signed-in players). */
@Slf4j
@RestController
@RequiredArgsConstructor
public class TelegramController {

    public static final String WEBHOOK = "/api/telegram/webhook";

    private final TelegramService telegram;
    private final UserService userService;

    /** Updates from Telegram. Only accepted with our secret, so nobody else can post here. */
    @PostMapping(WEBHOOK)
    public ResponseEntity<Void> webhook(@RequestHeader(value = "X-Telegram-Bot-Api-Secret-Token", required = false) String secret,
                                        @RequestBody JsonNode update) {
        if (!telegram.enabled() || secret == null
                || !MessageDigest.isEqual(secret.getBytes(StandardCharsets.UTF_8), telegram.secret().getBytes(StandardCharsets.UTF_8))) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        telegram.onUpdate(update);
        return ResponseEntity.ok().build(); // always 200, or Telegram sends the update again and again
    }

    public record LinkInfo(boolean enabled, boolean linked, String username, String bot, String linkUrl) {}

    /** For the account menu: is Telegram linked, and the t.me link that links it. */
    @GetMapping("/api/telegram/link")
    public LinkInfo link(@AuthenticationPrincipal OAuth2User principal) {
        User me = userService.current(principal);
        if (!telegram.enabled()) return new LinkInfo(false, false, null, null, null);
        return new LinkInfo(true, me.getTelegramChatId() != null, me.getTelegramUsername(), telegram.botUsername(),
                telegram.linkUrl(me.getId()));
    }

    public record MiniAppLink(String initData) {}

    /** The site opened as the bot's Mini App while signed in: link that Telegram account. */
    @PostMapping("/api/telegram/miniapp")
    public LinkInfo miniApp(@AuthenticationPrincipal OAuth2User principal, @RequestBody MiniAppLink body) {
        User me = userService.current(principal);
        TelegramService.TgUser tg = telegram.verifyInitData(body == null ? null : body.initData());
        if (tg == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Not opened from @" + telegram.botUsername());
        User saved = telegram.link(me.getId(), tg.id(), tg.username(), tg.lang());
        return new LinkInfo(true, true, saved.getTelegramUsername(), telegram.botUsername(), telegram.linkUrl(me.getId()));
    }

    @DeleteMapping("/api/telegram/link")
    public LinkInfo unlink(@AuthenticationPrincipal OAuth2User principal) {
        User me = userService.current(principal);
        telegram.unlink(me.getId());
        return link(principal);
    }
}
