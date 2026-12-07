-- When the user deleted the video (NULL = not deleted). The row is kept, without its files,
-- so deleted videos still count toward the free plan's renders per day.
ALTER TABLE render_jobs ADD COLUMN deleted_at TIMESTAMPTZ;
