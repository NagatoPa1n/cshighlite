package gg.cshighlite.faceit;

import com.fasterxml.jackson.databind.JsonNode;
import gg.cshighlite.config.AppProperties;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Map;

/**
 * Talks to the FACEIT Data API (match info, match history) and the
 * Downloads API (signed demo URLs). Both use the server-side API key.
 */
@Component
public class FaceitClient {

    private static final Duration TIMEOUT = Duration.ofSeconds(20);

    private final WebClient data;
    private final WebClient downloads;
    private final HttpClient http = HttpClient.newBuilder()
            .followRedirects(HttpClient.Redirect.NORMAL)
            .connectTimeout(Duration.ofSeconds(20))
            .build();

    public FaceitClient(WebClient.Builder builder, AppProperties props) {
        String auth = "Bearer " + props.faceit().apiKey();
        this.data = builder.clone()
                .baseUrl(props.faceit().dataBaseUrl())
                .defaultHeader(HttpHeaders.AUTHORIZATION, auth)
                .build();
        // The Downloads API takes its own token (Downloads API scope); without one, the API key.
        this.downloads = builder.clone()
                .baseUrl(props.faceit().downloadBaseUrl())
                .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + props.faceit().downloadsAuth())
                .build();
    }

    /** GET /players/{id}: nickname, avatar, games.cs2.game_player_id (SteamID64). */
    public JsonNode getPlayer(String playerId) {
        return data.get().uri("/players/{id}", playerId)
                .retrieve().bodyToMono(JsonNode.class).block(TIMEOUT);
    }

    /** GET /players/{id}/history?game=cs2: the player's latest matches. */
    public JsonNode getHistory(String playerId, int limit) {
        return data.get()
                .uri(b -> b.path("/players/{id}/history")
                        .queryParam("game", "cs2")
                        .queryParam("offset", 0)
                        .queryParam("limit", limit)
                        .build(playerId))
                .retrieve().bodyToMono(JsonNode.class).block(TIMEOUT);
    }

    /** GET /matches/{id}: map, score, status and demo_url (a private cloud resource URL). */
    public JsonNode getMatch(String matchId) {
        return data.get().uri("/matches/{id}", matchId)
                .retrieve().bodyToMono(JsonNode.class).block(TIMEOUT);
    }

    /**
     * Downloads API: exchanges the demo's resource URL for a short-lived signed URL.
     * Needs Downloads API access approved by FACEIT.
     */
    public String getSignedDemoUrl(String resourceUrl) {
        JsonNode body = downloads.post().uri("/demos/download")
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue(Map.of("resource_url", resourceUrl))
                .retrieve().bodyToMono(JsonNode.class).block(TIMEOUT);
        if (body == null) {
            throw new IllegalStateException("Empty response from FACEIT Downloads API");
        }
        // Accept both {"payload":{"download_url":...}} and {"download_url":...}
        JsonNode url = body.path("payload").path("download_url");
        if (url.isMissingNode() || url.isNull()) {
            url = body.path("download_url");
        }
        if (!url.isTextual()) {
            throw new IllegalStateException("No download_url in FACEIT response: " + body);
        }
        return url.asText();
    }

    /** Streams a file (signed demo URL) to disk. */
    public void downloadTo(String url, Path target) throws IOException, InterruptedException {
        HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofMinutes(10))
                .GET().build();
        HttpResponse<Path> res = http.send(req, HttpResponse.BodyHandlers.ofFile(target));
        if (res.statusCode() / 100 != 2) {
            throw new IOException("Demo download failed with HTTP " + res.statusCode());
        }
    }
}
