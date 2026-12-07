-- Tick windows the clip is cut from, e.g. "1200-1520,3400-3720": only the moments around each kill.
-- NULL = one continuous clip from start_tick to end_tick.
ALTER TABLE highlights ADD COLUMN clip_parts VARCHAR(500);
