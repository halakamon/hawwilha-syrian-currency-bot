-- User price alerts. Every row belongs to one Telegram user (telegram_user_id);
-- chat_id is where the notification is delivered.
CREATE TABLE IF NOT EXISTS alerts (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_user_id INTEGER NOT NULL,
  chat_id          INTEGER NOT NULL,
  currency         TEXT    NOT NULL CHECK (currency IN ('USD', 'EUR', 'AED', 'SAR')),
  source           TEXT    NOT NULL CHECK (source IN ('CBS', 'MARKET')),
  rate_type        TEXT    NOT NULL CHECK (rate_type IN ('buy', 'sell', 'mid')),
  condition        TEXT    NOT NULL CHECK (condition IN ('gte', 'lte')),
  target_value     REAL    NOT NULL CHECK (target_value > 0),
  status           TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'triggered')),
  created_at       TEXT    NOT NULL,
  updated_at       TEXT    NOT NULL,
  activated_at     TEXT    NOT NULL,
  triggered_at     TEXT,
  triggered_value  REAL
);

CREATE INDEX IF NOT EXISTS idx_alerts_user   ON alerts (telegram_user_id, id);
CREATE INDEX IF NOT EXISTS idx_alerts_status ON alerts (status, id);