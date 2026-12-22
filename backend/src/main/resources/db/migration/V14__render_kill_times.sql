-- When each kill happens in the finished video (seconds, comma separated), for the marks on the video player's bar.
-- Null for videos made before this.
ALTER TABLE render_jobs ADD COLUMN kill_times VARCHAR(500);
