import { app } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';
import { SCHEMA_DDL } from '../../shared/ddl';
import { seedDefaultAmmoPlanTemplates } from '../../shared/seed';
import { purgeStaleAmmoSchedules } from '../../shared/purge-stale-ammo-schedules';
import { backfillGunFieldSuggestionsFromAthleteGuns, seedDefaultGunFieldSuggestions } from '../../shared/gun-field-suggestions';
import {
  DEFAULT_TARGET_ASSIGNMENTS,
  isTargetAssignmentKey,
  SIM_TARGETS_CONFIG_KEY,
} from '../../shared/selection-target-assignments';
import type { DbLike } from '../../shared/handlers';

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

/** Close the open DB (if any). Needed before replacing the DB file. */
export function closeDb(): void {
  try {
    _sqlite?.close();
  } catch {
    /* ignore */
  }
  _sqlite = null;
  _db = null;
}

// ---- Schema bootstrap (idempotent CREATE TABLE IF NOT EXISTS) ----
// We ship DDL inline so a fresh .exe self-initializes without migration files.
// During active development the local DB may still have the old classes/class_id schema.
// CREATE TABLE IF NOT EXISTS cannot fix incompatible existing tables, so we backup and
// rebuild only when the schema is known to be incompatible with the current app.
function runMigrations(db: Database.Database) {
  // Columns referenced by DDL indexes must exist before SCHEMA_DDL runs on legacy tables.
  preMigrateLegacyColumns(db);
  preMigrateTrainingYears(db);
  db.exec(SCHEMA_DDL);
  backfillTrainingYears(db);
  migrateStageAthletePlans(db);

  // ---- Incremental migrations for schema additions ----
  addMissingColumn(db, 'disciplines', 'team_id', 'INTEGER REFERENCES teams(id) ON DELETE CASCADE');
  addMissingColumn(db, 'athletes', 'athlete_code', 'TEXT');
  addMissingColumn(db, 'athletes', 'ethnic_group', 'TEXT');
  addMissingColumn(db, 'athletes', 'id_card', 'TEXT');
  addMissingColumn(db, 'athletes', 'id_card_issue_date', 'TEXT');
  addMissingColumn(db, 'athletes', 'id_card_issue_place', 'TEXT');
  addMissingColumn(db, 'athletes', 'email', 'TEXT');
  addMissingColumn(db, 'athletes', 'address', 'TEXT');
  addMissingColumn(db, 'athletes', 'temporary_address', 'TEXT');
  addMissingColumn(db, 'athletes', 'dormitory', 'TEXT');
  addMissingColumn(db, 'athletes', 'height_cm', 'REAL');
  addMissingColumn(db, 'athletes', 'weight_kg', 'REAL');
  addMissingColumn(db, 'athletes', 'skill_group', "TEXT NOT NULL DEFAULT 'unclassified'");
  addMissingColumn(db, 'athletes', 'gear_uniform_rifle', 'TEXT');
  addMissingColumn(db, 'athletes', 'gear_shoes_shooting', 'TEXT');
  addMissingColumn(db, 'athletes', 'gear_gloves_rifle', 'TEXT');
  addMissingColumn(db, 'athletes', 'gear_belt_competition', 'TEXT');
  addMissingColumn(db, 'athletes', 'gear_glasses_shooting', 'TEXT');
  addMissingColumn(db, 'athletes', 'gear_blinder', 'TEXT');
  addMissingColumn(db, 'athletes', 'gear_ear_protection', 'TEXT');
  addMissingColumn(db, 'team_score_columns', 'form_id', 'INTEGER REFERENCES score_forms(id) ON DELETE CASCADE');
  addMissingColumn(db, 'sessions', 'score_columns_json', 'TEXT');
  addMissingColumn(db, 'teams', 'season_goals', 'TEXT');
  addMissingColumn(db, 'teams', 'coach_notes', 'TEXT');
  addMissingColumn(db, 'sessions', 'inventory_finalized_at', 'TEXT');
  addMissingColumn(db, 'sessions', 'default_live_ammo_per_athlete', 'INTEGER DEFAULT 0');
  addMissingColumn(db, 'sessions', 'default_dry_fire_per_athlete', 'INTEGER DEFAULT 0');
  addMissingColumn(db, 'resources', 'compatible_ammo_ids', 'TEXT');
  addMissingColumn(db, 'resources', 'gun_kind', 'TEXT');
  addMissingColumn(db, 'resources', 'gun_serial', 'TEXT');
  addMissingColumn(db, 'resources', 'gun_caliber', 'TEXT');
  addMissingColumn(db, 'resources', 'gun_model', 'TEXT');
  addMissingColumn(db, 'resources', 'gun_manufacturer', 'TEXT');
  addMissingColumn(db, 'resources', 'gun_origin', 'TEXT');
  seedDefaultGunFieldSuggestions(db as unknown as DbLike);
  backfillGunFieldSuggestionsFromAthleteGuns(db as unknown as DbLike);
  ensurePlanCalendarColumns(db);
  addMissingColumn(db, 'training_plans', 'tags', 'TEXT');
  migrateAmmoPlansToSchedules(db);
  purgeStaleAmmoSchedules(db as unknown as DbLike);
  ensureSessionEquipmentTable(db);
  backfillDisciplineTeams(db);
  backfillSessionScheduleEvents(db);
  backfillScoreForms(db);
  migrateSelectionExamsPhase2(db);
  seedSelectionTargetAssignments(db);
  seedContentTargetAssignments(db);
  seedDefaultAmmoPlanTemplates(db as unknown as DbLike);

  if (!isCompatibleSchema(db)) {
    backupCurrentDb(db);
    rebuildSchema(db);
    // rebuildSchema only applies SCHEMA_DDL; re-apply incremental columns.
    ensurePlanCalendarColumns(db);
    addMissingColumn(db, 'training_plans', 'tags', 'TEXT');
  }
}

