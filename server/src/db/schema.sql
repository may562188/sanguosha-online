-- 三国杀 Online PostgreSQL Schema
-- 持久化玩家会话、房间状态、进行中对局快照与历史战绩

CREATE TABLE IF NOT EXISTS players (
  player_id TEXT PRIMARY KEY,
  session_token_hash TEXT NOT NULL,
  nickname TEXT NOT NULL,
  avatar_id TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  last_seen_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS rooms (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  host_id TEXT NOT NULL,
  password_hash TEXT,
  is_private BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'waiting',
  state_json JSONB NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rooms_status_updated
  ON rooms (status, updated_at DESC);

CREATE TABLE IF NOT EXISTS game_snapshots (
  room_code TEXT PRIMARY KEY REFERENCES rooms(code) ON DELETE CASCADE,
  game_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  state_json JSONB NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS match_history (
  id BIGSERIAL PRIMARY KEY,
  game_id TEXT NOT NULL,
  room_code TEXT NOT NULL,
  winner_faction TEXT NOT NULL,
  summary_json JSONB NOT NULL,
  finished_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_match_history_finished
  ON match_history (finished_at DESC);
