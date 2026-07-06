// Shared SQLite schema DDL.
// Single source of truth for both the Electron main process (better-sqlite3)
// and the browser test harness (sql.js). Idempotent — safe to run on every boot.

export const SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  season_goals TEXT,
  coach_notes TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS athletes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  dob TEXT, gender TEXT, phone TEXT,
  avatar_path TEXT, join_date TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  notes TEXT,
  athlete_code TEXT,
  ethnic_group TEXT,
  id_card TEXT,
  email TEXT,
  address TEXT,
  dormitory TEXT,
  height_cm REAL,
  weight_kg REAL,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS team_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member',
  joined_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  UNIQUE(team_id, athlete_id)
);
CREATE TABLE IF NOT EXISTS athlete_psychology (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  assessed_at TEXT NOT NULL,
  confidence INTEGER, anxiety INTEGER, focus INTEGER, motivation INTEGER,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS athlete_health (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  recorded_at TEXT NOT NULL,
  height REAL, weight REAL, resting_hr INTEGER,
  vision_left TEXT, vision_right TEXT,
  injury_status TEXT, health_note TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS athlete_fitness (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  assessed_at TEXT NOT NULL,
  endurance INTEGER, strength INTEGER, speed INTEGER,
  flexibility INTEGER, balance INTEGER,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS athlete_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  title TEXT NOT NULL, file_path TEXT NOT NULL, doc_type TEXT,
  uploaded_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS disciplines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  distance_m INTEGER, series_count INTEGER, shots_per_series INTEGER,
  max_score REAL,
  scoring_type TEXT NOT NULL DEFAULT 'integer',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS training_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
  title TEXT NOT NULL, content TEXT,
  discipline_id INTEGER REFERENCES disciplines(id) ON DELETE SET NULL,
  tags TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
  discipline_id INTEGER REFERENCES disciplines(id) ON DELETE SET NULL,
  plan_id INTEGER REFERENCES training_plans(id) ON DELETE SET NULL,
  session_date TEXT NOT NULL,
  location TEXT, title TEXT, note TEXT,
  score_columns_json TEXT,
  inventory_finalized_at TEXT,
  default_live_ammo_per_athlete INTEGER DEFAULT 0,
  default_dry_fire_per_athlete INTEGER DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS session_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  attendance_status TEXT NOT NULL DEFAULT 'present',
  late_minutes INTEGER DEFAULT 0,
  performance_score REAL,
  score_detail_json TEXT,
  live_ammo INTEGER DEFAULT 0,
  dry_fire INTEGER DEFAULT 0,
  confirm_photo_path TEXT,
  coach_comment TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS technical_errors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, category TEXT, description TEXT,
  is_active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS record_errors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_record_id INTEGER NOT NULL REFERENCES session_records(id) ON DELETE CASCADE,
  error_id INTEGER NOT NULL REFERENCES technical_errors(id) ON DELETE CASCADE,
  severity TEXT DEFAULT 'medium',
  note TEXT
);
CREATE TABLE IF NOT EXISTS error_plan_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  error_id INTEGER NOT NULL REFERENCES technical_errors(id) ON DELETE CASCADE,
  plan_id INTEGER NOT NULL REFERENCES training_plans(id) ON DELETE CASCADE,
  note TEXT
);
CREATE TABLE IF NOT EXISTS plans_period (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
  period_type TEXT NOT NULL,
  period_start TEXT NOT NULL, period_end TEXT,
  title TEXT NOT NULL, content TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS schedule_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL DEFAULT 'training',
  title TEXT NOT NULL,
  start_datetime TEXT NOT NULL, end_datetime TEXT,
  location TEXT,
  plan_id INTEGER REFERENCES training_plans(id) ON DELETE SET NULL,
  discipline_id INTEGER REFERENCES disciplines(id) ON DELETE SET NULL,
  session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL,
  color TEXT, note TEXT
);
CREATE TABLE IF NOT EXISTS resources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  resource_type TEXT NOT NULL DEFAULT 'ammo',
  unit TEXT,
  current_qty REAL NOT NULL DEFAULT 0,
  min_qty REAL DEFAULT 0,
  compatible_ammo_ids TEXT,
  note TEXT
);
CREATE TABLE IF NOT EXISTS session_equipment (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  resource_id INTEGER NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  line_kind TEXT NOT NULL,
  ammo_resource_id INTEGER REFERENCES resources(id) ON DELETE SET NULL,
  qty_planned REAL NOT NULL DEFAULT 0,
  qty_actual REAL NOT NULL DEFAULT 0,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS resource_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  resource_id INTEGER NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  txn_type TEXT NOT NULL,
  quantity REAL NOT NULL,
  session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL,
  txn_date TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  note TEXT
);
CREATE TABLE IF NOT EXISTS coach_journal (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL,
  journal_date TEXT NOT NULL,
  content TEXT NOT NULL,
  mood TEXT, tags TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS score_forms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS team_score_columns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  form_id INTEGER REFERENCES score_forms(id) ON DELETE CASCADE,
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  max_score REAL NOT NULL DEFAULT 10,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS athlete_scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  column_id INTEGER NOT NULL REFERENCES team_score_columns(id) ON DELETE CASCADE,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  score REAL,
  coach_note TEXT,
  period_start TEXT NOT NULL,
  period_end TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  UNIQUE(column_id, athlete_id, period_start)
);

CREATE INDEX IF NOT EXISTS idx_team_members_team ON team_members(team_id);
CREATE INDEX IF NOT EXISTS idx_team_members_athlete ON team_members(athlete_id);
CREATE INDEX IF NOT EXISTS idx_sessions_team ON sessions(team_id);
CREATE INDEX IF NOT EXISTS idx_sessions_date ON sessions(session_date);
CREATE INDEX IF NOT EXISTS idx_srec_session ON session_records(session_id);
CREATE INDEX IF NOT EXISTS idx_srec_athlete ON session_records(athlete_id);
CREATE INDEX IF NOT EXISTS idx_sched_team ON schedule_events(team_id);
CREATE INDEX IF NOT EXISTS idx_restxn_res ON resource_transactions(resource_id);
CREATE INDEX IF NOT EXISTS idx_sess_eq_session ON session_equipment(session_id);
CREATE INDEX IF NOT EXISTS idx_scorecol_team ON team_score_columns(team_id);
CREATE INDEX IF NOT EXISTS idx_athscore_col ON athlete_scores(column_id);
CREATE INDEX IF NOT EXISTS idx_athscore_athlete ON athlete_scores(athlete_id);
CREATE TABLE IF NOT EXISTS team_activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  detail TEXT,
  meta_json TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE INDEX IF NOT EXISTS idx_team_log_team ON team_activity_log(team_id);
`;
