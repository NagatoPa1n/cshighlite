package gg.cshighlite.payment;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface ClickTransactionRepository extends JpaRepository<ClickTransaction, Long> {
    Optional<ClickTransaction> findByClickTransId(Long clickTransId);
}
