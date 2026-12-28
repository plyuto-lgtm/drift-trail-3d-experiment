-- One row per lap. The best lap of each player is what the table shows.
CREATE TABLE IF NOT EXISTS laps (id TEXT PRIMARY KEY, player TEXT NOT NULL, name TEXT NOT NULL, c TEXT NOT NULL, score INTEGER NOT NULL, time REAL NOT NULL, drifts INTEGER NOT NULL, build TEXT NOT NULL, t INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS by_score ON laps (score DESC, time ASC);
CREATE INDEX IF NOT EXISTS by_player ON laps (player, score DESC);
