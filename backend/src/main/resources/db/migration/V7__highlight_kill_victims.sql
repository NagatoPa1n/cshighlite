-- In-game names of the players killed in the highlight, one per line, in the same order as
-- kill_ticks. The render worker follows them for the "Enemy POV" and "killcam" cameras.
-- NULL for highlights found before this.
ALTER TABLE highlights ADD COLUMN kill_victims VARCHAR(1000);
