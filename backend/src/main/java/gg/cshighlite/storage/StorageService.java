package gg.cshighlite.storage;

import gg.cshighlite.config.AppProperties;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.model.*;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;

import java.io.InputStream;
import java.net.URI;
import java.nio.file.Path;
import java.time.Duration;

/**
 * S3-compatible storage (MinIO locally, Cloudflare R2 / Backblaze B2 / AWS S3 in production)
 * for demos, rendered videos and thumbnails.
 */
@Slf4j
@Service
public class StorageService {

    private final S3Client s3;
    private final S3Presigner internalPresigner;
    private final S3Presigner publicPresigner;
    private final S3Presigner parserPresigner;
    private final S3Presigner workerPresigner;
    private final String bucket;

    public StorageService(AppProperties props) {
        var cfg = props.storage();
        var creds = StaticCredentialsProvider.create(AwsBasicCredentials.create(cfg.accessKey(), cfg.secretKey()));
        var region = Region.of(cfg.region());
        var pathStyle = S3Configuration.builder().pathStyleAccessEnabled(true).build();

        this.bucket = cfg.bucket();
        this.s3 = S3Client.builder()
                .endpointOverride(URI.create(cfg.endpoint()))
                .region(region).credentialsProvider(creds)
                .serviceConfiguration(pathStyle)
                .build();
        this.internalPresigner = S3Presigner.builder()
                .endpointOverride(URI.create(cfg.endpoint()))
                .region(region).credentialsProvider(creds)
                .serviceConfiguration(pathStyle)
                .build();
        this.publicPresigner = S3Presigner.builder()
                .endpointOverride(URI.create(cfg.publicEndpoint()))
                .region(region).credentialsProvider(creds)
                .serviceConfiguration(pathStyle)
                .build();
        // Signed URLs only work on the host they were signed for, so the parser gets its own presigner.
        this.parserPresigner = cfg.parserEndpoint() == null || cfg.parserEndpoint().isBlank()
                ? internalPresigner
                : S3Presigner.builder()
                        .endpointOverride(URI.create(cfg.parserEndpoint()))
                        .region(region).credentialsProvider(creds)
                        .serviceConfiguration(pathStyle)
                        .build();
        // Render workers may run on another PC (e.g. a home PC with CS2 while the site runs on a server).
        this.workerPresigner = cfg.workerEndpoint() == null || cfg.workerEndpoint().isBlank()
                ? internalPresigner
                : S3Presigner.builder()
                        .endpointOverride(URI.create(cfg.workerEndpoint()))
                        .region(region).credentialsProvider(creds)
                        .serviceConfiguration(pathStyle)
                        .build();
    }

    @PostConstruct
    void ensureBucket() {
        try {
            s3.headBucket(HeadBucketRequest.builder().bucket(bucket).build());
        } catch (S3Exception e) {
            if (e.statusCode() == 404) {
                s3.createBucket(CreateBucketRequest.builder().bucket(bucket).build());
                log.info("Created bucket {}", bucket);
            } else {
                log.warn("Could not check bucket {}: {}", bucket, e.getMessage());
            }
        } catch (Exception e) {
            log.warn("Storage not reachable yet: {}", e.getMessage());
        }
    }

    public void upload(String key, Path file) {
        s3.putObject(PutObjectRequest.builder().bucket(bucket).key(key).build(), RequestBody.fromFile(file));
    }

    public void upload(String key, InputStream in, long size) {
        s3.putObject(PutObjectRequest.builder().bucket(bucket).key(key).build(), RequestBody.fromInputStream(in, size));
    }

    /** Reads a whole stored file. For small files only (a 2D replay is a few MB at most). */
    public byte[] download(String key) {
        return s3.getObjectAsBytes(GetObjectRequest.builder().bucket(bucket).key(key).build()).asByteArray();
    }

    /** Deletes a stored file. Deleting a file that isn't there is not an error. */
    public void delete(String key) {
        s3.deleteObject(DeleteObjectRequest.builder().bucket(bucket).key(key).build());
    }

    /** URL that the parser and render workers can download from (inside the Docker network). */
    public String internalGetUrl(String key, Duration ttl) {
        return workerPresigner.presignGetObject(GetObjectPresignRequest.builder()
                .signatureDuration(ttl)
                .getObjectRequest(b -> b.bucket(bucket).key(key))
                .build()).url().toString();
    }

    /** URL the Go parser downloads a demo from. */
    public String parserGetUrl(String key, Duration ttl) {
        return parserPresigner.presignGetObject(GetObjectPresignRequest.builder()
                .signatureDuration(ttl)
                .getObjectRequest(b -> b.bucket(bucket).key(key))
                .build()).url().toString();
    }

    /** URL a render worker uploads the finished video to. */
    public String internalPutUrl(String key, Duration ttl) {
        return workerPresigner.presignPutObject(PutObjectPresignRequest.builder()
                .signatureDuration(ttl)
                .putObjectRequest(b -> b.bucket(bucket).key(key))
                .build()).url().toString();
    }

    /** URL a browser can play or download from. */
    public String publicGetUrl(String key, Duration ttl) {
        return publicGetUrl(key, ttl, null);
    }

    /** Like {@link #publicGetUrl(String, Duration)}, but the browser saves the file as {@code filename}. */
    public String publicDownloadUrl(String key, Duration ttl, String filename) {
        String safe = filename.replaceAll("[^A-Za-z0-9._ -]", "_");
        return publicGetUrl(key, ttl, "attachment; filename=\"" + safe + "\"");
    }

    private String publicGetUrl(String key, Duration ttl, String contentDisposition) {
        return publicPresigner.presignGetObject(GetObjectPresignRequest.builder()
                .signatureDuration(ttl)
                .getObjectRequest(b -> b.bucket(bucket).key(key).responseContentDisposition(contentDisposition))
                .build()).url().toString();
    }
}
