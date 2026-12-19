package gg.cshighlite.payment;

import java.util.LinkedHashMap;
import java.util.Map;

/** A Payme Merchant API error: code, message in three languages, and an optional data field. */
public class PaymeException extends RuntimeException {

    public static final int INVALID_AMOUNT = -31001;
    public static final int TRANSACTION_NOT_FOUND = -31003;
    public static final int CANNOT_CANCEL = -31007;
    public static final int CANNOT_PERFORM = -31008;
    public static final int ORDER_NOT_FOUND = -31050;
    public static final int ORDER_NOT_PAYABLE = -31051;
    public static final int ORDER_BUSY = -31052;
    public static final int NO_ACCESS = -32504;
    public static final int METHOD_NOT_FOUND = -32601;
    public static final int BAD_REQUEST = -32600;
    public static final int PARSE_ERROR = -32700;
    public static final int SYSTEM_ERROR = -32400;

    private final int code;
    private final Map<String, String> localized;
    private final String data;

    public PaymeException(int code, String ru, String uz, String en, String data) {
        super(en);
        this.code = code;
        this.localized = new LinkedHashMap<>();
        localized.put("ru", ru);
        localized.put("uz", uz);
        localized.put("en", en);
        this.data = data;
    }

    public int code() { return code; }

    public Map<String, Object> toError() {
        Map<String, Object> error = new LinkedHashMap<>();
        error.put("code", code);
        error.put("message", localized);
        if (data != null) error.put("data", data);
        return error;
    }

    static PaymeException orderNotFound() {
        return new PaymeException(ORDER_NOT_FOUND, "Заказ не найден", "Buyurtma topilmadi", "Order not found", "order_id");
    }

    static PaymeException orderNotPayable() {
        return new PaymeException(ORDER_NOT_PAYABLE, "Заказ уже оплачен или отменён",
                "Buyurtma allaqachon to'langan yoki bekor qilingan", "Order is already paid or cancelled", "order_id");
    }

    static PaymeException orderBusy() {
        return new PaymeException(ORDER_BUSY, "Заказ ожидает оплаты в другой транзакции",
                "Buyurtma boshqa tranzaksiyada to'lovni kutmoqda", "Order is waiting for payment in another transaction", "order_id");
    }

    static PaymeException invalidAmount() {
        return new PaymeException(INVALID_AMOUNT, "Неверная сумма", "Noto'g'ri summa", "Invalid amount", "amount");
    }

    static PaymeException notFound() {
        return new PaymeException(TRANSACTION_NOT_FOUND, "Транзакция не найдена", "Tranzaksiya topilmadi", "Transaction not found", null);
    }

    static PaymeException cannotPerform() {
        return new PaymeException(CANNOT_PERFORM, "Невозможно выполнить операцию", "Amalni bajarib bo'lmaydi", "Unable to perform operation", null);
    }

    static PaymeException noAccess() {
        return new PaymeException(NO_ACCESS, "Недостаточно привилегий", "Ruxsat yo'q", "Insufficient privileges", null);
    }

    static PaymeException methodNotFound(String method) {
        return new PaymeException(METHOD_NOT_FOUND, "Метод не найден", "Metod topilmadi", "Method not found", method);
    }

    static PaymeException badRequest(String what) {
        return new PaymeException(BAD_REQUEST, "Неверный запрос", "Noto'g'ri so'rov", "Invalid request", what);
    }
}
