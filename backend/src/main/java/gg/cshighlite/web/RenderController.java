package gg.cshighlite.web;

import gg.cshighlite.render.RenderJob;
import gg.cshighlite.render.RenderJobRepository;
import gg.cshighlite.render.RenderService;
import gg.cshighlite.render.SseHub;
import gg.cshighlite.user.User;
import gg.cshighlite.user.UserService;
import gg.cshighlite.web.Dtos.CreateClipsRequest;
import gg.cshighlite.web.Dtos.CreateFragmovieRequest;
import gg.cshighlite.web.Dtos.RenderDto;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class RenderController {

    private final UserService userService;
    private final RenderService renders;
    private final RenderJobRepository jobs;
    private final SseHub sse;

    /** "Render N clips" on the match page: one video per highlight. */
    @PostMapping("/renders/clips")
    public List<RenderDto> clips(@AuthenticationPrincipal OAuth2User principal,
                                 @Valid @RequestBody CreateClipsRequest req) {
        User user = userService.current(principal);
        return renders.createClips(user, req.highlightIds(), req.options()).stream()
                .map(j -> RenderDto.of(j)).toList();
    }

    /** "Render fragmovie": one video from several highlights in order. */
    @PostMapping("/renders/fragmovie")
    public RenderDto fragmovie(@AuthenticationPrincipal OAuth2User principal,
                               @Valid @RequestBody CreateFragmovieRequest req) {
        User user = userService.current(principal);
        return RenderDto.of(renders.createFragmovie(user, req.highlightIds(), req.title(), req.options()));
    }

    @GetMapping("/renders/{id}")
    public RenderDto get(@AuthenticationPrincipal OAuth2User principal, @PathVariable UUID id) {
        RenderJob job = renders.get(userService.current(principal), id);
        return RenderDto.of(job, renders.videoUrl(job), renders.downloadUrl(job), renders.thumbnailUrl(job));
    }

    /** Delete button on My clips and the video page. */
    @DeleteMapping("/renders/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal OAuth2User principal, @PathVariable UUID id) {
        renders.delete(userService.current(principal), id);
    }

    /** Live progress for the "Rendering…" screen. */
    @GetMapping(path = "/renders/{id}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter events(@AuthenticationPrincipal OAuth2User principal, @PathVariable UUID id) {
        renders.get(userService.current(principal), id); // ownership check
        return sse.subscribe(id);
    }

    /** "My clips": finished videos, newest first. */
    @GetMapping("/clips")
    public List<RenderDto> clips(@AuthenticationPrincipal OAuth2User principal,
                                 @RequestParam(defaultValue = "50") int limit) {
        User user = userService.current(principal);
        return jobs.findByUserIdAndStatusAndDeletedAtIsNullOrderByCreatedAtDesc(user.getId(), RenderJob.Status.DONE,
                        PageRequest.of(0, Math.min(limit, 200)))
                .stream().map(j -> RenderDto.of(j, renders.videoUrl(j), renders.downloadUrl(j), renders.thumbnailUrl(j))).toList();
    }

    /** All render jobs, including ones still in progress. */
    @GetMapping("/renders")
    public List<RenderDto> list(@AuthenticationPrincipal OAuth2User principal) {
        User user = userService.current(principal);
        return jobs.findByUserIdAndDeletedAtIsNullOrderByCreatedAtDesc(user.getId(), PageRequest.of(0, 50))
                .stream().map(j -> RenderDto.of(j)).toList();
    }
}
