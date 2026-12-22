package gg.cshighlite.payment;

import gg.cshighlite.config.AppProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Click SHOP API. While someone pays on Click's page, Click calls us twice:
 * Prepare (action 0: "may this order be paid?") and Complete (action 1: "the money was taken", or it was cancelled).
 * Pro turns on in Complete. merchant_trans_id is our order id.
 * Each call is signed with md5 over its fields and our secret key.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ClickService {

    static final int OK = 0;
    static final int BAD_SIGN = -1;
    static final int BAD_AMOUNT = -2;
    static final int BAD_ACTION = -3;
    static final int ALREADY_PAID = -4;
    static final int NO_ORDER = -5;
    static final int NO_TRANSACTION = -6;
    static final int BAD_REQUEST = -8;
    static final int CANCELLED = -9;

    private static final String PAY_PAGE = "https://my.click.uz/services/pay";

    private final PaymentOrderRepository orders;
    private final ClickTransactionRepository txs;
    private final ProService pro;
    private final AppProperties props;

    /** Click's page for this order. After paying, Click sends the customer back to returnUrl. */
    public static String payUrl(AppProperties.Click click, PaymentOrder order, String returnUrl) {
        String url = PAY_PAGE + "?service_id=" + enc(click.serviceId())
                + "&merchant_id=" + enc(click.merchantId())
                + "&amount=" + BigDecimal.valueOf(order.getAmountTiyin(), 2).toPlainString()
                + "&transaction_param=" + order.getId()
                + "&return_url=" + enc(returnUrl);
        String user = click.merchantUserId();
        return user == null || user.isBlank() ? url : url + "&merchant_user_id=" + enc(user);
    }

    private static String enc(String s) {
        return URLEncoder.encode(s.trim(), StandardCharsets.UTF_8);
    }

    @Transactional
    public Map<String, Object> prepare(Map<String, String> p) {
        Integer refused = refuse(p, "0");
        if (refused != null) return reply(p, "merchant_prepare_id", null, refused);

        PaymentOrder order = order(p);
        if (order == null) return reply(p, "merchant_prepare_id", null, NO_ORDER);
        if (!sameAmount(p, order)) return reply(p, "merchant_prepare_id", null, BAD_AMOUNT);
        if (order.getStatus() == PaymentOrder.Status.PAID) return reply(p, "merchant_prepare_id", null, ALREADY_PAID);
        if (order.getStatus() == PaymentOrder.Status.CANCELLED) return reply(p, "merchant_prepare_id", null, CANCELLED);

        long clickId = number(p, "click_trans_id");
        ClickTransaction tx = txs.findByClickTransId(clickId).orElse(null);
        if (tx != null) { // Click asks again when it didn't get our answer
            if (!tx.getOrderId().equals(order.getId())) return reply(p, "merchant_prepare_id", null, BAD_REQUEST);
            if (tx.getState() == ClickTransaction.State.CANCELLED) return reply(p, "merchant_prepare_id", null, CANCELLED);
            return reply(p, "merchant_prepare_id", tx.getId(), OK);
        }
        tx = new ClickTransaction();
        tx.setClickTransId(clickId);
        tx.setClickPaydocId(number(p, "click_paydoc_id"));
        tx.setOrderId(order.getId());
        tx.setAmountTiyin(order.getAmountTiyin());
        txs.save(tx);
        log.info("Click payment {} prepared for order {}", clickId, order.getId());
        return reply(p, "merchant_prepare_id", tx.getId(), OK);
    }

    @Transactional
    public Map<String, Object> complete(Map<String, String> p) {
        Integer refused = refuse(p, "1");
        if (refused != null) return reply(p, "merchant_confirm_id", null, refused);

        PaymentOrder order = order(p); // locks the order: two calls at once can't both turn Pro on
        if (order == null) return reply(p, "merchant_confirm_id", null, NO_ORDER);
        ClickTransaction tx = txs.findByClickTransId(number(p, "click_trans_id")).orElse(null);
        if (tx == null || !tx.getOrderId().equals(order.getId())
                || !String.valueOf(tx.getId()).equals(p.get("merchant_prepare_id"))) {
            return reply(p, "merchant_confirm_id", null, NO_TRANSACTION);
        }
        if (!sameAmount(p, order)) return reply(p, "merchant_confirm_id", null, BAD_AMOUNT);
        if (tx.getState() == ClickTransaction.State.PAID) return reply(p, "merchant_confirm_id", tx.getId(), ALREADY_PAID);
        if (tx.getState() == ClickTransaction.State.CANCELLED) return reply(p, "merchant_confirm_id", tx.getId(), CANCELLED);

        Instant now = Instant.now();
        long error = number(p, "error");
        if (error < 0) { // no money was taken
            tx.setState(ClickTransaction.State.CANCELLED);
            tx.setError((int) error);
            tx.setFinishedAt(now);
            txs.save(tx);
            if (order.getStatus() != PaymentOrder.Status.PAID) {
                order.setStatus(PaymentOrder.Status.CANCELLED);
                order.setCancelledAt(now);
                orders.save(order);
            }
            log.info("Click payment {} cancelled by Click ({}), order {}", tx.getClickTransId(), error, order.getId());
            return reply(p, "merchant_confirm_id", tx.getId(), CANCELLED);
        }
        if (order.getStatus() == PaymentOrder.Status.PAID) {
            // A second attempt for an order that another attempt already paid.
            log.warn("Click payment {} came for order {} that is already paid: check it in the Click cabinet",
                    tx.getClickTransId(), order.getId());
            return reply(p, "merchant_confirm_id", tx.getId(), ALREADY_PAID);
        }
        // Also when an earlier attempt was cancelled: this one took the money.
        tx.setState(ClickTransaction.State.PAID);
        tx.setFinishedAt(now);
        txs.save(tx);
        order.setStatus(PaymentOrder.Status.PAID);
        order.setPaidAt(now);
        order.setCancelledAt(null);
        order.setReviewedBy("Click");
        orders.save(order);
        pro.grant(order);
        log.info("Click payment {} paid, order {}", tx.getClickTransId(), order.getId());
        return reply(p, "merchant_confirm_id", tx.getId(), OK);
    }

    // ---- checks ----

    /** Fields, signature, service and action. Null when all is well, else Click's error code. */
    private Integer refuse(Map<String, String> p, String action) {
        var click = props.payments().click();
        if (click == null || !click.auto()) return BAD_REQUEST;
        for (String f : new String[]{"click_trans_id", "service_id", "merchant_trans_id", "amount", "action", "error",
                "sign_time", "sign_string"}) {
            if (p.get(f) == null || p.get(f).isBlank()) return BAD_REQUEST;
        }
        boolean complete = action.equals("1");
        if (complete && (p.get("merchant_prepare_id") == null || p.get("merchant_prepare_id").isBlank())) return BAD_REQUEST;
        // The signature covers the fields exactly as Click sent them.
        String expected = md5(p.get("click_trans_id") + p.get("service_id") + click.secretKey().trim() + p.get("merchant_trans_id")
                + (complete ? p.get("merchant_prepare_id") : "") + p.get("amount") + p.get("action") + p.get("sign_time"));
        if (!MessageDigest.isEqual(expected.getBytes(StandardCharsets.US_ASCII),
                p.get("sign_string").trim().toLowerCase().getBytes(StandardCharsets.UTF_8))) {
            log.warn("Click call with a wrong signature for order {}", p.get("merchant_trans_id").replaceAll("[^0-9A-Za-z-]", "?"));
            return BAD_SIGN;
        }
        if (!action.equals(p.get("action"))) return BAD_ACTION;
        if (!click.serviceId().trim().equals(p.get("service_id"))) return BAD_REQUEST;
        if (number(p, "click_trans_id") == null || number(p, "error") == null) return BAD_REQUEST;
        return null;
    }

    private PaymentOrder order(Map<String, String> p) {
        Long id = number(p, "merchant_trans_id");
        if (id == null) return null;
        return orders.lockById(id).filter(o -> "CLICK".equals(o.getProvider())).orElse(null);
    }

    private static boolean sameAmount(Map<String, String> p, PaymentOrder order) {
        try {
            return new BigDecimal(p.get("amount").trim()).compareTo(BigDecimal.valueOf(order.getAmountTiyin(), 2)) == 0;
        } catch (NumberFormatException e) {
            return false;
        }
    }

    private static Long number(Map<String, String> p, String field) {
        try {
            return p.get(field) == null ? null : Long.valueOf(p.get(field).trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    static String md5(String s) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("MD5").digest(s.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    static Map<String, Object> reply(Map<String, String> p, String idField, Long id, int error) {
        Map<String, Object> r = new LinkedHashMap<>();
        Long clickId = number(p, "click_trans_id");
        r.put("click_trans_id", clickId);
        r.put("merchant_trans_id", p.get("merchant_trans_id"));
        r.put(idField, id);
        r.put("error", error);
        r.put("error_note", switch (error) {
            case OK -> "Success";
            case BAD_SIGN -> "SIGN CHECK FAILED!";
            case BAD_AMOUNT -> "Incorrect parameter amount";
            case BAD_ACTION -> "Action not found";
            case ALREADY_PAID -> "Already paid";
            case NO_ORDER -> "Order does not exist";
            case NO_TRANSACTION -> "Transaction does not exist";
            case CANCELLED -> "Transaction cancelled";
            default -> "Error in request from click";
        });
        return r;
    }
}
