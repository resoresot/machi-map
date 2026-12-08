-- 訂正依頼(F13)。個人情報は受け取らない。本文は公開しない。解決後90日で削除する運用。
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  spot_id TEXT CHECK (spot_id IS NULL OR (length(spot_id) BETWEEN 1 AND 80)),
  kind TEXT NOT NULL CHECK (kind IN ('info','amenity','closed','owner','other')),
  message TEXT NOT NULL CHECK (length(message) BETWEEN 10 AND 500),
  state TEXT NOT NULL DEFAULT 'new' CHECK (state IN ('new','reviewing','resolved','rejected','spam')),
  client_hash TEXT NOT NULL,
  received_at TEXT NOT NULL,
  reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS reports_state_received ON reports (state, received_at);
CREATE INDEX IF NOT EXISTS reports_client_received ON reports (client_hash, received_at);
