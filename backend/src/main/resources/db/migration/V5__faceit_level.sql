-- Player's current FACEIT CS2 level (1-10) and ELO, shown on the video end screen.
ALTER TABLE users ADD COLUMN faceit_level INT;
ALTER TABLE users ADD COLUMN faceit_elo INT;
ALTER TABLE users ADD COLUMN level_updated_at TIMESTAMPTZ;
