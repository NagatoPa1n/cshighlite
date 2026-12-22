package gg.cshighlite.payment;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.function.Function;

/**
 * The two addresses Click calls (set them for the service in the Click merchant cabinet):
 * https://cshighlite.uz/api/payments/click/prepare
 * https://cshighlite.uz/api/payments/click/complete
 * Click sends form fields and signs them (ClickService checks that). Always answers HTTP 200 with JSON.
 */
@Slf4j
@RestController
@RequiredArgsConstructor
public class ClickController {

    public static final String CALLBACKS = "/api/payments/click/*";

    private final ClickService click;

    @PostMapping(value = "/api/payments/click/prepare", produces = MediaType.APPLICATION_JSON_VALUE)
    public Map<String, Object> prepare(@RequestParam Map<String, String> fields) {
        return safely(fields, "merchant_prepare_id", click::prepare);
    }

    @PostMapping(value = "/api/payments/click/complete", produces = MediaType.APPLICATION_JSON_VALUE)
    public Map<String, Object> complete(@RequestParam Map<String, String> fields) {
        return safely(fields, "merchant_confirm_id", click::complete);
    }

    /** On our own failure nothing is saved and Click gets an error, so it asks again. */
    private static Map<String, Object> safely(Map<String, String> fields, String idField,
                                              Function<Map<String, String>, Map<String, Object>> call) {
        try {
            return call.apply(fields);
        } catch (RuntimeException e) {
            log.error("Click call failed", e);
            Map<String, Object> r = ClickService.reply(fields, idField, null, -7);
            r.put("error_note", "Failed to update order");
            return r;
        }
    }
}
