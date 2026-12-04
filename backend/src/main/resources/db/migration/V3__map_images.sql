-- Map pictures from FACEIT's map vote data, by map name (e.g. de_mirage). Shown on match cards.
CREATE TABLE map_images (
    map_name   VARCHAR(64) PRIMARY KEY,
    image_url  TEXT        NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
