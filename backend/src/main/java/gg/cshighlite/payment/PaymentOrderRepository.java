package gg.cshighlite.payment;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface PaymentOrderRepository extends JpaRepository<PaymentOrder, Long> {

    /** Locks the order row, so two Payme calls for the same order can't both go through. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select o from PaymentOrder o where o.id = :id")
    Optional<PaymentOrder> lockById(@Param("id") Long id);

    /** The user's latest order in these states (the Pro page shows a Click payment being checked). */
    Optional<PaymentOrder> findFirstByUserIdAndStatusInOrderByCreatedAtDesc(Long userId, Collection<PaymentOrder.Status> statuses);

    /** Admin list: Click orders in these states, newest first. */
    List<PaymentOrder> findByProviderAndStatusInAndCreatedAtAfterOrderByCreatedAtDesc(
            String provider, Collection<PaymentOrder.Status> statuses, Instant after);
}
