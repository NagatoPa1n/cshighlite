package gg.cshighlite.payment;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface PaymeTransactionRepository extends JpaRepository<PaymeTransaction, Long> {

    Optional<PaymeTransaction> findByPaymeId(String paymeId);

    List<PaymeTransaction> findByOrderIdAndStateIn(Long orderId, List<Integer> states);

    /** GetStatement: transactions Payme created in [from, to], oldest first. */
    List<PaymeTransaction> findByPaymeTimeBetweenOrderByPaymeTimeAsc(long from, long to);
}
