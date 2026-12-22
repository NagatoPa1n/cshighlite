package gg.cshighlite.payment;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/** One payment attempt in Click for an order. A customer can fail once and pay with a second attempt. */
@Entity
@Table(name = "click_transactions")
@Getter
@Setter
@NoArgsConstructor
public class ClickTransaction {

    public enum State { PREPARED, PAID, CANCELLED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "click_trans_id", nullable = false, unique = true)
    private Long clickTransId;

    @Column(name = "click_paydoc_id")
    private Long clickPaydocId;

    @Column(name = "order_id", nullable = false)
    private Long orderId;

    @Column(name = "amount_tiyin", nullable = false)
    private long amountTiyin;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private State state = State.PREPARED;

    private Integer error;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "finished_at")
    private Instant finishedAt;
}
