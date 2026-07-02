import { app } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';

let _db: ReturnType<typeof drizzle<typeof schema>> | null = null;
let _sqlite: Database.Database | null = null;

export function getDataDir(): string {
  const dir = app.getPath('userData');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getMediaDir(sub = ''): string {
  const dir = path.join(getDataDir(), 'media', sub);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getDbPath(): string {
  return path.join(getDataDir(), 'gun_lms.db');
}

export function getDb() {
  if (_db) return _db;
  const dbPath = getDbPath();
  _sqlite = new Database(dbPath);
  _sqlite.pragma('journal_mode = WAL');
  _sqlite.pragma('foreign_keys = ON');
  _db = drizzle(_sqlite, { schema });
  runMigrations(_sqlite);
  return _db;
}

export function rawDb(): Database.Database {
  if (!_sqlite) getDb();
  return _sqlite!;
}

// ---- Schema bootstrap (idempotent CREATE TABLE IF NOT EXISTS) ----
// We ship DDL inline so a fresh .exe self-initializes without migration files.
function runMigrations(db: Database.Database) {
  db.exec(`
  CREATE TABLE IF NOT EXISTS classes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
    updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
  );
  CREATE TABLE IF NOT EXISTS athletes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
    full_name TEXT NOT NULL,
    dob TEXT, gender TEXT, phone TEXT,
    avatar_path TEXT, join_date TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
    updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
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
  CREATE TABLE IF NOT EXISTS athlete_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
    title TEXT NOT NULL, file_path TEXT NOT NULL, doc_type TEXT,
    uploaded_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
  );
  CREATE TABLE IF NOT EXISTS disciplines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    distance_m INTEGER, series_count INTEGER, shots_per_series INTEGER,
    max_score REAL,
    scoring_type TEXT NOT NULL DEFAULT 'integer',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
  );
  CREATE TABLE IF NOT EXISTS training_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE,
    title TEXT NOT NULL, content TEXT,
    discipline_id INTEGER REFERENCES disciplines(id) ON DELETE SET NULL,
    tags TEXT,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
    updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
  );
  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE,
    discipline_id INTEGER REFERENCES disciplines(id) ON DELETE SET NULL,
    plan_id INTEGER REFERENCES training_plans(id) ON DELETE SET NULL,
    session_date TEXT NOT NULL,
    location TEXT, title TEXT, note TEXT,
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
    class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE,
    period_type TEXT NOT NULL,
    period_start TEXT NOT NULL, period_end TEXT,
    title TEXT NOT NULL, content TEXT,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
  );
  CREATE TABLE IF NOT EXISTS schedule_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE,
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
    class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    resource_type TEXT NOT NULL DEFAULT 'ammo',
    unit TEXT,
    current_qty REAL NOT NULL DEFAULT 0,
    min_qty REAL DEFAULT 0,
    note TEXT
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

  CREATE INDEX IF NOT EXISTS idx_athletes_class ON athletes(class_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_class ON sessions(class_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_date ON sessions(session_date);
  CREATE INDEX IF NOT EXISTS idx_srec_session ON session_records(session_id);
  CREATE INDEX IF NOT EXISTS idx_srec_athlete ON session_records(athlete_id);
  CREATE INDEX IF NOT EXISTS idx_sched_class ON schedule_events(class_id);
  CREATE INDEX IF NOT EXISTS idx_restxn_res ON resource_transactions(resource_id);
  `);
}
