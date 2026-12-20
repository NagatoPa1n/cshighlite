package gg.cshighlite.stats;

import gg.cshighlite.config.AppProperties;
import gg.cshighlite.user.User;
import gg.cshighlite.user.UserService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Website visits, counted on our own server. The page reports each page it shows (POST /api/stats/visit);
 * the owner sees the totals on /admin/stats. No cookies and no IP addresses are stored: a visitor is a
 * hash of IP + browser + the date, which changes every day, so people can be counted per day only.
 */
@Slf4j
@RestController
@RequiredArgsConstructor
public class StatsController {

    public static final String VISIT = "/api/stats/visit";
    static final ZoneId TASHKENT = ZoneId.of("Asia/Tashkent");
    private static final Set<String> SOURCES = Set.of(
            "instagram", "google", "telegram", "tiktok", "youtube", "faceit", "github", "yandex", "facebook",
            "twitch", "discord", "vk", "direct", "other");
    private static final Pattern BOT = Pattern.compile(
            "(?i)bot|crawl|spider|slurp|preview|facebookexternalhit|headless|curl|wget|python|java/|monitor|lighthouse");

    private final JdbcTemplate jdbc;
    private final UserService userService;
    private final AppProperties props;

    public record Visit(String path, String source, Boolean landing) {}

    @PostMapping(VISIT)
    public ResponseEntity<Void> visit(@RequestBody Visit v, HttpServletRequest request,
                                      @AuthenticationPrincipal OAuth2User principal) {
        String ua = Objects.toString(request.getHeader("User-Agent"), "");
        if (ua.isBlank() || BOT.matcher(ua).find() || v == null || v.path() == null) return ResponseEntity.noContent().build();
        Long userId = null;
        if (principal != null) {
            try {
                User me = userService.current(principal);
                if (props.payments().isAdmin(me.getNickname())) return ResponseEntity.noContent().build(); // not counting the owner
                userId = me.getId();
            } catch (RuntimeException ignored) {
                // signed-out or unknown user: counted without a user
            }
        }
        String path = cleanPath(v.path());
        String source = SOURCES.contains(v.source()) ? v.source() : "other";
        LocalDate day = LocalDate.now(TASHKENT);
        jdbc.update("INSERT INTO page_views (day, path, source, landing, visitor, user_id) VALUES (?,?,?,?,?,?)",
                day, path, source, Boolean.TRUE.equals(v.landing()), visitor(request.getRemoteAddr(), ua, day), userId);
        return ResponseEntity.noContent().build();
    }

    /** "/matches/123?x=1" -> "/matches/:id"; long or odd paths are cut. */
    static String cleanPath(String p) {
        String path = p.split("[?#]", 2)[0];
        if (!path.startsWith("/")) path = "/" + path;
        path = path.replaceAll("/\\d+(?=/|$)", "/:id").replaceAll("/[0-9a-fA-F-]{16,}(?=/|$)", "/:id");
        return path.length() > 120 ? path.substring(0, 120) : path;
    }

    private String visitor(String ip, String ua, LocalDate day) {
        try {
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            String salt = Objects.toString(props.storage().secretKey(), "cshighlite");
            byte[] h = sha.digest((salt + "|" + day + "|" + ip + "|" + ua).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(h, 0, 12);
        } catch (Exception e) {
            return "unknown";
        }
    }

    public record Day(String day, long views, long visitors, long signups, long renders) {}
    public record Count(String name, long count) {}
    public record Period(long views, long visitors) {}
    public record Stats(Period today, Period week, Period month, List<Day> days, List<Count> sources,
                        List<Count> pages, long usersTotal, long rendersTotal, long proUsers) {}

    /** The owner's numbers: per day for the last `days` days, where visitors came from, top pages. */
    @GetMapping("/api/admin/stats")
    public Stats stats(@AuthenticationPrincipal OAuth2User principal, @RequestParam(defaultValue = "30") int days) {
        User me = userService.current(principal);
        if (!props.payments().isAdmin(me.getNickname())) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        int n = Math.max(1, Math.min(days, 180));
        LocalDate today = LocalDate.now(TASHKENT);
        LocalDate from = today.minusDays(n - 1);

        Map<LocalDate, long[]> byDay = new TreeMap<>();
        for (LocalDate d = from; !d.isAfter(today); d = d.plusDays(1)) byDay.put(d, new long[4]);
        jdbc.query("SELECT day, count(*), count(DISTINCT visitor) FROM page_views WHERE day >= ? GROUP BY day",
                rs -> { long[] a = byDay.get(rs.getDate(1).toLocalDate()); if (a != null) { a[0] = rs.getLong(2); a[1] = rs.getLong(3); } }, from);
        jdbc.query("SELECT (created_at AT TIME ZONE 'Asia/Tashkent')::date AS d, count(*) FROM users " +
                        "WHERE created_at >= ? GROUP BY d",
                rs -> { long[] a = byDay.get(rs.getDate(1).toLocalDate()); if (a != null) a[2] = rs.getLong(2); },
                java.sql.Timestamp.from(from.atStartOfDay(TASHKENT).toInstant()));
        jdbc.query("SELECT (created_at AT TIME ZONE 'Asia/Tashkent')::date AS d, count(*) FROM render_jobs " +
                        "WHERE created_at >= ? GROUP BY d",
                rs -> { long[] a = byDay.get(rs.getDate(1).toLocalDate()); if (a != null) a[3] = rs.getLong(2); },
                java.sql.Timestamp.from(from.atStartOfDay(TASHKENT).toInstant()));
        List<Day> dayList = byDay.entrySet().stream()
                .map(e -> new Day(e.getKey().toString(), e.getValue()[0], e.getValue()[1], e.getValue()[2], e.getValue()[3]))
                .toList();

        // Where visits came from: each visitor's first page of the day decides.
        List<Count> sources = jdbc.query(
                "SELECT source, count(DISTINCT visitor) FROM page_views WHERE day >= ? AND landing GROUP BY source ORDER BY 2 DESC",
                (rs, i) -> new Count(rs.getString(1), rs.getLong(2)), from);
        List<Count> pages = jdbc.query(
                "SELECT path, count(*) FROM page_views WHERE day >= ? GROUP BY path ORDER BY 2 DESC LIMIT 12",
                (rs, i) -> new Count(rs.getString(1), rs.getLong(2)), from);

        return new Stats(period(today, today), period(today.minusDays(6), today), period(today.minusDays(29), today),
                dayList, sources, pages,
                count("SELECT count(*) FROM users"), count("SELECT count(*) FROM render_jobs"),
                count("SELECT count(*) FROM users WHERE pro_until > now()"));
    }

    private Period period(LocalDate from, LocalDate to) {
        return jdbc.queryForObject("SELECT count(*), count(DISTINCT visitor) FROM page_views WHERE day BETWEEN ? AND ?",
                (rs, i) -> new Period(rs.getLong(1), rs.getLong(2)), from, to);
    }

    private long count(String sql) {
        Long n = jdbc.queryForObject(sql, Long.class);
        return n == null ? 0 : n;
    }
}
