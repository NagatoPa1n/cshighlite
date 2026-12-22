package gg.cshighlite.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("app")
public record AppProperties(
        String frontendUrl,
        Faceit faceit,
        Storage storage,
        Sync sync,
        Limits limits,
        Render render,
        Payments payments,
        Telegram telegram) {

    /**
     * The Telegram bot (@CSHighliteBot): Mini App button and finished videos sent to linked chats.
     * Off until botToken is set. webhookSecret: random text Telegram sends back with every update.
     */
    public record Telegram(String botToken, String botUsername, String webhookSecret) {
        public boolean enabled() {
            return botToken != null && !botToken.isBlank();
        }
    }

    /**
     * downloadsToken: the access token with the Downloads API scope that FACEIT gives with Downloads API
     * access (signed demo URLs). Empty: the API key is used, as before.
     */
    public record Faceit(String apiKey, String dataBaseUrl, String downloadBaseUrl, String downloadsToken) {
        public String downloadsAuth() {
            return downloadsToken != null && !downloadsToken.isBlank() ? downloadsToken : apiKey;
        }
    }

    public record Storage(String endpoint, String publicEndpoint, String parserEndpoint, String workerEndpoint, String region,
                          String bucket, String accessKey, String secretKey) {}

    public record Sync(long intervalMs, int matchesPerSync) {}

    public record Limits(int freeRendersPerDay, boolean fragmovieProOnly) {}

    /** End screen added to every rendered video. */
    public record Render(int outroSeconds, String siteUrl, boolean proCanHideOutro) {}

    /**
     * Pro subscription. proMonthTiyin: price of one month (25 000 so'm = 2 500 000 tiyin).
     * Payme is switched on once merchantId and key are set.
     */
    public record Payments(long proMonthTiyin, int proDays, Payme payme, Click click, String adminNicknames) {

        /** FACEIT nicknames (comma-separated, any case) that may confirm Click payments. */
        public boolean isAdmin(String nickname) {
            if (nickname == null || adminNicknames == null) return false;
            for (String n : adminNicknames.split(",")) {
                if (!n.isBlank() && n.trim().equalsIgnoreCase(nickname.trim())) return true;
            }
            return false;
        }
    }

    /**
     * Click. With serviceId, merchantId and secretKey set (Click merchant cabinet), people pay on Click's page and
     * Pro turns on by itself (ClickService). merchantUserId is optional.
     * Without them, enabled = true shows a QR code (Click Business for the self-employed) and payments are
     * checked by hand; payUrl: optional link that opens the same payment in Click.
     */
    public record Click(boolean enabled, String payUrl, String serviceId, String merchantId, String secretKey,
                        String merchantUserId) {

        /** Automatic payments: all keys are there. */
        public boolean auto() {
            return set(serviceId) && set(merchantId) && set(secretKey);
        }

        /** Click can be used, automatic or by hand. */
        public boolean on() {
            return enabled || auto();
        }

        private static boolean set(String s) {
            return s != null && !s.isBlank();
        }
    }

    /**
     * Payme Business cashbox. key: the cashbox key (test key while test=true).
     * ikpu/packageCode: tax codes for the fiscal receipt; leave empty if Payme did not ask for them.
     */
    public record Payme(String merchantId, String key, boolean test, String ikpu, String packageCode) {
        public boolean enabled() {
            return merchantId != null && !merchantId.isBlank() && key != null && !key.isBlank();
        }
    }
}
