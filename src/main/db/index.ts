import { app } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';
import { SCHEMA_DDL } from '../../shared/ddl';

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
// During active development the local DB may still have the old classes/class_id schema.
// CREATE TABLE IF NOT EXISTS cannot fix incompatible existing tables, so we backup and
// rebuild only when the schema is known to be incompatible with the current app.
function runMigrations(db: Database.Database) {
  // Legacy DBs may have tables without team_id — add columns before SCHEMA_DDL indexes run.
  preMigrateLegacyColumns(db);
  db.exec(SCHEMA_DDL);

  // ---- Incremental migrations for schema additions ----
  addMissingColumn(db, 'disciplines', 'team_id', 'INTEGER REFERENCES teams(id) ON DELETE CASCADE');
  addMissingColumn(db, 'athletes', 'athlete_code', 'TEXT');
  addMissingColumn(db, 'athletes', 'ethnic_group', 'TEXT');
  addMissingColumn(db, 'athletes', 'id_card', 'TEXT');
  addMissingColumn(db, 'athletes', 'email', 'TEXT');
  addMissingColumn(db, 'athletes', 'address', 'TEXT');
  addMissingColumn(db, 'athletes', 'dormitory', 'TEXT');
  addMissingColumn(db, 'athletes', 'height_cm', 'REAL');
  addMissingColumn(db, 'athletes', 'weight_kg', 'REAL');
  addMissingColumn(db, 'athletes', 'skill_group', "TEXT NOT NULL DEFAULT 'unclassified'");
  addMissingColumn(db, 'team_score_columns', 'form_id', 'INTEGER REFERENCES score_forms(id) ON DELETE CASCADE');
  addMissingColumn(db, 'sessions', 'score_columns_json', 'TEXT');
  addMissingColumn(db, 'teams', 'season_goals', 'TEXT');
  addMissingColumn(db, 'teams', 'coach_notes', 'TEXT');
  addMissingColumn(db, 'sessions', 'inventory_finalized_at', 'TEXT');
  addMissingColumn(db, 'sessions', 'default_live_ammo_per_athlete', 'INTEGER DEFAULT 0');
  addMissingColumn(db, 'sessions', 'default_dry_fire_per_athlete', 'INTEGER DEFAULT 0');
  addMissingColumn(db, 'resources', 'compatible_ammo_ids', 'TEXT');
  ensureSessionEquipmentTable(db);
  backfillDisciplineTeams(db);
  backfillSessionScheduleEvents(db);
  backfillScoreForms(db);
  migrateSelectionExamsPhase2(db);

  if (!isCompatibleSchema(db)) {
    backupCurrentDb(db);
    rebuildSchema(db);
  }
}

function backfillDisciplineTeams(db: Database.Database) {
  const discRows = db.prepare(`SELECT id, team_id FROM disciplines`).all() as { id: number; team_id: number | null }[];
  const nullIds = discRows.filter((r) => r.team_id === null || r.team_id === undefined);
  if (nullIds.length === 0) return;

  // Prefer team_id from linked sessions
  db.exec(`
    UPDATE disciplines SET team_id = (
      SELECT s.team_id FROM sessions s
      WHERE s.discipline_id = disciplines.id AND s.team_id IS NOT NULL
      GROUP BY s.team_id ORDER BY COUNT(*) DESC LIMIT 1
    ) WHERE team_id IS NULL;
  `);
  // Fallback: first team (team1Id)
  const firstTeamId = (db.prepare(`SELECT id FROM teams ORDER BY id LIMIT 1`).get() as { id: number } | undefined)?.id;
  if (firstTeamId) {
    db.prepare(`UPDATE disciplines SET team_id = ? WHERE team_id IS NULL`).run(firstTeamId);
  }
}