/** Columns required by athlete-stage calendar queries (legacy DBs + post-rebuild). */
function ensurePlanCalendarColumns(db: Database.Database) {
  addMissingColumn(db, 'plan_stages', 'start_date', 'TEXT');
  addMissingColumn(db, 'plan_stages', 'end_date', 'TEXT');
  addMissingColumn(db, 'plan_stage_athlete_plans', 'start_date', 'TEXT');
  addMissingColumn(db, 'plan_stage_athlete_plans', 'end_date', 'TEXT');
  addMissingColumn(db, 'plan_stage_athlete_plans', 'start_time', 'TEXT');
  addMissingColumn(db, 'plan_stage_athlete_plans', 'end_time', 'TEXT');
  addMissingColumn(db, 'plan_stage_athlete_plans', 'weekdays', 'TEXT');
  addMissingColumn(db, 'plan_stage_athlete_ammo_schedules', 'weekdays', 'TEXT');
  addMissingColumn(db, 'plan_stage_athlete_target_results', 'photo_path', 'TEXT');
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
  // Table missing (CREATE IF NOT EXISTS chưa chạy) — bỏ qua, tránh ALTER fail.
  if (!cols.length) return;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
  }
}

function preMigrateTrainingYears(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS training_years (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      year INTEGER NOT NULL UNIQUE CHECK (year BETWEEN 1900 AND 9999),
      created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
      updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
    );
  `);
  const columns: [string, string][] = [
    ['training_plans', 'INTEGER REFERENCES training_years(id) ON DELETE RESTRICT'],
    ['plans_period', 'INTEGER REFERENCES training_years(id) ON DELETE RESTRICT'],
    ['plan_competitions', 'INTEGER REFERENCES training_years(id) ON DELETE RESTRICT'],
  ];
  for (const [table, def] of columns) {
    const exists = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`).get(table);
    if (exists) addMissingColumn(db, table, 'year_id', def);
  }
}

function backfillTrainingYears(db: Database.Database) {
  db.prepare(`INSERT OR IGNORE INTO training_years (year) VALUES (?)`).run(2026);
  const row = db.prepare(`SELECT id FROM training_years WHERE year = ?`).get(2026) as { id: number };
  const tx = db.transaction(() => {
    db.prepare(`UPDATE training_plans SET year_id = ? WHERE year_id IS NULL OR NOT EXISTS (SELECT 1 FROM training_years ty WHERE ty.id = training_plans.year_id)`).run(row.id);
    db.prepare(`UPDATE plans_period SET year_id = ? WHERE year_id IS NULL OR NOT EXISTS (SELECT 1 FROM training_years ty WHERE ty.id = plans_period.year_id)`).run(row.id);
    db.prepare(`UPDATE plan_competitions SET year_id = ? WHERE year_id IS NULL OR NOT EXISTS (SELECT 1 FROM training_years ty WHERE ty.id = plan_competitions.year_id)`).run(row.id);
  });
  tx();
}

