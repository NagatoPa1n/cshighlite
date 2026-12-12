package gg.cshighlite.replay;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import gg.cshighlite.storage.StorageService;
import org.springframework.stereotype.Service;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.zip.GZIPOutputStream;

/**
 * Keeps the 2D replay of each match (player positions, kills, grenades, bomb) as one gzipped JSON file
 * in storage. The backend never reads inside it: the website draws it.
 */
@Service
public class ReplayStore {

    private final StorageService storage;
    private final ObjectMapper json;

    public ReplayStore(StorageService storage, ObjectMapper json) {
        this.storage = storage;
        this.json = json;
    }

    /** Saves the replay the parser sent and returns its storage key. */
    public String save(long matchId, JsonNode replay) throws IOException {
        ByteArrayOutputStream buf = new ByteArrayOutputStream(1 << 20);
        try (GZIPOutputStream gz = new GZIPOutputStream(buf)) {
            json.writeValue(gz, replay);
        }
        byte[] bytes = buf.toByteArray();
        String key = key(matchId);
        storage.upload(key, new ByteArrayInputStream(bytes), bytes.length);
        return key;
    }

    /** The stored replay, unpacked. */
    public JsonNode load(String key) throws IOException {
        try (var in = new java.util.zip.GZIPInputStream(new ByteArrayInputStream(storage.download(key)))) {
            return json.readTree(in);
        }
    }

    /** The stored file, still gzipped. */
    public byte[] loadGzipped(String key) {
        return storage.download(key);
    }

    public static String key(long matchId) {
        return "replays/" + matchId + ".json.gz";
    }
}
