package gg.cshighlite.payment;

import gg.cshighlite.config.AppProperties;
import gg.cshighlite.user.User;
import gg.cshighlite.user.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.Set;

/** "Go Pro" on the website: price, start a Payme checkout, and the order status after paying. */
@RestController
@RequestMapping("/api/payments")
@RequiredArgsConstructor
public class PaymentController {

    private final UserService userService;
    private final PaymentOrderRepository orders;
    private final AppProperties props;

    public record PaymentConfig(boolean payme, long proMonthSom, int proDays) {}

    public record CheckoutRequest(String provider, Integer months, String lang) {}

    public record CheckoutResponse(Long orderId, String url) {}

    public record OrderDto(Long id, String status, int months, long amountSom, Instant paidAt, String plan, Instant proUntil) {}

    @GetMapping("/config")
    public PaymentConfig config() {
        var p = props.payments();
        return new PaymentConfig(p.payme().enabled(), p.proMonthTiyin() / 100, p.proDays());
    }

    /** Creates an order and returns the Payme page to send the user to. */
    @PostMapping("/checkout")
    public CheckoutResponse checkout(@AuthenticationPrincipal OAuth2User principal, @RequestBody CheckoutRequest req) {
        User user = userService.current(principal);
        var payme = props.payments().payme();
        if (req.provider() != null && !"payme".equalsIgnoreCase(req.provider())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown payment provider");
        }
        if (!payme.enabled()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Payments are not switched on yet");
        }
        if (user.getPlan() == User.Plan.PRO && user.getProUntil() == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "You already have Pro with no end date");
        }
        int months = req.months() == null ? 1 : req.months();
        if (!Set.of(1, 3, 12).contains(months)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "months must be 1, 3 or 12");
        }

        PaymentOrder order = new PaymentOrder();
        order.setUserId(user.getId());
        order.setProvider("PAYME");
        order.setMonths(months);
        order.setAmountTiyin(props.payments().proMonthTiyin() * months);
        orders.save(order);

        String lang = Set.of("ru", "uz", "en").contains(req.lang()) ? req.lang() : "uz";
        String back = props.frontendUrl() + "/pro/return?order=" + order.getId();
        String params = "m=" + payme.merchantId()
                + ";ac.order_id=" + order.getId()
                + ";a=" + order.getAmountTiyin()
                + ";l=" + lang
                + ";c=" + back
                + ";ct=3000";
        String base = payme.test() ? "https://checkout.test.paycom.uz/" : "https://checkout.paycom.uz/";
        String url = base + Base64.getEncoder().encodeToString(params.getBytes(StandardCharsets.UTF_8));
        return new CheckoutResponse(order.getId(), url);
    }

    /** The return page asks this until the payment shows up. Only the order's owner can read it. */
    @GetMapping("/orders/{id}")
    public OrderDto order(@AuthenticationPrincipal OAuth2User principal, @PathVariable Long id) {
        User user = userService.current(principal);
        PaymentOrder order = orders.findById(id)
                .filter(o -> o.getUserId().equals(user.getId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        boolean pro = user.getPlan() == User.Plan.PRO;
        return new OrderDto(order.getId(), order.getStatus().name(), order.getMonths(), order.getAmountTiyin() / 100,
                order.getPaidAt(), user.getPlan().name(), pro ? user.getProUntil() : null);
    }
}
