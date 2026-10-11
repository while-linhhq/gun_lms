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
  id_card_issue_date TEXT,
  id_card_issue_place TEXT,
  email TEXT,
  address TEXT,
  temporary_address TEXT,
  dormitory TEXT,
  height_cm REAL,
  weight_kg REAL,
  skill_group TEXT NOT NULL DEFAULT 'unclassified',
  gear_uniform_rifle TEXT,
  gear_shoes_shooting TEXT,
  gear_gloves_rifle TEXT,
  gear_belt_competition TEXT,
  gear_glasses_shooting TEXT,
  gear_blinder TEXT,
  gear_ear_protection TEXT,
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
CREATE TABLE IF NOT EXISTS athlete_guns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  gun_kind TEXT,
  gun_serial TEXT,
  gun_caliber TEXT,
  gun_model TEXT,
  gun_manufacturer TEXT,
  gun_origin TEXT,
  note TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE INDEX IF NOT EXISTS idx_athlete_guns_athlete ON athlete_guns(athlete_id);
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
CREATE TABLE IF NOT EXISTS training_years (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  year INTEGER NOT NULL UNIQUE CHECK (year BETWEEN 1900 AND 9999),
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS training_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  year_id INTEGER REFERENCES training_years(id) ON DELETE RESTRICT,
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
  year_id INTEGER REFERENCES training_years(id) ON DELETE RESTRICT,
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
  gun_kind TEXT,
  gun_serial TEXT,
  gun_caliber TEXT,
  gun_model TEXT,
  gun_manufacturer TEXT,
  gun_origin TEXT,
  note TEXT
);
CREATE TABLE IF NOT EXISTS gun_field_suggestions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  field_key TEXT NOT NULL,
  value TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  UNIQUE(field_key, value)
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

CREATE TABLE IF NOT EXISTS competition_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  discipline_id INTEGER REFERENCES disciplines(id) ON DELETE SET NULL,
  code TEXT,
  name TEXT NOT NULL,
  gender TEXT NOT NULL,
  age_category TEXT,
  scoring_template TEXT NOT NULL,
  config_json TEXT NOT NULL DEFAULT '{}',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS selection_pool (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  UNIQUE(athlete_id)
);
CREATE TABLE IF NOT EXISTS selection_seasons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gender TEXT NOT NULL,
  year INTEGER NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  UNIQUE(gender, year)
);
CREATE TABLE IF NOT EXISTS selection_competitions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id INTEGER NOT NULL REFERENCES selection_seasons(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  UNIQUE(season_id, name)
);
CREATE TABLE IF NOT EXISTS selection_contents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  competition_id INTEGER NOT NULL REFERENCES selection_competitions(id) ON DELETE CASCADE,
  legacy_event_id INTEGER REFERENCES competition_events(id) ON DELETE SET NULL,
  code TEXT,
  name TEXT NOT NULL,
  scoring_template TEXT NOT NULL,
  config_json TEXT NOT NULL DEFAULT '{}',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS selection_exams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  competition_event_id INTEGER REFERENCES competition_events(id),
  content_id INTEGER REFERENCES selection_contents(id),
  exam_date TEXT NOT NULL,
  team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL,
  location TEXT,
  coach_name TEXT,
  note TEXT,
  exam_type TEXT NOT NULL DEFAULT 'selection',
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS selection_exam_participants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  exam_id INTEGER NOT NULL REFERENCES selection_exams(id) ON DELETE CASCADE,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  attendance_status TEXT NOT NULL DEFAULT 'pending',
  rank INTEGER,
  pass_override INTEGER,
  pass_override_reason TEXT,
  score_payload_json TEXT NOT NULL DEFAULT '{}',
  score_computed_json TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  UNIQUE(exam_id, athlete_id)
);
CREATE INDEX IF NOT EXISTS idx_comp_events_active ON competition_events(is_active);
CREATE INDEX IF NOT EXISTS idx_sel_pool_athlete ON selection_pool(athlete_id);
CREATE INDEX IF NOT EXISTS idx_sel_seasons_gender_year ON selection_seasons(gender, year);
CREATE INDEX IF NOT EXISTS idx_sel_comp_season ON selection_competitions(season_id);
CREATE INDEX IF NOT EXISTS idx_sel_content_comp ON selection_contents(competition_id);
CREATE INDEX IF NOT EXISTS idx_sel_exams_team ON selection_exams(team_id);
CREATE INDEX IF NOT EXISTS idx_sel_exams_content ON selection_exams(content_id);
CREATE INDEX IF NOT EXISTS idx_sel_exams_date ON selection_exams(exam_date);
CREATE INDEX IF NOT EXISTS idx_sel_part_exam ON selection_exam_participants(exam_id);
CREATE INDEX IF NOT EXISTS idx_sel_part_athlete ON selection_exam_participants(athlete_id);

