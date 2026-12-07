-- Demo ticks of the player's kills in the highlight, e.g. "1520,1710,3650": the render worker
-- slows down each one when "slow motion: every kill" is picked. NULL for highlights found before this.
ALTER TABLE highlights ADD COLUMN kill_ticks VARCHAR(300);
