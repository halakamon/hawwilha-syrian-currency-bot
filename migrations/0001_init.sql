-- Generic key/value cache used for exchange-rate snapshots and API back-off markers.
CREATE TABLE IF NOT EXISTS cache_entries (
  key        TEXT    PRIMARY KEY,
  value      TEXT    NOT NULL,
  updated_at INTEGER NOT NULL
);