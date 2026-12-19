package gg.cshighlite.payment;

import com.fasterxml.jackson.databind.JsonNode;
import gg.cshighlite.config.AppProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.LongSupplier;

/**
 * Payme Merchant API (JSON-RPC). Payme calls these methods while the user pays on Payme's page:
 * CheckPerformTransaction → CreateTransaction → PerformTransaction (Pro turns on here),
 * or CancelTransaction. CheckTransaction and GetStatement let Payme check our records.
 * The order id travels in account.order_id.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PaymeService {

    /** Payme cancels a created transaction that was not paid within 12 hours. */
    static final long TIMEOUT_MS = 43_200_000L;

    private final PaymentOrderRepository orders;
    private final PaymeTransactionRepository txs;
    private final ProService pro;
    private final AppProperties props;

    /** Current time in ms; replaced in tests. */
    LongSupplier clock = System::currentTimeMillis;

    /**
     * Payme errors don't roll back: a transaction cancelled for timeout must stay cancelled
     * even though the call then answers with an error.
     */
    @Transactional(noRollbackFor = PaymeException.class)
    public Map<String, Object> handle(String method, JsonNode params) {
        if (params == null || !params.isObject()) throw PaymeException.badRequest("params");
        return switch (method == null ? "" : method) {
            case "CheckPerformTransaction" -> checkPerform(params);
            case "CreateTransaction" -> create(params);
            case "PerformTransaction" -> perform(params);
            case "CancelTransaction" -> cancel(params);
            case "CheckTransaction" -> check(params);
            case "GetStatement" -> statement(params);
            default -> throw PaymeException.methodNotFound(method);
        };
    }

    // ---- CheckPerformTransaction ----

    private Map<String, Object> checkPerform(JsonNode params) {
        PaymentOrder order = payableOrder(params);
        if (!txs.findByOrderIdAndStateIn(order.getId(), List.of(PaymeTransaction.CREATED)).isEmpty()) {
            throw PaymeException.orderBusy();
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("allow", true);
        Map<String, Object> detail = receipt(order);
        if (detail != null) result.put("detail", detail);
        return result;
    }

    /** Order from account.order_id that can still be paid, with the right amount. */
    private PaymentOrder payableOrder(JsonNode params) {
        long orderId = params.path("account").path("order_id").asLong(-1);
        if (orderId <= 0) throw PaymeException.orderNotFound();
        PaymentOrder order = orders.lockById(orderId).orElseThrow(PaymeException::orderNotFound);
        if (!"PAYME".equals(order.getProvider()) || order.getStatus() != PaymentOrder.Status.NEW) {
            throw PaymeException.orderNotPayable();
        }
        if (!params.has("amount") || params.path("amount").asLong(-1) != order.getAmountTiyin()) {
            throw PaymeException.invalidAmount();
        }
        return order;
    }

    /** Fiscal receipt line, only when the tax codes are set in the settings. */
    private Map<String, Object> receipt(PaymentOrder order) {
        var payme = props.payments().payme();
        if (payme.ikpu() == null || payme.ikpu().isBlank()) return null;
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("title", "CSHighlite Pro — " + order.getMonths() + " oy");
        item.put("price", order.getAmountTiyin());
        item.put("count", 1);
        item.put("code", payme.ikpu());
        if (payme.packageCode() != null && !payme.packageCode().isBlank()) item.put("package_code", payme.packageCode());
        item.put("vat_percent", 0);
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("receipt_type", 0);
        detail.put("items", List.of(item));
        return detail;
    }

    // ---- CreateTransaction ----

    private Map<String, Object> create(JsonNode params) {
        String paymeId = requireId(params);
        var existing = txs.findByPaymeId(paymeId);
        if (existing.isPresent()) {
            PaymeTransaction tx = existing.get();
            if (tx.getState() != PaymeTransaction.CREATED) throw PaymeException.cannotPerform();
            if (expired(tx)) {
                cancelUnpaid(tx, PaymeTransaction.REASON_TIMEOUT);
                throw PaymeException.cannotPerform();
            }
            return createResult(tx);
        }

        PaymentOrder order = payableOrder(params);
        if (!txs.findByOrderIdAndStateIn(order.getId(), List.of(PaymeTransaction.CREATED)).isEmpty()) {
            throw PaymeException.orderBusy();
        }
        long paymeTime = params.path("time").asLong(0);
        if (paymeTime > 0 && clock.getAsLong() - paymeTime >= TIMEOUT_MS) throw PaymeException.cannotPerform();

        PaymeTransaction tx = new PaymeTransaction();
        tx.setPaymeId(paymeId);
        tx.setOrderId(order.getId());
        tx.setAmountTiyin(order.getAmountTiyin());
        tx.setPaymeTime(paymeTime > 0 ? paymeTime : clock.getAsLong());
        tx.setCreateTime(clock.getAsLong());
        tx.setState(PaymeTransaction.CREATED);
        txs.save(tx);
        log.info("Payme transaction {} created for order {}", paymeId, order.getId());
        return createResult(tx);
    }

    private Map<String, Object> createResult(PaymeTransaction tx) {
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("create_time", tx.getCreateTime());
        r.put("transaction", String.valueOf(tx.getId()));
        r.put("state", tx.getState());
        return r;
    }

    // ---- PerformTransaction ----

    private Map<String, Object> perform(JsonNode params) {
        PaymeTransaction tx = txs.findByPaymeId(requireId(params)).orElseThrow(PaymeException::notFound);
        if (tx.getState() == PaymeTransaction.CREATED) {
            if (expired(tx)) {
                cancelUnpaid(tx, PaymeTransaction.REASON_TIMEOUT);
                throw PaymeException.cannotPerform();
            }
            PaymentOrder order = orders.lockById(tx.getOrderId()).orElseThrow(PaymeException::orderNotFound);
            if (order.getStatus() != PaymentOrder.Status.NEW) throw PaymeException.cannotPerform();
            tx.setState(PaymeTransaction.PERFORMED);
            tx.setPerformTime(clock.getAsLong());
            txs.save(tx);
            order.setStatus(PaymentOrder.Status.PAID);
            order.setPaidAt(Instant.ofEpochMilli(tx.getPerformTime()));
            orders.save(order);
            pro.grant(order);
            log.info("Payme transaction {} paid, order {}", tx.getPaymeId(), order.getId());
        } else if (tx.getState() != PaymeTransaction.PERFORMED) {
            throw PaymeException.cannotPerform();
        }
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("transaction", String.valueOf(tx.getId()));
        r.put("perform_time", tx.getPerformTime());
        r.put("state", tx.getState());
        return r;
    }

    // ---- CancelTransaction ----

    private Map<String, Object> cancel(JsonNode params) {
        PaymeTransaction tx = txs.findByPaymeId(requireId(params)).orElseThrow(PaymeException::notFound);
        Integer reason = params.hasNonNull("reason") ? params.get("reason").asInt() : null;
        if (tx.getState() == PaymeTransaction.CREATED) {
            cancelUnpaid(tx, reason);
        } else if (tx.getState() == PaymeTransaction.PERFORMED) {
            // Refund made in the Payme Business cabinet: take the Pro time back.
            PaymentOrder order = orders.lockById(tx.getOrderId()).orElseThrow(PaymeException::orderNotFound);
            tx.setState(PaymeTransaction.CANCELLED_AFTER_PERFORM);
            tx.setCancelTime(clock.getAsLong());
            tx.setReason(reason);
            txs.save(tx);
            order.setStatus(PaymentOrder.Status.CANCELLED);
            order.setCancelledAt(Instant.ofEpochMilli(tx.getCancelTime()));
            orders.save(order);
            pro.revoke(order);
            log.info("Payme transaction {} refunded, order {}", tx.getPaymeId(), order.getId());
        }
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("transaction", String.valueOf(tx.getId()));
        r.put("cancel_time", tx.getCancelTime());
        r.put("state", tx.getState());
        return r;
    }

    private void cancelUnpaid(PaymeTransaction tx, Integer reason) {
        tx.setState(PaymeTransaction.CANCELLED);
        tx.setCancelTime(clock.getAsLong());
        tx.setReason(reason);
        txs.save(tx);
        orders.lockById(tx.getOrderId()).ifPresent(order -> {
            if (order.getStatus() == PaymentOrder.Status.NEW) {
                order.setStatus(PaymentOrder.Status.CANCELLED);
                order.setCancelledAt(Instant.ofEpochMilli(tx.getCancelTime()));
                orders.save(order);
            }
        });
        log.info("Payme transaction {} cancelled (reason {})", tx.getPaymeId(), reason);
    }

    // ---- CheckTransaction / GetStatement ----

    private Map<String, Object> check(JsonNode params) {
        PaymeTransaction tx = txs.findByPaymeId(requireId(params)).orElseThrow(PaymeException::notFound);
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("create_time", tx.getCreateTime());
        r.put("perform_time", tx.getPerformTime());
        r.put("cancel_time", tx.getCancelTime());
        r.put("transaction", String.valueOf(tx.getId()));
        r.put("state", tx.getState());
        r.put("reason", tx.getReason());
        return r;
    }

    private Map<String, Object> statement(JsonNode params) {
        if (!params.has("from") || !params.has("to")) throw PaymeException.badRequest("from/to");
        List<Map<String, Object>> list = new ArrayList<>();
        for (PaymeTransaction tx : txs.findByPaymeTimeBetweenOrderByPaymeTimeAsc(
                params.get("from").asLong(), params.get("to").asLong())) {
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("id", tx.getPaymeId());
            r.put("time", tx.getPaymeTime());
            r.put("amount", tx.getAmountTiyin());
            r.put("account", Map.of("order_id", String.valueOf(tx.getOrderId())));
            r.put("create_time", tx.getCreateTime());
            r.put("perform_time", tx.getPerformTime());
            r.put("cancel_time", tx.getCancelTime());
            r.put("transaction", String.valueOf(tx.getId()));
            r.put("state", tx.getState());
            r.put("reason", tx.getReason());
            list.add(r);
        }
        return Map.of("transactions", list);
    }

    // ---- helpers ----

    private boolean expired(PaymeTransaction tx) {
        return clock.getAsLong() - tx.getCreateTime() > TIMEOUT_MS;
    }

    private static String requireId(JsonNode params) {
        String id = params.path("id").asText("");
        if (id.isBlank()) throw PaymeException.badRequest("id");
        return id;
    }
}
