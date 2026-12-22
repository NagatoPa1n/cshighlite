package gg.cshighlite.payment;

import gg.cshighlite.config.AppProperties;
import gg.cshighlite.user.User;
import gg.cshighlite.user.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Set;

/** "Go Pro" on the website: price, start a Payme or Click payment, and the order status after paying. */
@RestController
@RequestMapping("/api/payments")
@RequiredArgsConstructor
public class PaymentController {

    private final UserService userService;
    private final PaymentOrderRepository orders;
    private final AppProperties props;

    public record PaymentConfig(boolean payme, boolean click, boolean clickAuto, String clickPayUrl, long proMonthSom, int proDays) {}

    public record CheckoutRequest(String provider, Integer months, String lang) {}

    /** url: the Payme or Click page to open; null for Click by QR (the website shows the QR page for orderId). */
    public record CheckoutResponse(Long orderId, String url, String provider, String code) {}

    public record OrderDto(Long id, String status, String provider, String code, int months, long amountSom,
                           Instant createdAt, Instant claimedAt, Instant paidAt, String plan, Instant proUntil) {

        static OrderDto of(PaymentOrder o, User user) {
            boolean pro = user.getPlan() == User.Plan.PRO;
            return new OrderDto(o.getId(), o.getStatus().name(), o.getProvider(), o.getCode(), o.getMonths(),
                    o.getAmountTiyin() / 100, o.getCreatedAt(), o.getClaimedAt(), o.getPaidAt(),
                    user.getPlan().name(), pro ? user.getProUntil() : null);
        }
    }

    @GetMapping("/config")
    public PaymentConfig config() {
        var p = props.payments();
        var click = p.click();
        boolean clickOn = click != null && click.on();
        return new PaymentConfig(p.payme().enabled(), clickOn, clickOn && click.auto(),
                clickOn && click.payUrl() != null && !click.payUrl().isBlank() ? click.payUrl() : null,
                p.proMonthTiyin() / 100, p.proDays());
    }

    /** Creates an order and returns the Payme or Click page to open (none for Click by QR: the website shows the code). */
    @PostMapping("/checkout")
    public CheckoutResponse checkout(@AuthenticationPrincipal OAuth2User principal, @RequestBody CheckoutRequest req) {
        User user = userService.current(principal);
        String provider = req.provider() == null ? "payme" : req.provider().toLowerCase();
        if (!provider.equals("payme") && !provider.equals("click")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown payment provider");
        }
        var payme = props.payments().payme();
        var click = props.payments().click();
        if (provider.equals("payme") && !payme.enabled() || provider.equals("click") && (click == null || !click.on())) {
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
        order.setProvider(provider.toUpperCase());
        order.setMonths(months);
        order.setAmountTiyin(props.payments().proMonthTiyin() * months);
        orders.save(order);

        if (provider.equals("click")) {
            String page = click.auto()
                    ? ClickService.payUrl(click, order, props.frontendUrl() + "/pro/return?order=" + order.getId()) : null;
            return new CheckoutResponse(order.getId(), page, "CLICK", order.getCode());
        }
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
        return new CheckoutResponse(order.getId(), url, "PAYME", order.getCode());
    }

    /** Click: the user says they paid. The owner then checks Click Business and confirms or rejects. */
    @PostMapping("/orders/{id}/paid")
    public OrderDto claimPaid(@AuthenticationPrincipal OAuth2User principal, @PathVariable Long id) {
        User user = userService.current(principal);
        PaymentOrder order = own(user, id);
        if (!"CLICK".equals(order.getProvider())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Only Click payments are confirmed by hand");
        }
        if (props.payments().click().auto()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Click confirms this payment by itself");
        }
        if (order.getStatus() == PaymentOrder.Status.NEW) {
            order.setStatus(PaymentOrder.Status.WAITING);
            order.setClaimedAt(Instant.now());
            orders.save(order);
        }
        return OrderDto.of(order, user);
    }

    /** The user's Click payment that is still being checked, if any (204 when none). */
    @GetMapping("/orders/waiting")
    public ResponseEntity<OrderDto> waiting(@AuthenticationPrincipal OAuth2User principal) {
        User user = userService.current(principal);
        return orders.findFirstByUserIdAndStatusInOrderByCreatedAtDesc(user.getId(), List.of(PaymentOrder.Status.WAITING))
                .map(o -> ResponseEntity.ok(OrderDto.of(o, user)))
                .orElse(ResponseEntity.noContent().build());
    }

    private PaymentOrder own(User user, Long id) {
        return orders.findById(id)
                .filter(o -> o.getUserId().equals(user.getId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    /** The return page asks this until the payment shows up. Only the order's owner can read it. */
    @GetMapping("/orders/{id}")
    public OrderDto order(@AuthenticationPrincipal OAuth2User principal, @PathVariable Long id) {
        User user = userService.current(principal);
        return OrderDto.of(own(user, id), user);
    }
}