function migrateStageAthletePlans(db: Database.Database) {
  const count = (db.prepare(`SELECT COUNT(*) AS n FROM plan_stage_plans`).get() as { n: number }).n;
  if (!count) return;
  const migrate = db.transaction(() => {
    const links = db.prepare(`
      SELECT psp.id, psp.stage_id, psp.plan_id, psp.sort_order, pc.skill_group
      FROM plan_stage_plans psp
      JOIN plan_stages ps ON ps.id = psp.stage_id
      JOIN plan_competitions pc ON pc.id = ps.competition_id
      JOIN training_plans tp ON tp.id = psp.plan_id AND tp.year_id = pc.year_id
    `).all() as { stage_id: number; plan_id: number; sort_order: number; skill_group: string }[];
    const insert = db.prepare(`
      INSERT OR IGNORE INTO plan_stage_athlete_plans (stage_id, athlete_id, plan_id, sort_order)
      VALUES (?, ?, ?, ?)
    `);
    for (const link of links) {
      const athletes = db.prepare(`
        SELECT id FROM athletes WHERE status = 'active' AND skill_group = ?
      `).all(link.skill_group) as { id: number }[];
      for (const athlete of athletes) insert.run(link.stage_id, athlete.id, link.plan_id, link.sort_order);
    }
    db.prepare(`
      DELETE FROM plan_stage_plans
      WHERE id IN (
        SELECT psp.id FROM plan_stage_plans psp
        JOIN plan_stages ps ON ps.id = psp.stage_id
        JOIN plan_competitions pc ON pc.id = ps.competition_id
        JOIN training_plans tp ON tp.id = psp.plan_id AND tp.year_id = pc.year_id
      )
    `).run();
  });
  migrate();
}

function migrateAmmoPlansToSchedules(db: Database.Database) {
  const hasOld = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'plan_stage_athlete_ammo_plans'`).get();
  const hasNew = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'plan_stage_athlete_ammo_schedules'`).get();
  if (!hasOld || !hasNew) return;
  const migrated = db.prepare(`SELECT COUNT(*) AS n FROM plan_stage_athlete_ammo_schedules`).get() as { n: number };
  if (migrated.n > 0) return;
  const rows = db.prepare(`
    SELECT psaap.id, psaap.stage_id, psaap.athlete_id, psaap.resource_id, psaap.quantity,
      psaap.start_date, psaap.end_date, psaap.note, r.name AS resource_name
    FROM plan_stage_athlete_ammo_plans psaap
    JOIN resources r ON r.id = psaap.resource_id
  `).all() as Array<{
    id: number; stage_id: number; athlete_id: number; resource_id: number; quantity: number;
    start_date: string; end_date: string; note: string | null; resource_name: string;
  }>;
  if (!rows.length) return;
  const tx = db.transaction(() => {
    const insSchedule = db.prepare(`
      INSERT INTO plan_stage_athlete_ammo_schedules
        (stage_id, athlete_id, template_id, name, start_date, end_date, start_time, end_time, note)
      VALUES (?, ?, NULL, ?, ?, ?, NULL, NULL, ?)
    `);
    const insLine = db.prepare(`
      INSERT INTO plan_stage_athlete_ammo_schedule_lines (schedule_id, resource_id, quantity, sort_order)
      VALUES (?, ?, ?, 1)
    `);
    for (const row of rows) {
      const info = insSchedule.run(
        row.stage_id, row.athlete_id, row.resource_name, row.start_date, row.end_date, row.note,
      );
      insLine.run(info.lastInsertRowid, row.resource_id, row.quantity);
    }
    db.prepare(`DELETE FROM plan_stage_athlete_ammo_plans`).run();
  });
  tx();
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

