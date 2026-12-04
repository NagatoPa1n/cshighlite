package gg.cshighlite.match;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/** A map's picture from FACEIT (map vote data), keyed by map name such as "de_mirage". */
@Entity
@Table(name = "map_images")
@Getter
@Setter
@NoArgsConstructor
public class MapImage {

    @Id
    @Column(name = "map_name")
    private String mapName;

    @Column(name = "image_url", nullable = false)
    private String imageUrl;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();
}
