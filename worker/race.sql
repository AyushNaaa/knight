-- Leaderboard for the race. Apply to the same database as play.sql.
-- One row per browser, per course version, per board. `board` is a UTC date
-- for that day's times, or 'all' for the all-time list. `physics` is the
-- movement's version (PHYSICS_VERSION in motor.js) the row's time was set
-- on, or NULL when not known: every row from before it was recorded was
-- set on 2.5. A change of physics keeps the boards.
CREATE TABLE IF NOT EXISTS race_times (
  route TEXT NOT NULL,
  board TEXT NOT NULL,
  player_id TEXT NOT NULL,
  name TEXT NOT NULL,
  time_cs INTEGER NOT NULL,
  splits TEXT NOT NULL,
  input_type TEXT NOT NULL,
  run TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  set_at INTEGER NOT NULL,
  changed_at INTEGER NOT NULL,
  physics TEXT,
  PRIMARY KEY (route, board, player_id)
);
-- A database made before rows recorded their physics: add the column once.
-- ALTER TABLE race_times ADD COLUMN physics TEXT;
CREATE INDEX IF NOT EXISTS race_board ON race_times(route, board, hidden, time_cs, set_at);
CREATE INDEX IF NOT EXISTS race_players ON race_times(player_id);
-- Names and browsers the owner has turned away. See "Moderation" in README.md.
CREATE TABLE IF NOT EXISTS race_bans (entry TEXT PRIMARY KEY) WITHOUT ROWID;
-- The key that signs start tokens. Made by the Worker on first use.
CREATE TABLE IF NOT EXISTS race_keys (name TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
-- Players who may use a reserved name (see names.js), by hashed browser ID.
-- Everyone else is refused those names. Rows are added by hand.
CREATE TABLE IF NOT EXISTS race_owners (player_id TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (player_id, name)) WITHOUT ROWID;
