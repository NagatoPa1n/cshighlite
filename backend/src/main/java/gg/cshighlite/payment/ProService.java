package gg.cshighlite.payment;

import gg.cshighlite.config.AppProperties;
import gg.cshighlite.user.User;
import gg.cshighlite.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;

/** Turns Pro on after a payment and takes the time back after a refund. */
@Slf4j
@Service
@RequiredArgsConstructor
public class ProService {

    private final UserRepository users;
    private final AppProperties props;

    private Duration paidTime(PaymentOrder order) {
        return Duration.ofDays((long) props.payments().proDays() * order.getMonths());
    }

    /** Adds the bought time. Paying again while Pro is active extends it from the current end date. */
    public void grant(PaymentOrder order) {
        User user = users.findById(order.getUserId()).orElse(null);
        if (user == null) {
            log.warn("Paid order {} has no user {}", order.getId(), order.getUserId());
            return;
        }
        if (user.getPlan() == User.Plan.PRO && user.getProUntil() == null) {
            log.info("User {} already has Pro with no end date; order {} recorded only", user.getId(), order.getId());
            return;
        }
        Instant now = Instant.now();
        Instant from = user.getProUntil() != null && user.getProUntil().isAfter(now) ? user.getProUntil() : now;
        user.setPlan(User.Plan.PRO);
        user.setProUntil(from.plus(paidTime(order)));
        users.save(user);
        log.info("Pro for user {} until {} (order {})", user.getId(), user.getProUntil(), order.getId());
    }

    /** After a refund: removes the time that order bought. */
    public void revoke(PaymentOrder order) {
        User user = users.findById(order.getUserId()).orElse(null);
        if (user == null || user.getProUntil() == null) return;
        user.setProUntil(user.getProUntil().minus(paidTime(order)));
        users.save(user);
        log.info("Refund: Pro for user {} now ends {} (order {})", user.getId(), user.getProUntil(), order.getId());
    }
}