function seedSelectionTargetAssignments(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS selection_target_assignments (
      template TEXT PRIMARY KEY,
      target_id TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
    );
    CREATE TABLE IF NOT EXISTS selection_target_display_names (
      target_id TEXT PRIMARY KEY,
      name_vi TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
    );
    CREATE TABLE IF NOT EXISTS selection_target_visibility (
      target_id TEXT PRIMARY KEY,
      hidden INTEGER NOT NULL DEFAULT 1 CHECK (hidden IN (0, 1)),
      updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
    );
    CREATE TABLE IF NOT EXISTS selection_form_display_names (
      template TEXT PRIMARY KEY,
      name_vi TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
    );
  `);

  // Migrate legacy single SPP row → SPP_S1 + SPP_S2; rebuild CHECK constraint.
  const hasLegacySpp = db.prepare(
    `SELECT 1 AS ok FROM selection_target_assignments WHERE template = 'SPP' LIMIT 1`,
  ).get() as { ok: number } | undefined;
  const hasSppS1 = db.prepare(
    `SELECT 1 AS ok FROM selection_target_assignments WHERE template = 'SPP_S1' LIMIT 1`,
  ).get() as { ok: number } | undefined;
  if (hasLegacySpp || !hasSppS1) {
    const rows = db.prepare(`SELECT template, target_id, updated_at FROM selection_target_assignments`).all() as Array<{
      template: string;
      target_id: string;
      updated_at: string;
    }>;
    const legacySpp = rows.find((r) => r.template === 'SPP');
    db.exec(`
      CREATE TABLE selection_target_assignments_v2 (
        template TEXT PRIMARY KEY,
        target_id TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
        CHECK (template IN ('APM','SPP_S1','SPP_S2','STP','RFP'))
      );
    `);
    const ins = db.prepare(
      `INSERT OR IGNORE INTO selection_target_assignments_v2 (template, target_id, updated_at) VALUES (?, ?, ?)`,
    );
    for (const row of rows) {
      if (row.template === 'SPP') continue;
      if (row.template === 'SPP_S1' || row.template === 'SPP_S2'
        || row.template === 'APM' || row.template === 'STP' || row.template === 'RFP') {
        ins.run(row.template, row.target_id, row.updated_at);
      }
    }
    const sppTarget = legacySpp?.target_id ?? 'issf-pp25';
    const sppAt = legacySpp?.updated_at ?? new Date().toISOString();
    ins.run('SPP_S1', sppTarget, sppAt);
    ins.run('SPP_S2', sppTarget, sppAt);
    db.exec(`
      DROP TABLE selection_target_assignments;
      ALTER TABLE selection_target_assignments_v2 RENAME TO selection_target_assignments;
    `);
  }

  // PAIR: rebuild CHECK để nhận template PAIR (bảng cũ CHECK không có PAIR).
  const hasPair = db.prepare(`SELECT 1 AS ok FROM selection_target_assignments WHERE template = 'PAIR' LIMIT 1`).get() as { ok: number } | undefined;
  if (!hasPair) {
    const rows = db.prepare(`SELECT template, target_id, updated_at FROM selection_target_assignments`).all() as Array<{
      template: string;
      target_id: string;
      updated_at: string;
    }>;
    db.exec(`
      CREATE TABLE selection_target_assignments_v2 (
        template TEXT PRIMARY KEY,
        target_id TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
        CHECK (template IN ('APM','SPP_S1','SPP_S2','STP','RFP','PAIR'))
      );
    `);
    const ins = db.prepare(
      `INSERT OR IGNORE INTO selection_target_assignments_v2 (template, target_id, updated_at) VALUES (?, ?, ?)`,
    );
    for (const row of rows) {
      if (row.template === 'APM' || row.template === 'SPP_S1' || row.template === 'SPP_S2'
        || row.template === 'STP' || row.template === 'RFP') {
        ins.run(row.template, row.target_id, row.updated_at);
      }
    }
    ins.run('PAIR', 'issf-rfp25', new Date().toISOString());
    db.exec(`
      DROP TABLE selection_target_assignments;
      ALTER TABLE selection_target_assignments_v2 RENAME TO selection_target_assignments;
    `);
  }

  const seed = db.prepare(`INSERT OR IGNORE INTO selection_target_assignments (template, target_id) VALUES (?, ?)`);
  seed.run('APM', 'issf-ap10');
  seed.run('SPP_S1', 'issf-pp25');
  seed.run('SPP_S2', 'issf-pp25');
  seed.run('STP', 'issf-pp25');
  seed.run('RFP', 'issf-rfp25');
  seed.run('PAIR', 'issf-rfp25');
}

/**
 * Freeze current global target assignment into each existing content's config_json.sim_targets.
 * Lịch sử payload chấm xong render lại đúng bia đã dùng; content mới không có sim_targets
 * vẫn fall back về global map (giờ cố định) → defaults.
 */
function seedContentTargetAssignments(db: Database.Database) {
  const rows = db.prepare(`SELECT template, target_id FROM selection_target_assignments`).all() as { template: string; target_id: string }[];
  const globalMap: Record<string, string> = { ...DEFAULT_TARGET_ASSIGNMENTS };
  for (const r of rows) if (isTargetAssignmentKey(r.template)) globalMap[r.template] = r.target_id;

  const contents = db.prepare(`SELECT id, config_json FROM selection_contents`).all() as { id: number; config_json: string }[];
  const up = db.prepare(`UPDATE selection_contents SET config_json = ? WHERE id = ?`);
  const tx = db.transaction(() => {
    for (const c of contents) {
      let cfg: Record<string, unknown> = {};
      try { cfg = JSON.parse(c.config_json || '{}'); } catch { /* giữ {} */ }
      if (cfg[SIM_TARGETS_CONFIG_KEY] !== undefined) continue; // không ghi đè
      cfg[SIM_TARGETS_CONFIG_KEY] = globalMap;
      up.run(JSON.stringify(cfg), c.id);
    }
  });
  tx();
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
