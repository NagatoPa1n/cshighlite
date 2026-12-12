-- Storage key of the 2D replay file (replays/<match id>.json.gz); empty until the demo is parsed again.
ALTER TABLE matches ADD COLUMN replay_key VARCHAR(255);
