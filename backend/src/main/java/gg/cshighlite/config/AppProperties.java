package gg.cshighlite.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("app")
public record AppProperties(
        String frontendUrl,
        Faceit faceit,
        Storage storage,
        Sync sync,
        Limits limits) {

    public record Faceit(String apiKey, String dataBaseUrl, String downloadBaseUrl) {}

    public record Storage(String endpoint, String publicEndpoint, String parserEndpoint, String region,
                          String bucket, String accessKey, String secretKey) {}

    public record Sync(long intervalMs, int matchesPerSync) {}

    public record Limits(int freeRendersPerDay, boolean fragmovieProOnly) {}
}
