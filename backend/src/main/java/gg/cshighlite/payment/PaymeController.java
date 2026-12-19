package gg.cshighlite.payment;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import gg.cshighlite.config.AppProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The address Payme calls (set it in Payme Business as the cashbox endpoint):
 * https://cshighlite.uz/api/payments/payme
 * Payme signs in with HTTP Basic "Paycom:<cashbox key>". Always answers HTTP 200 with a JSON-RPC body.
 */
@Slf4j
@RestController
@RequiredArgsConstructor
public class PaymeController {

    private final PaymeService payme;
    private final AppProperties props;
    private final ObjectMapper json;

    @PostMapping(value = "/api/payments/payme", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> rpc(
            @RequestHeader(value = "Authorization", required = false) String auth,
            @RequestBody(required = false) byte[] body) {
        JsonNode request = null;
        try {
            request = json.readTree(body == null ? new byte[0] : body);
        } catch (Exception ignored) {
            // answered below as a parse error
        }
        Object id = request != null && request.has("id") ? json.convertValue(request.get("id"), Object.class) : null;
        try {
            if (request == null || !request.isObject()) {
                throw new PaymeException(PaymeException.PARSE_ERROR, "Ошибка разбора JSON", "JSON xato", "Parse error", null);
            }
            if (!authorized(auth)) throw PaymeException.noAccess();
            Map<String, Object> result = payme.handle(request.path("method").asText(null), request.get("params"));
            return ResponseEntity.ok(reply(id, "result", result));
        } catch (PaymeException e) {
            return ResponseEntity.ok(reply(id, "error", e.toError()));
        } catch (Exception e) {
            log.error("Payme call failed", e);
            PaymeException sys = new PaymeException(PaymeException.SYSTEM_ERROR, "Системная ошибка",
                    "Tizim xatosi", "System error", null);
            return ResponseEntity.ok(reply(id, "error", sys.toError()));
        }
    }

    private static Map<String, Object> reply(Object id, String key, Object value) {
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("jsonrpc", "2.0");
        r.put("id", id);
        r.put(key, value);
        return r;
    }

    /** Checks "Basic base64(Paycom:key)" in constant time. Off (always false) until the key is set. */
    boolean authorized(String header) {
        var cfg = props.payments().payme();
        if (!cfg.enabled() || header == null || !header.startsWith("Basic ")) return false;
        String decoded;
        try {
            decoded = new String(Base64.getDecoder().decode(header.substring(6).trim()), StandardCharsets.UTF_8);
        } catch (IllegalArgumentException e) {
            return false;
        }
        int colon = decoded.indexOf(':');
        if (colon < 0) return false;
        byte[] given = decoded.substring(colon + 1).getBytes(StandardCharsets.UTF_8);
        byte[] expected = cfg.key().getBytes(StandardCharsets.UTF_8);
        return MessageDigest.isEqual(given, expected);
    }
}
