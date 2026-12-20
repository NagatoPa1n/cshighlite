package gg.cshighlite.web;

import gg.cshighlite.user.User;
import gg.cshighlite.user.UserRepository;
import gg.cshighlite.user.UserService;
import gg.cshighlite.web.Dtos.MeDto;
import gg.cshighlite.web.Dtos.UpdateMeRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class MeController {

    private final UserService userService;
    private final UserRepository users;
    private final gg.cshighlite.config.AppProperties props;

    /** Call once on page load: sets the XSRF-TOKEN cookie the website sends back on POST/PATCH. */
    @GetMapping("/csrf")
    public Map<String, String> csrf(CsrfToken token) {
        return Map.of("headerName", token.getHeaderName(), "token", token.getToken());
    }

    @GetMapping("/me")
    public MeDto me(@AuthenticationPrincipal OAuth2User principal) {
        User user = userService.current(principal);
        return MeDto.of(user, props.payments().isAdmin(user.getNickname()));
    }

    @PatchMapping("/me")
    public MeDto update(@AuthenticationPrincipal OAuth2User principal, @RequestBody UpdateMeRequest req) {
        User user = userService.current(principal);
        if (req.autoImport() != null) {
            user.setAutoImport(req.autoImport());
        }
        return MeDto.of(users.save(user), props.payments().isAdmin(user.getNickname()));
    }
}
