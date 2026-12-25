package gg.cshighlite.user;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "users")
@Getter
@Setter
@NoArgsConstructor
public class User {

    public enum Plan { FREE, PRO }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "faceit_id", nullable = false, unique = true)
    private String faceitId;

    @Column(nullable = false)
    private String nickname;

    /** SteamID64 as text; used to find this player's highlights inside demos. */
    @Column(name = "steam_id")
    private String steamId;

    @Column(name = "avatar_url")
    private String avatarUrl;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Plan plan = Plan.FREE;

    /** End of paid Pro time. Null with plan PRO = Pro with no end date (given by hand). */
    @Column(name = "pro_until")
    private Instant proUntil;

    /** The plan in effect now: PRO turns back into FREE once paid Pro time has run out. */
    public Plan getPlan() {
        if (plan == Plan.PRO && proUntil != null && !proUntil.isAfter(Instant.now())) return Plan.FREE;
        return plan;
    }

    @Column(name = "auto_import", nullable = false)
    private boolean autoImport = true;

    @Column(name = "last_synced_at")
    private Instant lastSyncedAt;

    /** FACEIT CS2 skill level 1-10, refreshed on login and on every match sync (video end screen). */
    @Column(name = "faceit_level")
    private Integer faceitLevel;

    @Column(name = "faceit_elo")
    private Integer faceitElo;

    @Column(name = "level_updated_at")
    private Instant levelUpdatedAt;

    /** Copies nickname, avatar, Steam ID, level and ELO from a FACEIT /players/{id} response. */
    public void applyFaceitPlayer(com.fasterxml.jackson.databind.JsonNode player) {
        if (player == null || player.isMissingNode() || player.isNull()) return;
        if (player.hasNonNull("nickname")) this.nickname = player.get("nickname").asText();
        if (player.hasNonNull("avatar") && !player.get("avatar").asText().isBlank()) {
            this.avatarUrl = player.get("avatar").asText();
        }
        var cs2 = player.path("games").path("cs2");
        String steam = cs2.path("game_player_id").asText("");
        if (!steam.isBlank()) this.steamId = steam;
        if (cs2.has("skill_level")) this.faceitLevel = cs2.get("skill_level").asInt();
        if (cs2.has("faceit_elo")) this.faceitElo = cs2.get("faceit_elo").asInt();
        this.levelUpdatedAt = Instant.now();
    }

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    /** Private chat with @CSHighliteBot (same as the Telegram user id); null = not linked. */
    @Column(name = "telegram_chat_id", unique = true)
    private Long telegramChatId;

    @Column(name = "telegram_username")
    private String telegramUsername;

    /** Language for bot messages: uz, ru or en (from Telegram). */
    @Column(name = "telegram_lang")
    private String telegramLang;

    /** Whether the bot tells this player about their best moments after a match (/alerts turns it on and off). */
    @Column(name = "telegram_highlights", nullable = false)
    private boolean telegramHighlights = true;

    @Column(name = "telegram_linked_at")
    private Instant telegramLinkedAt;
}
