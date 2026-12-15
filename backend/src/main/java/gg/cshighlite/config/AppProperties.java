package gg.cshighlite.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("app")
public record AppProperties(
        String frontendUrl,
        Faceit faceit,
        Storage storage,
        Sync sync,
        Limits limits,
        Render render) {

    public record Faceit(String apiKey, String dataBaseUrl, String downloadBaseUrl) {}

    public record Storage(String endpoint, String publicEndpoint, String parserEndpoint, String workerEndpoint, String region,
                          String bucket, String accessKey, String secretKey) {}

    public record Sync(long intervalMs, int matchesPerSync) {}

    public record Limits(int freeRendersPerDay, boolean fragmovieProOnly) {}

    /** End screen added to every rendered video. */
    public record Render(int outroSeconds, String siteUrl, boolean proCanHideOutro) {}
}
