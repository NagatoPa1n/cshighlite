-- The bot's live progress message of each video being made: the message it keeps editing, removed when the
-- video is sent. message_id 0 = the chat can't be written to or the player deleted the message: leave it alone.
CREATE TABLE telegram_progress (
    job_id     UUID PRIMARY KEY REFERENCES render_jobs(id) ON DELETE CASCADE,
    chat_id    BIGINT NOT NULL,
    message_id BIGINT NOT NULL
);
