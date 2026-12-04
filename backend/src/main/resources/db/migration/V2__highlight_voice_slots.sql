-- Demo slots of the player and their teammates in the highlight round (voice chat in clips).
ALTER TABLE highlights ADD COLUMN voice_slots VARCHAR(100);
