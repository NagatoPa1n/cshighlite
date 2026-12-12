package gg.cshighlite.web;

import gg.cshighlite.highlight.Highlight;
import gg.cshighlite.highlight.HighlightRepository;
import gg.cshighlite.match.Match;
import gg.cshighlite.match.MapImageService;
import gg.cshighlite.match.MatchImportService;
import gg.cshighlite.match.MatchRepository;
import gg.cshighlite.match.MatchSyncService;
import gg.cshighlite.replay.CutService;
import gg.cshighlite.replay.ReplayStore;
import gg.cshighlite.user.User;
import gg.cshighlite.user.UserService;
import gg.cshighlite.web.Dtos.CreateCutRequest;
import gg.cshighlite.web.Dtos.HighlightDto;
import gg.cshighlite.web.Dtos.MatchDto;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class MatchController {

    private static final int TICK_RATE = 64;

    private final UserService userService;
    private final MatchRepository matches;
    private final HighlightRepository highlights;
    private final MatchSyncService sync;
    private final MatchImportService importer;
    private final MapImageService mapImages;
    private final ReplayStore replays;
    private final CutService cuts;

    /** The signed-in player's matches, newest first, with their own highlight count. */
    @GetMapping("/matches")
    @Transactional(readOnly = true)
    public List<MatchDto> list(@AuthenticationPrincipal OAuth2User principal,
                               @RequestParam(defaultValue = "30") int limit) {
        User user = userService.current(principal);
        Map<String, String> images = mapImages.all();
        return matches.findForUser(user.getId(), PageRequest.of(0, Math.min(limit, 100))).stream()
                .map(m -> MatchDto.of(m, mine(m, user), images.get(m.getMapName())))
                .toList();
    }

    /** "Sync now" button. */
    @PostMapping("/matches/sync")
    public Map<String, String> syncNow(@AuthenticationPrincipal OAuth2User principal) {
        User user = userService.current(principal);
        sync.syncUserAsync(user.getId());
        return Map.of("status", "started");
    }

    /** Parses all of the player's stored demos again, so new highlight rules apply to old matches. */
    @PostMapping("/matches/reparse")
    public Map<String, Integer> reparseAll(@AuthenticationPrincipal OAuth2User principal) {
        User user = userService.current(principal);
        int queued = 0;
        for (Match m : matches.findForUser(user.getId(), PageRequest.of(0, 100))) {
            if (importer.reparse(m.getId())) queued++;
        }
        return Map.of("queued", queued);
    }

    /** Fallback while FACEIT Downloads API access is pending: upload a .dem file. */
    @PostMapping("/matches/upload")
    public Map<String, Long> upload(@AuthenticationPrincipal OAuth2User principal,
                                    @RequestParam("file") MultipartFile file) throws IOException {
        User user = userService.current(principal);
        String name = file.getOriginalFilename() == null ? "" : file.getOriginalFilename().toLowerCase();
        if (!(name.endsWith(".dem") || name.endsWith(".dem.gz") || name.endsWith(".dem.zst"))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Upload a .dem, .dem.gz or .dem.zst file");
        }
        return Map.of("matchId", importer.importUpload(file, user.getId()));
    }

    @GetMapping("/matches/{id}")
    @Transactional(readOnly = true)
    public MatchDto get(@AuthenticationPrincipal OAuth2User principal, @PathVariable Long id) {
        User user = userService.current(principal);
        Match m = owned(user, id);
        return MatchDto.of(m, mine(m, user), m.getMapName() == null ? null : mapImages.all().get(m.getMapName()));
    }

    /**
     * 2D replay of one match: player positions, kills, grenades and the bomb for every round.
     * Sent gzipped as stored; browsers unpack it. 404 when the demo was parsed before replays existed
     * (parse it again with "Re-scan").
     */
    @GetMapping("/matches/{id}/replay")
    @Transactional(readOnly = true)
    public ResponseEntity<byte[]> replay(@AuthenticationPrincipal OAuth2User principal, @PathVariable Long id) {
        User user = userService.current(principal);
        Match m = owned(user, id);
        if (m.getReplayKey() == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No 2D replay for this match yet");
        }
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_JSON)
                .header(HttpHeaders.CONTENT_ENCODING, "gzip")
                .cacheControl(CacheControl.maxAge(1, TimeUnit.HOURS).cachePrivate())
                .body(replays.loadGzipped(m.getReplayKey()));
    }

    /**
     * Saves a clip the player cut in the 2D replay as a highlight of the match (type CUSTOM), so it can
     * be rendered like any other: POST /api/renders/clips with the returned id.
     */
    @PostMapping("/matches/{id}/cuts")
    @Transactional
    public HighlightDto createCut(@AuthenticationPrincipal OAuth2User principal, @PathVariable Long id,
                                  @jakarta.validation.Valid @RequestBody CreateCutRequest req) {
        User user = userService.current(principal);
        Match m = owned(user, id);
        return HighlightDto.of(cuts.create(m, req.round(), req.startTick(), req.endTick(), req.steamId(), req.title()), TICK_RATE);
    }

    /** Highlights of one match. mine=true (default) shows only the signed-in player's. */
    @GetMapping("/matches/{id}/highlights")
    @Transactional(readOnly = true)
    public List<HighlightDto> matchHighlights(@AuthenticationPrincipal OAuth2User principal,
                                              @PathVariable Long id,
                                              @RequestParam(defaultValue = "true") boolean mine) {
        User user = userService.current(principal);
        Match m = owned(user, id);
        List<Highlight> list = (mine && user.getSteamId() != null)
                ? highlights.findByMatchIdAndSteamIdOrderByScoreDesc(m.getId(), user.getSteamId())
                : highlights.findByMatchIdOrderByScoreDesc(m.getId());
        return list.stream().map(h -> HighlightDto.of(h, TICK_RATE)).toList();
    }

    /** The player's best highlights across all matches (fragmovie library). */
    @GetMapping("/highlights")
    @Transactional(readOnly = true)
    public List<HighlightDto> best(@AuthenticationPrincipal OAuth2User principal,
                                   @RequestParam(defaultValue = "50") int limit) {
        User user = userService.current(principal);
        if (user.getSteamId() == null) return List.of();
        return highlights.findBestForUser(user.getId(), user.getSteamId(), PageRequest.of(0, Math.min(limit, 200)))
                .stream().map(h -> HighlightDto.of(h, TICK_RATE)).toList();
    }

    private Match owned(User user, Long id) {
        if (!matches.isLinked(user.getId(), id)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return matches.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    private List<Highlight> mine(Match m, User user) {
        if (user.getSteamId() == null || m.getStatus() != Match.Status.READY) return List.of();
        return highlights.findByMatchIdAndSteamIdOrderByScoreDesc(m.getId(), user.getSteamId());
    }
}
