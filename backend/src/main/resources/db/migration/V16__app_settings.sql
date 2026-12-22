-- Small things the server has to remember between restarts, e.g. which picture the Telegram bot already has.
CREATE TABLE app_settings (
    name   VARCHAR(64) PRIMARY KEY,
    value  VARCHAR(255) NOT NULL
);