function backfillSessionScheduleEvents(db: Database.Database) {
  const sessions = db.prepare(`
    SELECT s.id, s.team_id, s.discipline_id, s.plan_id, s.session_date, s.location, s.title, s.note
    FROM sessions s
    LEFT JOIN schedule_events se ON se.session_id = s.id
    WHERE se.id IS NULL
  `).all() as {
    id: number; team_id: number; discipline_id: number | null; plan_id: number | null;
    session_date: string; location: string | null; title: string | null; note: string | null;
  }[];
  if (sessions.length === 0) return;

  const ins = db.prepare(`
    INSERT INTO schedule_events (team_id, event_type, title, start_datetime, end_datetime, location, plan_id, discipline_id, session_id, color, note)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const tx = db.transaction(() => {
    for (const s of sessions) {
      const eventType = s.plan_id ? 'plan_training' : 'training';
      ins.run(
        s.team_id,
        eventType,
        s.title || `Buổi tập ngày ${s.session_date}`,
        `${s.session_date}T08:00`,
        `${s.session_date}T10:00`,
        s.location,
        s.plan_id,
        s.discipline_id,
        s.id,
        eventType === 'plan_training' ? '#8b5cf6' : '#2563eb',
        s.note,
      );
    }
  });
  tx();
}

function backfillScoreForms(db: Database.Database) {
  const orphanCols = db.prepare(`SELECT tsc.id, tsc.team_id, tsc.name FROM team_score_columns tsc WHERE tsc.form_id IS NULL`).all() as { id: number; team_id: number; name: string }[];
  if (orphanCols.length === 0) return;
  // Group by team, create one form per team, link columns
  const teamGroups = orphanCols.reduce((acc, c) => {
    if (!acc[c.team_id]) acc[c.team_id] = [];
    acc[c.team_id].push(c);
    return acc;
  }, {} as Record<number, typeof orphanCols>);
  const tx = db.transaction(() => {
    for (const [teamId, cols] of Object.entries(teamGroups)) {
      const info = db.prepare(`INSERT INTO score_forms (team_id, title) VALUES (?, ?)`).run(Number(teamId), `Form điểm`);
      const formId = info.lastInsertRowid;
      const upd = db.prepare(`UPDATE team_score_columns SET form_id = ? WHERE id = ?`);
      for (const col of cols) {
        upd.run(formId, col.id);
      }
    }
  });
  tx();
}

function addMissingColumn(db: Database.Database, table: string, column: string, def: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
  }
}

function preMigrateLegacyColumns(db: Database.Database) {
  const legacy: [string, string, string][] = [
    ['disciplines', 'team_id', 'INTEGER REFERENCES teams(id) ON DELETE CASCADE'],
    ['schedule_events', 'team_id', 'INTEGER REFERENCES teams(id) ON DELETE CASCADE'],
    ['team_score_columns', 'team_id', 'INTEGER NOT NULL DEFAULT 0 REFERENCES teams(id) ON DELETE CASCADE'],
    ['sessions', 'team_id', 'INTEGER REFERENCES teams(id) ON DELETE CASCADE'],
  ];
  for (const [table, column, def] of legacy) {
    const exists = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`).get(table);
    if (exists) addMissingColumn(db, table, column, def);
  }
}

function ensureSessionEquipmentTable(db: Database.Database) {
  db.exec(`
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
    CREATE INDEX IF NOT EXISTS idx_sess_eq_session ON session_equipment(session_id);
  `);
}

function migrateSelectionExamsPhase2(db: Database.Database) {
  addMissingColumn(db, 'selection_exams', 'content_id', 'INTEGER REFERENCES selection_contents(id)');

  const cols = db.prepare(`PRAGMA table_info(selection_exams)`).all() as { name: string; notnull: number }[];
  const teamCol = cols.find((c) => c.name === 'team_id');
  const eventCol = cols.find((c) => c.name === 'competition_event_id');
  if (teamCol?.notnull === 1 || eventCol?.notnull === 1) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS selection_exams_phase2 (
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
    `);
    db.exec(`
      INSERT INTO selection_exams_phase2 (
        id, name, competition_event_id, content_id, exam_date, team_id,
        location, coach_name, note, exam_type, created_at, updated_at
      )
      SELECT
        id, name, competition_event_id, content_id, exam_date, team_id,
        location, coach_name, note, exam_type, created_at, updated_at
      FROM selection_exams;
    `);
    db.exec(`DROP TABLE selection_exams;`);
    db.exec(`ALTER TABLE selection_exams_phase2 RENAME TO selection_exams;`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_sel_exams_team ON selection_exams(team_id);`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_sel_exams_content ON selection_exams(content_id);`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_sel_exams_date ON selection_exams(exam_date);`);
  }
}

function isCompatibleSchema(db: Database.Database): boolean {
  const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[];
  const tableNames = new Set(tables.map((t) => t.name));
  if (!tableNames.has('teams') || !tableNames.has('team_members') || !tableNames.has('sessions')) return false;

  const sessionCols = db.prepare(`PRAGMA table_info(sessions)`).all() as { name: string }[];
  const cols = new Set(sessionCols.map((c) => c.name));
  return cols.has('team_id') && cols.has('plan_id') && !cols.has('class_id');
}

function backupCurrentDb(db: Database.Database) {
  const backupPath = path.join(
    getDataDir(),
    `gun_lms.backup-before-schema-reset.${new Date().toISOString().replace(/[:.]/g, '-')}.db`,
  );
  try {
    db.prepare(`VACUUM INTO ?`).run(backupPath);
  } catch (error) {
    console.warn('Failed to backup incompatible DB before schema reset:', error);
  }
}

function rebuildSchema(db: Database.Database) {
  const tables = db.prepare(`
    SELECT name FROM sqlite_master
    WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
  `).all() as { name: string }[];

  db.pragma('foreign_keys = OFF');
  const tx = db.transaction(() => {
    for (const { name } of tables) {
      db.prepare(`DROP TABLE IF EXISTS "${name.replace(/"/g, '""')}"`).run();
    }
    db.exec(SCHEMA_DDL);
  });
  tx();
  db.pragma('foreign_keys = ON');
}
