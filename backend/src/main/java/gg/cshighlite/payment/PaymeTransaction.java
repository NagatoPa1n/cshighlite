package gg.cshighlite.payment;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** A Payme Merchant API transaction. Times are milliseconds since 1970, as Payme uses them. */
@Entity
@Table(name = "payme_transactions")
@Getter
@Setter
@NoArgsConstructor
public class PaymeTransaction {

    /** Payme states: created, paid, cancelled before payment, cancelled (refunded) after payment. */
    public static final int CREATED = 1;
    public static final int PERFORMED = 2;
    public static final int CANCELLED = -1;
    public static final int CANCELLED_AFTER_PERFORM = -2;

    /** Cancel reason Payme uses when a transaction was not paid within 12 hours. */
    public static final int REASON_TIMEOUT = 4;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "payme_id", nullable = false, unique = true)
    private String paymeId;

    @Column(name = "order_id", nullable = false)
    private Long orderId;

    @Column(name = "amount_tiyin", nullable = false)
    private long amountTiyin;

    @Column(name = "payme_time", nullable = false)
    private long paymeTime;

    @Column(name = "create_time", nullable = false)
    private long createTime;

    @Column(name = "perform_time", nullable = false)
    private long performTime;

    @Column(name = "cancel_time", nullable = false)
    private long cancelTime;

    @Column(nullable = false)
    private int state;

    private Integer reason;
}