CREATE TABLE IF NOT EXISTS athlete_tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  color TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  UNIQUE (athlete_id, normalized_name),
  CHECK (length(name) BETWEEN 1 AND 40),
  CHECK (color IN ('red','orange','yellow','green','blue','purple','pink','teal')),
  CHECK (is_active IN (0, 1))
);
CREATE TABLE IF NOT EXISTS selection_participant_tags (
  participant_id INTEGER NOT NULL REFERENCES selection_exam_participants(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES athlete_tags(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY (participant_id, tag_id)
);
CREATE TABLE IF NOT EXISTS session_record_tags (
  session_record_id INTEGER NOT NULL REFERENCES session_records(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES athlete_tags(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY (session_record_id, tag_id)
);
CREATE INDEX IF NOT EXISTS idx_athlete_tags_athlete ON athlete_tags(athlete_id);
CREATE INDEX IF NOT EXISTS idx_selection_participant_tags_tag ON selection_participant_tags(tag_id);
CREATE INDEX IF NOT EXISTS idx_session_record_tags_tag ON session_record_tags(tag_id);

CREATE TABLE IF NOT EXISTS analytics_alert_settings (
  skill_group TEXT PRIMARY KEY,
  decline_streak_count INTEGER NOT NULL DEFAULT 3,
  below_group_median_percentage REAL NOT NULL DEFAULT 10,
  attendance_threshold_percentage REAL NOT NULL DEFAULT 80,
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  CHECK (skill_group IN ('group_1', 'group_2', 'group_3', 'unclassified')),
  CHECK (decline_streak_count >= 2),
  CHECK (below_group_median_percentage BETWEEN 0 AND 100),
  CHECK (attendance_threshold_percentage BETWEEN 0 AND 100)
);
INSERT OR IGNORE INTO analytics_alert_settings
  (skill_group, decline_streak_count, below_group_median_percentage, attendance_threshold_percentage)
VALUES
  ('group_1', 3, 10, 80),
  ('group_2', 3, 10, 80),
  ('group_3', 3, 10, 80),
  ('unclassified', 3, 10, 80);

-- Global per-form / per-SPP-stage simulated target assignment (tab "bia giả lập").
CREATE TABLE IF NOT EXISTS selection_target_assignments (
  template TEXT PRIMARY KEY,
  target_id TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  CHECK (template IN ('APM','SPP_S1','SPP_S2','STP','RFP','PAIR'))
);
INSERT OR IGNORE INTO selection_target_assignments (template, target_id) VALUES
  ('APM','issf-ap10'),
  ('SPP_S1','issf-pp25'),
  ('SPP_S2','issf-pp25'),
  ('STP','issf-pp25'),
  ('RFP','issf-rfp25'),
  ('PAIR','issf-rfp25');

-- Optional display-name overrides for catalog targets (id giữ nguyên).
CREATE TABLE IF NOT EXISTS selection_target_display_names (
  target_id TEXT PRIMARY KEY,
  name_vi TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

-- Soft-hide catalog targets from pickers (id + lịch sử vẫn giữ nguyên).
CREATE TABLE IF NOT EXISTS selection_target_visibility (
  target_id TEXT PRIMARY KEY,
  hidden INTEGER NOT NULL DEFAULT 1 CHECK (hidden IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

-- Optional display-name overrides for score form templates (tab "Form điểm").
CREATE TABLE IF NOT EXISTS selection_form_display_names (
  template TEXT PRIMARY KEY,
  name_vi TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

-- Plan board: skill group → competition (giải) → stage (giai đoạn) → training plans
CREATE TABLE IF NOT EXISTS plan_competitions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  year_id INTEGER REFERENCES training_years(id) ON DELETE RESTRICT,
  skill_group TEXT NOT NULL,
  name TEXT NOT NULL,
  note TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS plan_stages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  competition_id INTEGER NOT NULL REFERENCES plan_competitions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  note TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  start_date TEXT,
  end_date TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS plan_stage_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stage_id INTEGER NOT NULL REFERENCES plan_stages(id) ON DELETE CASCADE,
  plan_id INTEGER NOT NULL REFERENCES training_plans(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(stage_id, plan_id)
);
CREATE TABLE IF NOT EXISTS plan_stage_athlete_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stage_id INTEGER NOT NULL REFERENCES plan_stages(id) ON DELETE CASCADE,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  plan_id INTEGER NOT NULL REFERENCES training_plans(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  start_date TEXT,
  end_date TEXT,
  start_time TEXT,
  end_time TEXT,
  weekdays TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  UNIQUE(stage_id, athlete_id, plan_id)
);
CREATE TABLE IF NOT EXISTS plan_stage_athlete_ammo_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stage_id INTEGER NOT NULL REFERENCES plan_stages(id) ON DELETE CASCADE,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  resource_id INTEGER NOT NULL REFERENCES resources(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS ammo_plan_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  year_id INTEGER NOT NULL REFERENCES training_years(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS ammo_plan_template_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  template_id INTEGER NOT NULL REFERENCES ammo_plan_templates(id) ON DELETE CASCADE,
  resource_id INTEGER NOT NULL REFERENCES resources(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS plan_stage_athlete_ammo_schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stage_id INTEGER NOT NULL REFERENCES plan_stages(id) ON DELETE CASCADE,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  template_id INTEGER REFERENCES ammo_plan_templates(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  weekdays TEXT,
  start_time TEXT,
  end_time TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS plan_stage_athlete_ammo_schedule_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  schedule_id INTEGER NOT NULL REFERENCES plan_stage_athlete_ammo_schedules(id) ON DELETE CASCADE,
  resource_id INTEGER NOT NULL REFERENCES resources(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_stage_athlete_ammo_stage_athlete
  ON plan_stage_athlete_ammo_plans(stage_id, athlete_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_ammo_plan_templates_year ON ammo_plan_templates(year_id, sort_order, id);
CREATE INDEX IF NOT EXISTS idx_ammo_plan_template_lines_template ON ammo_plan_template_lines(template_id, sort_order, id);
CREATE INDEX IF NOT EXISTS idx_stage_athlete_ammo_schedules_stage_athlete
  ON plan_stage_athlete_ammo_schedules(stage_id, athlete_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_stage_athlete_ammo_schedule_lines_schedule
  ON plan_stage_athlete_ammo_schedule_lines(schedule_id, sort_order, id);
CREATE INDEX IF NOT EXISTS idx_training_plans_year ON training_plans(year_id, id);
CREATE INDEX IF NOT EXISTS idx_plans_period_year ON plans_period(year_id, id);
CREATE INDEX IF NOT EXISTS idx_plan_comp_skill ON plan_competitions(skill_group, sort_order, id);
CREATE INDEX IF NOT EXISTS idx_plan_comp_year_skill ON plan_competitions(year_id, skill_group, sort_order, id);
CREATE INDEX IF NOT EXISTS idx_plan_stages_comp ON plan_stages(competition_id, sort_order, id);
CREATE INDEX IF NOT EXISTS idx_plan_stage_plans_stage ON plan_stage_plans(stage_id, sort_order, id);
CREATE INDEX IF NOT EXISTS idx_stage_athlete_plans_stage_athlete ON plan_stage_athlete_plans(stage_id, athlete_id, sort_order, id);
CREATE INDEX IF NOT EXISTS idx_stage_athlete_plans_plan ON plan_stage_athlete_plans(plan_id);

-- Training plan attachments (PDF / DOCX / XLSX) — metadata + base64 blob for shared Electron/web
CREATE TABLE IF NOT EXISTS training_plan_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id INTEGER NOT NULL REFERENCES training_plans(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  ext TEXT NOT NULL,
  mime TEXT,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  storage_key TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS training_plan_file_blobs (
  storage_key TEXT PRIMARY KEY,
  data_base64 TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_plan_files_plan ON training_plan_files(plan_id, sort_order, id);

CREATE TABLE IF NOT EXISTS plan_stage_athlete_target_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stage_id INTEGER NOT NULL REFERENCES plan_stages(id) ON DELETE CASCADE,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  target_date TEXT NOT NULL,
  target_id TEXT NOT NULL,
  shots TEXT NOT NULL DEFAULT '[]',
  total_score REAL NOT NULL DEFAULT 0,
  inner_tens INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  photo_path TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE INDEX IF NOT EXISTS idx_target_results_stage_athlete ON plan_stage_athlete_target_results(stage_id, athlete_id);
`;
