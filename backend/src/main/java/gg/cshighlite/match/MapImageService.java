package gg.cshighlite.match;

import com.fasterxml.jackson.databind.JsonNode;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

/**
 * Learns map pictures from FACEIT match details: voting.map.entities lists the whole map pool,
 * each with image_lg / image_sm. Uploaded demos get the picture of their map from here too.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class MapImageService {

    private final MapImageRepository images;

    public void learnFrom(JsonNode matchInfo) {
        if (matchInfo == null) return;
        for (JsonNode e : matchInfo.path("voting").path("map").path("entities")) {
            String map = firstText(e, "class_name", "game_map_id", "guid");
            String url = firstText(e, "image_lg", "image_sm");
            if (map == null || url == null) continue;
            MapImage image = images.findById(map).orElseGet(MapImage::new);
            if (url.equals(image.getImageUrl())) continue;
            image.setMapName(map);
            image.setImageUrl(url);
            image.setUpdatedAt(Instant.now());
            images.save(image);
            log.info("Map image for {} saved", map);
        }
    }


    /** map name -> picture URL */
    public Map<String, String> all() {
        Map<String, String> out = new HashMap<>();
        images.findAll().forEach(i -> out.put(i.getMapName(), i.getImageUrl()));
        return out;
    }

    private static String firstText(JsonNode node, String... fields) {
        for (String f : fields) {
            String v = node.path(f).asText("");
            if (!v.isBlank()) return v;
        }
        return null;
    }
}
