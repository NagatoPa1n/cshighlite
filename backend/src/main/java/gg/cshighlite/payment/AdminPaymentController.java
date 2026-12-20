package gg.cshighlite.payment;

import gg.cshighlite.config.AppProperties;
import gg.cshighlite.user.User;
import gg.cshighlite.user.UserRepository;
import gg.cshighlite.user.UserService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * Owner page for Click (self-employed) payments: the orders users say they paid, and
 * Confirm (Pro turns on) or Reject. Only FACEIT nicknames in app.payments.admin-nicknames.
 */
@Slf4j
@RestController
@RequestMapping("/api/admin/payments")
@RequiredArgsConstructor
public class AdminPaymentController {

    private final UserService userService;
    private final UserRepository users;
    private final PaymentOrderRepository orders;
    private final ProService pro;
    private final AppProperties props;

    public record AdminOrderDto(Long id, String code, String status, long amountSom, int months,
                                String nickname, String avatarUrl, Instant createdAt, Instant claimedAt,
                                Instant paidAt, Instant cancelledAt, String reviewedBy) {}

    /** Click orders of the last 30 days: waiting first (oldest first), then the rest (newest first). */
    @GetMapping
    public List<AdminOrderDto> list(@AuthenticationPrincipal OAuth2User principal) {
        admin(principal);
        Instant since = Instant.now().minus(Duration.ofDays(30));
        var all = orders.findByProviderAndStatusInAndCreatedAtAfterOrderByCreatedAtDesc("CLICK",
                List.of(PaymentOrder.Status.WAITING, PaymentOrder.Status.PAID, PaymentOrder.Status.CANCELLED), since);
        var waiting = all.stream().filter(o -> o.getStatus() == PaymentOrder.Status.WAITING)
                .sorted((a, b) -> a.getCreatedAt().compareTo(b.getCreatedAt())).toList();
        var rest = all.stream().filter(o -> o.getStatus() != PaymentOrder.Status.WAITING).toList();
        return java.util.stream.Stream.concat(waiting.stream(), rest.stream()).map(this::dto).toList();
    }

    /** The money is in Click Business: mark paid and turn Pro on. */
    @PostMapping("/{id}/confirm")
    @Transactional
    public AdminOrderDto confirm(@AuthenticationPrincipal OAuth2User principal, @PathVariable Long id) {
        User me = admin(principal);
        PaymentOrder order = clickOrder(id);
        if (order.getStatus() == PaymentOrder.Status.PAID) return dto(order);
        if (order.getStatus() != PaymentOrder.Status.WAITING && order.getStatus() != PaymentOrder.Status.NEW) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This order was already rejected");
        }
        order.setStatus(PaymentOrder.Status.PAID);
        order.setPaidAt(Instant.now());
        order.setReviewedBy(me.getNickname());
        orders.save(order);
        pro.grant(order);
        log.info("Click order {} confirmed by {}", order.getId(), me.getNickname());
        return dto(order);
    }

    /** No such payment in Click Business. */
    @PostMapping("/{id}/reject")
    @Transactional
    public AdminOrderDto reject(@AuthenticationPrincipal OAuth2User principal, @PathVariable Long id) {
        User me = admin(principal);
        PaymentOrder order = clickOrder(id);
        if (order.getStatus() == PaymentOrder.Status.CANCELLED) return dto(order);
        if (order.getStatus() == PaymentOrder.Status.PAID) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This order is already paid");
        }
        order.setStatus(PaymentOrder.Status.CANCELLED);
        order.setCancelledAt(Instant.now());
        order.setReviewedBy(me.getNickname());
        orders.save(order);
        log.info("Click order {} rejected by {}", order.getId(), me.getNickname());
        return dto(order);
    }

    private User admin(OAuth2User principal) {
        User user = userService.current(principal);
        if (!props.payments().isAdmin(user.getNickname())) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        return user;
    }

    private PaymentOrder clickOrder(Long id) {
        return orders.lockById(id)
                .filter(o -> "CLICK".equals(o.getProvider()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    private AdminOrderDto dto(PaymentOrder o) {
        User u = users.findById(o.getUserId()).orElse(null);
        return new AdminOrderDto(o.getId(), o.getCode(), o.getStatus().name(), o.getAmountTiyin() / 100, o.getMonths(),
                u == null ? "?" : u.getNickname(), u == null ? null : u.getAvatarUrl(), o.getCreatedAt(),
                o.getClaimedAt(), o.getPaidAt(), o.getCancelledAt(), o.getReviewedBy());
    }
}
