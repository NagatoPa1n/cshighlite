-- Telegram bot: the player's private chat with @CSHighliteBot, for sending finished videos.
ALTER TABLE users ADD COLUMN telegram_chat_id BIGINT UNIQUE;
ALTER TABLE users ADD COLUMN telegram_username VARCHAR(64);
ALTER TABLE users ADD COLUMN telegram_lang VARCHAR(8);
ALTER TABLE users ADD COLUMN telegram_linked_at TIMESTAMPTZ;
