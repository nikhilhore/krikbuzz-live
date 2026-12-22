CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS matches (
    id TEXT PRIMARY KEY,
    team_a TEXT NOT NULL,
    team_b TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'live'
);

CREATE TABLE IF NOT EXISTS balls (
  match_id   TEXT NOT NULL REFERENCES matches(id),
  seq        INTEGER NOT NULL,
  game_no    INTEGER NOT NULL,
  innings    SMALLINT NOT NULL,
  over_no    SMALLINT NOT NULL,
  ball_no    SMALLINT NOT NULL,
  batter     TEXT NOT NULL,
  bowler     TEXT NOT NULL,
  runs_bat   SMALLINT NOT NULL DEFAULT 0,
  extras     SMALLINT NOT NULL DEFAULT 0,
  extra_type TEXT CHECK (extra_type IN ('wide','noball','bye','legbye')),
  wicket_type TEXT CHECK (wicket_type IN ('bowled','caught','lbw','stumped','runout')),
  player_out  TEXT,
  commentary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seq)
);

CREATE TABLE IF NOT EXISTS predictions (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  match_id   TEXT NOT NULL REFERENCES matches(id),
  game_no    INTEGER NOT NULL,
  innings    SMALLINT NOT NULL,
  over_no    SMALLINT NOT NULL,
  bucket     TEXT NOT NULL CHECK (bucket IN ('0-5','6-10','11+')),
  points     SMALLINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, match_id, game_no, innings, over_no)
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id         SERIAL PRIMARY KEY,
  match_id   TEXT NOT NULL REFERENCES matches(id),
  user_id    INTEGER NOT NULL REFERENCES users(id),
  text       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO matches (id, team_a, team_b)
VALUES ('demo', 'Mumbai Mavericks', 'Pune Panthers')
ON CONFLICT (id) DO NOTHING;