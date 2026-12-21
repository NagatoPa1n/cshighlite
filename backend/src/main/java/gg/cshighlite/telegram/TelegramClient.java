package gg.cshighlite.telegram;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import gg.cshighlite.config.AppProperties;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/** Telegram Bot API calls (https://core.telegram.org/bots/api). The token never appears in logs. */
@Slf4j
@Component
public class TelegramClient {

    private final AppProperties props;
    private final ObjectMapper json;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(20)).build();
    /** For tests: the Bot API address (normally https://api.telegram.org). */
    String apiBase = "https://api.telegram.org";

    public TelegramClient(AppProperties props, ObjectMapper json) {
        this.props = props;
        this.json = json;
    }

    private String url(String method) {
        return apiBase + "/bot" + props.telegram().botToken() + "/" + method;
    }

    /** A Bot API method with a JSON body. Returns the "result", or throws with Telegram's description. */
    public JsonNode call(String method, Map<String, ?> body) {
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create(url(method)))
                    .timeout(Duration.ofSeconds(30))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
                    .build();
            return result(method, http.send(req, HttpResponse.BodyHandlers.ofString()));
        } catch (IOException e) {
            throw new IllegalStateException("Telegram " + method + " failed: " + e.getMessage());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Telegram " + method + " interrupted");
        }
    }

    /** A method with files (sendVideo): text fields plus files as {name -> FilePart}. */
    public JsonNode multipart(String method, Map<String, String> fields, Map<String, FilePart> files) {
        String boundary = "----cshl" + UUID.randomUUID().toString().replace("-", "");
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        try {
            for (var f : fields.entrySet()) {
                if (f.getValue() == null) continue;
                body.write(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + f.getKey() + "\"\r\n\r\n")
                        .getBytes(StandardCharsets.UTF_8));
                body.write(f.getValue().getBytes(StandardCharsets.UTF_8));
                body.write("\r\n".getBytes(StandardCharsets.UTF_8));
            }
            for (var f : files.entrySet()) {
                FilePart p = f.getValue();
                body.write(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + f.getKey()
                        + "\"; filename=\"" + p.filename() + "\"\r\nContent-Type: " + p.contentType() + "\r\n\r\n")
                        .getBytes(StandardCharsets.UTF_8));
                body.write(p.bytes());
                body.write("\r\n".getBytes(StandardCharsets.UTF_8));
            }
            body.write(("--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
            HttpRequest req = HttpRequest.newBuilder(URI.create(url(method)))
                    .timeout(Duration.ofMinutes(5))
                    .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                    .POST(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray()))
                    .build();
            return result(method, http.send(req, HttpResponse.BodyHandlers.ofString()));
        } catch (IOException e) {
            throw new IllegalStateException("Telegram " + method + " failed: " + e.getMessage());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Telegram " + method + " interrupted");
        }
    }

    private JsonNode result(String method, HttpResponse<String> res) throws IOException {
        JsonNode body = json.readTree(res.body());
        if (!body.path("ok").asBoolean(false)) {
            throw new IllegalStateException("Telegram " + method + ": " + body.path("description").asText("HTTP " + res.statusCode()));
        }
        return body.path("result");
    }

    public record FilePart(String filename, String contentType, byte[] bytes) {}

    /** Small helper for JSON bodies with nulls left out. */
    public static Map<String, Object> body(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i + 1 < kv.length; i += 2) if (kv[i + 1] != null) m.put((String) kv[i], kv[i + 1]);
        return m;
    }
}
