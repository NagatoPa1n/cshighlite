package gg.cshighlite.payment;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/** One "Go Pro" checkout: who pays, for how many months, and how much. */
@Entity
@Table(name = "payment_orders")
@Getter
@Setter
@NoArgsConstructor
public class PaymentOrder {

    /** NEW: created; WAITING: Click user says they paid, owner has to check; PAID; CANCELLED. */
    public enum Status { NEW, WAITING, PAID, CANCELLED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(nullable = false)
    private String provider;

    @Column(nullable = false)
    private int months;

    @Column(name = "amount_tiyin", nullable = false)
    private long amountTiyin;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Status status = Status.NEW;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "paid_at")
    private Instant paidAt;

    @Column(name = "cancelled_at")
    private Instant cancelledAt;

    @Column(name = "claimed_at")
    private Instant claimedAt;

    @Column(name = "reviewed_by")
    private String reviewedBy;

    /** Short code the user can write in the Click payment comment, e.g. CSH-1042. */
    public String getCode() {
        return "CSH-" + id;
    }
}
