package gg.cshighlite.user;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface UserRepository extends JpaRepository<User, Long> {
    Optional<User> findByFaceitId(String faceitId);
    List<User> findByAutoImportTrue();
    Optional<User> findByTelegramChatId(Long chatId);
}
