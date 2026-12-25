package gg.cshighlite.render;

import com.fasterxml.jackson.databind.JsonNode;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * JSON contract with the Windows render workers (CS2 + HLAE + FFmpeg).
 * render.jobs   : backend -> worker (RenderJobMessage)
 * render.events : worker  -> backend (RenderEvent), sent several times per job
 * render.links  : worker  -> backend (LinksRequest), answered with RenderLinks
 */
public final class RenderMessages {

    private RenderMessages() {}

    public record RenderJobMessage(
            UUID jobId,
            String kind,            // CLIP or FRAGMOVIE
            String title,
            JsonNode options,       // format, camera, music, transitions, slowMotion, hideHud...
            List<Segment> segments, // in play order
            String videoUploadUrl,  // presigned PUT for the finished MP4
            String thumbnailUploadUrl,
            Outro outro,
            String telegramUploadUrl) {} // presigned PUT for a copy under Telegram's 50 MB bot limit; null = none         // end screen added after the last clip; null = none

    /**
     * End screen shown for {@code seconds} after the clip: the player's FACEIT level and ELO,
     * then the CSHighlite ad. Drawn by render-worker/endscreen/endscreen.html.
     */
    public record Outro(
            int seconds,
            String nickname,
            Integer level,      // 1-10, null if unknown
            Integer elo,        // null if unknown
            String levelColor,  // ring and number color for this level
            String clipLine,    // e.g. "ACE · Mirage · Round 14"
            String siteUrl,
            String accentColor) {}

    /** One highlight to record from one demo. */
    public record Segment(
            long highlightId,
            long matchId,
            String demoUrl,
            String mapName,
            String steamId,   // player whose POV to record
            String playerName, // in-game name; CS2 demos select the POV with spec_player <name>
            List<Integer> voiceSlots, // demo slots of the player and teammates; null = unknown
            int round,
            int startTick,
            int endTick,
            String label,
            List<List<Integer>> parts,  // [start, end] tick windows to record and join; null = startTick-endTick
            List<Integer> killTicks,    // ticks of the player's kills, for slow motion; null = unknown
            List<String> killVictims,   // in-game names of the killed players, same order; null = unknown
            List<VoiceLine> voice) {}   // who talked when around the clip (for subtitles); null = unknown

    /** One stretch of a player talking on voice chat, in demo ticks. team: "T" or "CT". */
    public record VoiceLine(String name, String team, int startTick, int endTick) {}

    /** status: RECORDING, ENCODING, DONE or FAILED; progress 0-100. */
    public record RenderEvent(UUID jobId, String status, int progress, String error) {}

    /** The worker's links ran out (the job waited long, or a finished video couldn't be uploaded): new ones, please. */
    public record LinksRequest(UUID jobId) {}

    /** gone: the job doesn't exist or the player deleted it. The links are null then, and when they couldn't be made. */
    public record RenderLinks(boolean gone, String status, String videoUploadUrl, String thumbnailUploadUrl,
                              String telegramUploadUrl, Map<Long, String> demoUrls) {}
}
