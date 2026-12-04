package gg.cshighlite.render;

import com.fasterxml.jackson.databind.JsonNode;

import java.util.List;
import java.util.UUID;

/**
 * JSON contract with the Windows render workers (CS2 + HLAE + FFmpeg).
 * render.jobs   : backend -> worker (RenderJobMessage)
 * render.events : worker  -> backend (RenderEvent), sent several times per job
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
            String thumbnailUploadUrl) {}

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
            String label) {}

    /** status: RECORDING, ENCODING, DONE or FAILED; progress 0-100. */
    public record RenderEvent(UUID jobId, String status, int progress, String error) {}
}
