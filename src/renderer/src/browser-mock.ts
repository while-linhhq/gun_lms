// Browser test harness — runs the app UI in a plain browser (Vite dev server)
// without Electron. A sql.js (SQLite WASM) database implements the same DbLike
// contract as better-sqlite3, so the exact same shared handlers + seed logic
// runs here. Data persists to localStorage so CRUD survives a page reload.
//
// Activated from main.tsx when window.api is absent (i.e. not inside Electron).

import initSqlJs, { type Database } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { SCHEMA_DDL } from '@shared/ddl';
import { createHandlers, type DbLike, type StmtLike } from '@shared/handlers';
import { seedDemo, seedDefaultAmmoPlanTemplates } from '@shared/seed';
import { purgeStaleAmmoSchedules } from '@shared/purge-stale-ammo-schedules';
import { backfillGunFieldSuggestionsFromAthleteGuns, seedDefaultGunFieldSuggestions } from '@shared/gun-field-suggestions';
import { isPersistedMutation } from './lib/persistence-channels';

const STORAGE_KEY = 'gun_lms_db_v1';
const IDB_NAME = 'gun_lms';
const IDB_STORE = 'kv';
const IDB_DB_KEY = 'db_v1';
const IDB_BACKUP_KEY = 'db_backup_v1';

function idbOpen(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key: string): Promise<Uint8Array | null> {
  try {
    const idb = await idbOpen();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as Uint8Array | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSet(key: string, value: Uint8Array): Promise<void> {
  const idb = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbRemove(key: string): Promise<void> {
  try {
    const idb = await idbOpen();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const sub = bytes.subarray(i, i + chunk);
    bin += String.fromCharCode.apply(null, Array.from(sub) as number[]);
  }
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

// Wrap a sql.js Database in the better-sqlite3-like DbLike contract.
function makeDbLike(db: Database): DbLike {
  const prepare = (sql: string): StmtLike => ({
    all(...params: any[]) {
      const stmt = db.prepare(sql);
      try {
        if (params.length) stmt.bind(params);
        const rows: any[] = [];
        while (stmt.step()) rows.push(stmt.getAsObject());
        return rows;
      } finally {
        stmt.free();
      }
    },
    get(...params: any[]) {
      const stmt = db.prepare(sql);
      try {
        if (params.length) stmt.bind(params);
        return stmt.step() ? stmt.getAsObject() : undefined;
      } finally {
        stmt.free();
      }
    },
    run(...params: any[]) {
      db.run(sql, params.length ? params : undefined);
      const changes = db.getRowsModified();
      const res = db.exec('SELECT last_insert_rowid() AS id');
      const lastInsertRowid = res.length ? Number(res[0].values[0][0]) : 0;
      return { lastInsertRowid, changes };
    },
  });

  return {
    prepare,
    exec(sql: string) {
      db.exec(sql);
    },
    // better-sqlite3 transaction() returns a wrapped fn; emulate with
    // BEGIN/COMMIT and rollback on throw. sql.js is synchronous.
    transaction<T extends (...args: any[]) => any>(fn: T): T {
      return ((...args: any[]) => {
        db.exec('BEGIN');
        try {
          const out = fn(...args);
          db.exec('COMMIT');
          return out;
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }
      }) as T;
    },
  };
}

export async function installBrowserMock(): Promise<void> {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });

  let db: Database;
  let savedSource: 'localStorage' | 'indexedDB' | 'new' = 'new';
  const ls = localStorage.getItem(STORAGE_KEY);
  if (ls) {
    db = new SQL.Database(fromBase64(ls));
    savedSource = 'localStorage';
  } else {
    const idbBytes = await idbGet(IDB_DB_KEY);
    if (idbBytes) {
      db = new SQL.Database(idbBytes);
      savedSource = 'indexedDB';
    } else {
      db = new SQL.Database();
    }
  }

  db.exec('PRAGMA foreign_keys = ON;');

  const hadPersistedData = !!ls || savedSource === 'indexedDB';
  let wasWiped = false;
  let schemaMigrationChanged = false;

  // ---- Schema Check & Auto-Wipe for Stale Data ----
  // Old schema (e.g. sessions.class_id) cannot be migrated in-place; must rebuild.
  const isCompatibleSchema = () => {
    const tables = db.exec(`SELECT name FROM sqlite_master WHERE type = 'table'`);
    if (!tables.length) return false;
    const tableNames = new Set(tables[0].values.map((r: any) => r[0] as string));
    if (!tableNames.has('teams') || !tableNames.has('team_members') || !tableNames.has('sessions')) return false;

    const sessionCols = db.exec(`PRAGMA table_info(sessions)`);
    if (!sessionCols.length) return false;
    const cols = new Set(sessionCols[0].values.map((r: any) => r[1] as string));
    return cols.has('team_id') && cols.has('plan_id') && !cols.has('class_id');
  };

  if (hadPersistedData && !isCompatibleSchema()) {
    console.warn('[browser-mock] Incompatible schema detected. Backing up then wiping local database.');
    try {
      const backupBytes = db.export();
      await idbSet(IDB_BACKUP_KEY, backupBytes);
      console.warn('[browser-mock] Pre-wipe backup saved to IndexedDB key:', IDB_BACKUP_KEY);
    } catch (err) {
      console.warn('[browser-mock] Could not save pre-wipe backup', err);
    }
    wasWiped = true;
    const tables = db.exec(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`);
    db.exec('PRAGMA foreign_keys = OFF;');
    if (tables.length) {
      for (const t of tables[0].values) {
        db.exec(`DROP TABLE IF EXISTS "${t[0]}"`);
      }
    }
    db.exec('PRAGMA foreign_keys = ON;');
    localStorage.removeItem(STORAGE_KEY);
    await idbRemove(IDB_DB_KEY);
    savedSource = 'new';
  }

  // Columns referenced by DDL indexes must exist before schema bootstrap on persisted DBs.
  db.exec(`
    CREATE TABLE IF NOT EXISTS training_years (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      year INTEGER NOT NULL UNIQUE CHECK (year BETWEEN 1900 AND 9999),
      created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
      updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
    );
  `);
  addMissingColumn('training_plans', 'year_id', 'INTEGER REFERENCES training_years(id) ON DELETE RESTRICT');
  addMissingColumn('plans_period', 'year_id', 'INTEGER REFERENCES training_years(id) ON DELETE RESTRICT');
  addMissingColumn('plan_competitions', 'year_id', 'INTEGER REFERENCES training_years(id) ON DELETE RESTRICT');

  // Create tables using current schema
  db.exec(SCHEMA_DDL);
  addMissingColumn('disciplines', 'team_id', 'INTEGER REFERENCES teams(id) ON DELETE CASCADE');
  addMissingColumn('athletes', 'athlete_code', 'TEXT');
  addMissingColumn('athletes', 'ethnic_group', 'TEXT');
  addMissingColumn('athletes', 'id_card', 'TEXT');
  addMissingColumn('athletes', 'id_card_issue_date', 'TEXT');
  addMissingColumn('athletes', 'id_card_issue_place', 'TEXT');
  addMissingColumn('athletes', 'email', 'TEXT');
  addMissingColumn('athletes', 'address', 'TEXT');
  addMissingColumn('athletes', 'temporary_address', 'TEXT');
  addMissingColumn('athletes', 'dormitory', 'TEXT');
  addMissingColumn('athletes', 'height_cm', 'REAL');
  addMissingColumn('athletes', 'weight_kg', 'REAL');
  addMissingColumn('athletes', 'skill_group', "TEXT NOT NULL DEFAULT 'unclassified'");
  addMissingColumn('athletes', 'gear_uniform_rifle', 'TEXT');
  addMissingColumn('athletes', 'gear_shoes_shooting', 'TEXT');
  addMissingColumn('athletes', 'gear_gloves_rifle', 'TEXT');
  addMissingColumn('athletes', 'gear_belt_competition', 'TEXT');
  addMissingColumn('athletes', 'gear_glasses_shooting', 'TEXT');
  addMissingColumn('athletes', 'gear_blinder', 'TEXT');
  addMissingColumn('athletes', 'gear_ear_protection', 'TEXT');
  addMissingColumn('team_score_columns', 'form_id', 'INTEGER REFERENCES score_forms(id) ON DELETE CASCADE');
  addMissingColumn('sessions', 'score_columns_json', 'TEXT');
  addMissingColumn('teams', 'season_goals', 'TEXT');
  addMissingColumn('teams', 'coach_notes', 'TEXT');
  addMissingColumn('sessions', 'inventory_finalized_at', 'TEXT');
  addMissingColumn('sessions', 'default_live_ammo_per_athlete', 'INTEGER DEFAULT 0');
  addMissingColumn('sessions', 'default_dry_fire_per_athlete', 'INTEGER DEFAULT 0');
  addMissingColumn('resources', 'compatible_ammo_ids', 'TEXT');
  addMissingColumn('resources', 'gun_kind', 'TEXT');
  addMissingColumn('resources', 'gun_serial', 'TEXT');
  addMissingColumn('resources', 'gun_caliber', 'TEXT');
  addMissingColumn('resources', 'gun_model', 'TEXT');
  addMissingColumn('resources', 'gun_manufacturer', 'TEXT');
  addMissingColumn('resources', 'gun_origin', 'TEXT');
  db.exec(`
    CREATE TABLE IF NOT EXISTS gun_field_suggestions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      field_key TEXT NOT NULL,
      value TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
      UNIQUE(field_key, value)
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
  `);
  addMissingColumn('plan_stages', 'start_date', 'TEXT');
  addMissingColumn('plan_stages', 'end_date', 'TEXT');
  addMissingColumn('plan_stage_athlete_plans', 'start_date', 'TEXT');
  addMissingColumn('plan_stage_athlete_plans', 'end_date', 'TEXT');
  addMissingColumn('plan_stage_athlete_plans', 'start_time', 'TEXT');
  addMissingColumn('plan_stage_athlete_plans', 'end_time', 'TEXT');
  addMissingColumn('plan_stage_athlete_plans', 'weekdays', 'TEXT');
  addMissingColumn('plan_stage_athlete_ammo_schedules', 'weekdays', 'TEXT');
  addMissingColumn('plan_stage_athlete_target_results', 'photo_path', 'TEXT');
  addMissingColumn('training_plans', 'tags', 'TEXT');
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

  // Backfills may touch legacy rows with broken FK refs — run with FK checks off.
  db.exec('PRAGMA foreign_keys = OFF;');
  try {
    backfillTrainingYears();
    migrateStageAthletePlans();
    backfillDisciplineTeams();
    backfillSessionScheduleEvents();
    backfillScoreForms();
    migrateSelectionExamsPhase2();
    migrateAmmoPlansToSchedules();
    const purged = purgeStaleAmmoSchedules(makeDbLike(db));
    if (purged > 0) schemaMigrationChanged = true;
  } catch (err) {
    console.warn('[browser-mock] backfill skipped/failed (non-fatal)', err);
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }

  const dbLike = makeDbLike(db);

  try { seedDefaultGunFieldSuggestions(dbLike); backfillGunFieldSuggestionsFromAthleteGuns(dbLike); } catch (err) {
    console.warn('[browser-mock] gun field suggestions seed skipped', err);
  }

  try {
    seedDefaultAmmoPlanTemplates(dbLike);
  } catch (err) {
    console.warn('[browser-mock] seedDefaultAmmoPlanTemplates skipped', err);
  }

  try {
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
    `);
    const legacy = db.exec(`SELECT target_id FROM selection_target_assignments WHERE template = 'SPP'`);
    const hasS1 = db.exec(`SELECT 1 FROM selection_target_assignments WHERE template = 'SPP_S1'`);
    if ((legacy[0]?.values?.length ?? 0) > 0 || !(hasS1[0]?.values?.length)) {
      const all = db.exec(`SELECT template, target_id, updated_at FROM selection_target_assignments`);
      const rows = (all[0]?.values ?? []) as Array<[string, string, string]>;
      const legacySpp = rows.find((r) => r[0] === 'SPP');
      db.exec(`
        CREATE TABLE selection_target_assignments_v2 (
          template TEXT PRIMARY KEY,
          target_id TEXT NOT NULL,
          updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
          CHECK (template IN ('APM','SPP_S1','SPP_S2','STP','RFP'))
        );
      `);
      for (const [template, targetId, updatedAt] of rows) {
        if (template === 'SPP') continue;
        if (['APM', 'SPP_S1', 'SPP_S2', 'STP', 'RFP'].includes(template)) {
          db.run(
            `INSERT OR IGNORE INTO selection_target_assignments_v2 (template, target_id, updated_at) VALUES (?, ?, ?)`,
            [template, targetId, updatedAt],
          );
        }
      }
      const sppTarget = legacySpp?.[1] ?? 'issf-pp25';
      const sppAt = legacySpp?.[2] ?? new Date().toISOString();
      db.run(`INSERT OR IGNORE INTO selection_target_assignments_v2 (template, target_id, updated_at) VALUES (?, ?, ?)`, ['SPP_S1', sppTarget, sppAt]);
      db.run(`INSERT OR IGNORE INTO selection_target_assignments_v2 (template, target_id, updated_at) VALUES (?, ?, ?)`, ['SPP_S2', sppTarget, sppAt]);
      db.exec(`DROP TABLE selection_target_assignments; ALTER TABLE selection_target_assignments_v2 RENAME TO selection_target_assignments;`);
    }
    db.run(`INSERT OR IGNORE INTO selection_target_assignments (template, target_id) VALUES (?, ?)`, ['APM', 'issf-ap10']);
    db.run(`INSERT OR IGNORE INTO selection_target_assignments (template, target_id) VALUES (?, ?)`, ['SPP_S1', 'issf-pp25']);
    db.run(`INSERT OR IGNORE INTO selection_target_assignments (template, target_id) VALUES (?, ?)`, ['SPP_S2', 'issf-pp25']);
    db.run(`INSERT OR IGNORE INTO selection_target_assignments (template, target_id) VALUES (?, ?)`, ['STP', 'issf-pp25']);
    db.run(`INSERT OR IGNORE INTO selection_target_assignments (template, target_id) VALUES (?, ?)`, ['RFP', 'issf-rfp25']);
    schemaMigrationChanged = true;
  } catch (err) {
    console.warn('[browser-mock] selection_target_assignments seed skipped', err);
  }

  function addMissingColumn(table: string, column: string, def: string) {
    const info = db.exec(`PRAGMA table_info(${table})`);
    if (!info.length) return;
    const cols = new Set(info[0].values.map((r: any) => r[1] as string));
    if (!cols.has(column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
      schemaMigrationChanged = true;
    }
  }

  function backfillTrainingYears() {
    db.exec(`INSERT OR IGNORE INTO training_years (year) VALUES (2026)`);
    const result = db.exec(`SELECT id FROM training_years WHERE year = 2026`);
    const yearId = Number(result[0]?.values[0]?.[0]);
    if (!Number.isFinite(yearId)) throw new Error('Không tạo được năm 2026');
    db.exec(`UPDATE training_plans SET year_id = ${yearId} WHERE year_id IS NULL OR NOT EXISTS (SELECT 1 FROM training_years ty WHERE ty.id = training_plans.year_id)`);
    db.exec(`UPDATE plans_period SET year_id = ${yearId} WHERE year_id IS NULL OR NOT EXISTS (SELECT 1 FROM training_years ty WHERE ty.id = plans_period.year_id)`);
    db.exec(`UPDATE plan_competitions SET year_id = ${yearId} WHERE year_id IS NULL OR NOT EXISTS (SELECT 1 FROM training_years ty WHERE ty.id = plan_competitions.year_id)`);
    schemaMigrationChanged = true;
  }

  function migrateStageAthletePlans() {
    const old = db.exec(`
      SELECT psp.id, psp.stage_id, psp.plan_id, psp.sort_order, pc.skill_group
      FROM plan_stage_plans psp
      JOIN plan_stages ps ON ps.id = psp.stage_id
      JOIN plan_competitions pc ON pc.id = ps.competition_id
      JOIN training_plans tp ON tp.id = psp.plan_id AND tp.year_id = pc.year_id
    `);
    if (!old.length || !old[0].values.length) return;
    db.exec('BEGIN TRANSACTION');
    try {
      for (const row of old[0].values) {
        const stageId = Number(row[1]);
        const planId = Number(row[2]);
        const sortOrder = Number(row[3]);
        const skillGroup = String(row[4]);
        const athletes = db.exec(`SELECT id FROM athletes WHERE status = 'active' AND skill_group = '${skillGroup.replaceAll("'", "''")}'`);
        for (const athlete of athletes[0]?.values ?? []) {
          db.run(`INSERT OR IGNORE INTO plan_stage_athlete_plans (stage_id, athlete_id, plan_id, sort_order) VALUES (?, ?, ?, ?)`, [stageId, athlete[0], planId, sortOrder]);
        }
      }
      db.exec(`
        DELETE FROM plan_stage_plans
        WHERE id IN (
          SELECT psp.id FROM plan_stage_plans psp
          JOIN plan_stages ps ON ps.id = psp.stage_id
          JOIN plan_competitions pc ON pc.id = ps.competition_id
          JOIN training_plans tp ON tp.id = psp.plan_id AND tp.year_id = pc.year_id
        )
      `);
      db.exec('COMMIT');
      schemaMigrationChanged = true;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function migrateAmmoPlansToSchedules() {
    const tables = db.exec(`SELECT name FROM sqlite_master WHERE type='table' AND name IN ('plan_stage_athlete_ammo_plans','plan_stage_athlete_ammo_schedules')`);
    const names = new Set((tables[0]?.values ?? []).map((r) => String(r[0])));
    if (!names.has('plan_stage_athlete_ammo_plans') || !names.has('plan_stage_athlete_ammo_schedules')) return;
    const existing = db.exec(`SELECT COUNT(*) FROM plan_stage_athlete_ammo_schedules`);
    if (Number(existing[0]?.values[0]?.[0]) > 0) return;
    const rows = db.exec(`
      SELECT psaap.stage_id, psaap.athlete_id, psaap.resource_id, psaap.quantity,
        psaap.start_date, psaap.end_date, psaap.note, r.name AS resource_name
      FROM plan_stage_athlete_ammo_plans psaap
      JOIN resources r ON r.id = psaap.resource_id
    `);
    if (!rows.length || !rows[0].values.length) return;
    db.exec('BEGIN TRANSACTION');
    try {
      for (const row of rows[0].values) {
        const [stageId, athleteId, resourceId, quantity, startDate, endDate, note, resourceName] = row;
        db.run(
          `INSERT INTO plan_stage_athlete_ammo_schedules (stage_id, athlete_id, template_id, name, start_date, end_date, start_time, end_time, note) VALUES (?, ?, NULL, ?, ?, ?, NULL, NULL, ?)`,
          [stageId, athleteId, resourceName, startDate, endDate, note],
        );
        const idRes = db.exec(`SELECT last_insert_rowid()`);
        const scheduleId = Number(idRes[0]?.values[0]?.[0]);
        db.run(
          `INSERT INTO plan_stage_athlete_ammo_schedule_lines (schedule_id, resource_id, quantity, sort_order) VALUES (?, ?, ?, 1)`,
          [scheduleId, resourceId, quantity],
        );
      }
      db.run(`DELETE FROM plan_stage_athlete_ammo_plans`);
      db.exec('COMMIT');
      schemaMigrationChanged = true;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function backfillDisciplineTeams() {
    const missing = db.exec(`SELECT id FROM disciplines WHERE team_id IS NULL LIMIT 1`);
    if (!missing.length || missing[0].values.length === 0) return;

    db.exec(`
      UPDATE disciplines SET team_id = (
        SELECT s.team_id FROM sessions s
        WHERE s.discipline_id = disciplines.id AND s.team_id IS NOT NULL
        GROUP BY s.team_id ORDER BY COUNT(*) DESC LIMIT 1
      ) WHERE team_id IS NULL;
    `);
    const firstTeam = db.exec(`SELECT id FROM teams ORDER BY id LIMIT 1`);
    const firstTeamId = firstTeam[0]?.values[0]?.[0];
    if (firstTeamId != null) {
      db.exec(`UPDATE disciplines SET team_id = ${Number(firstTeamId)} WHERE team_id IS NULL`);
    }
  }

  function backfillSessionScheduleEvents() {
    db.exec(`
      INSERT INTO schedule_events (team_id, event_type, title, start_datetime, end_datetime, location, plan_id, discipline_id, session_id, color, note)
      SELECT 
        s.team_id,
        CASE WHEN s.plan_id IS NOT NULL THEN 'plan_training' ELSE 'training' END,
        COALESCE(s.title, 'Buổi tập ngày ' || s.session_date),
        s.session_date || 'T08:00',
        s.session_date || 'T10:00',
        s.location,
        s.plan_id,
        s.discipline_id,
        s.id,
        CASE WHEN s.plan_id IS NOT NULL THEN '#8b5cf6' ELSE '#2563eb' END,
        s.note
      FROM sessions s
      LEFT JOIN schedule_events se ON se.session_id = s.id
      WHERE se.id IS NULL
        AND s.team_id IS NOT NULL
        AND EXISTS (SELECT 1 FROM teams t WHERE t.id = s.team_id)
    `);
  }

  function backfillScoreForms() {
    const orphanRes = db.exec(`SELECT tsc.id, tsc.team_id, tsc.name FROM team_score_columns tsc WHERE tsc.form_id IS NULL`);
    if (!orphanRes.length || !orphanRes[0].values.length) return;
    const orphans: { id: number; team_id: number }[] = orphanRes[0].values.map((r: any) => ({ id: Number(r[0]), team_id: Number(r[1]) }));
    const teamGroups: Record<number, number[]> = {};
    for (const o of orphans) {
      if (!teamGroups[o.team_id]) teamGroups[o.team_id] = [];
      teamGroups[o.team_id].push(o.id);
    }
    db.exec('BEGIN TRANSACTION');
    try {
      for (const [teamIdStr, colIds] of Object.entries(teamGroups)) {
        const teamId = Number(teamIdStr);
        const teamExists = db.exec(`SELECT 1 FROM teams WHERE id = ${teamId} LIMIT 1`);
        if (!teamExists.length || !teamExists[0].values.length) continue;
        db.exec(`INSERT INTO score_forms (team_id, title) VALUES (${teamId}, 'Form điểm')`);
        const formId = (db.exec(`SELECT last_insert_rowid()`)[0].values[0][0] as number);
        for (const colId of colIds) {
          db.exec(`UPDATE team_score_columns SET form_id = ${formId} WHERE id = ${colId}`);
        }
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      console.warn('[browser-mock] backfillScoreForms failed', e);
    }
  }

  function migrateSelectionExamsPhase2() {
    addMissingColumn('selection_exams', 'content_id', 'INTEGER REFERENCES selection_contents(id)');
    const info = db.exec(`PRAGMA table_info(selection_exams)`);
    if (!info.length) return;
    const cols = info[0].values.map((r: any) => ({ name: r[1] as string, notnull: r[3] as number }));
    const teamCol = cols.find((c) => c.name === 'team_id');
    const eventCol = cols.find((c) => c.name === 'competition_event_id');
    if (teamCol?.notnull !== 1 && eventCol?.notnull !== 1) return;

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

  const persist = async (): Promise<void> => {
    const bytes = db.export();
    const b64 = toBase64(bytes);
    try {
      localStorage.setItem(STORAGE_KEY, b64);
      return;
    } catch (err) {
      console.warn('[browser-mock] localStorage full, falling back to IndexedDB', err);
      localStorage.removeItem(STORAGE_KEY);
    }
    try {
      await idbSet(IDB_DB_KEY, bytes);
    } catch (err) {
      console.error('[browser-mock] persist failed', err);
      throw new Error(
        'Không lưu được dữ liệu (bộ nhớ trình duyệt đầy). Hãy dùng ít ảnh hơn hoặc chạy bản Electron.',
      );
    }
  };

  // Seed demo only on a truly fresh install — never after wiping user data.
  const wipeMarker = localStorage.getItem('gun_lms_wiped');
  const count = (dbLike.prepare('SELECT COUNT(*) AS n FROM teams').get() as { n: number }).n;
  if (count === 0 && savedSource === 'new' && !wasWiped && !wipeMarker) {
    seedDemo(dbLike);
    await persist();
  } else if (wasWiped || wipeMarker) {
    console.warn(
      '[browser-mock] Database was reset/cleared. ' +
      'Demo data was NOT auto-loaded. Check IndexedDB backup or use backup:export if available.',
    );
  }
  if (schemaMigrationChanged) await persist();

  const handlers = createHandlers(dbLike);

  // Browser stubs for Electron-only channels (no filesystem / dialogs).
  const stubs: Record<string, (...args: any[]) => any> = {
    'media:saveImage': (args: { fileName: string; dataBase64: string }) => ({
      // In browser mode keep the data URL in memory so <img> can render it.
      path: `data:image/jpeg;base64,${args.dataBase64}`,
    }),
    'backup:export': () => {
      const blob = new Blob([db.export() as unknown as BlobPart], {
        type: 'application/octet-stream',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gun_lms-backup-${new Date().toISOString().slice(0, 10)}.db`;
      a.click();
      URL.revokeObjectURL(url);
      return { canceled: false, path: a.download };
    },
    'backup:import': async () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.db';
      const file = await new Promise<File | null>((resolve) => {
        input.onchange = () => resolve(input.files?.[0] ?? null);
        input.click();
      });
      if (!file) return { canceled: true };
      const bytes = new Uint8Array(await file.arrayBuffer());
      // Sanity: must be a real SQLite file.
      const magic = String.fromCharCode(...bytes.slice(0, 16));
      if (bytes.length < 16 || magic !== 'SQLite format 3\0') {
        return { ok: false, error: 'File không phải là SQLite hợp lệ.' };
      }
      try {
        const imported = new SQL.Database(bytes);
        // Verify it can read the app schema before replacing live data.
        const tables = imported.exec(`SELECT name FROM sqlite_master WHERE type='table'`);
        const names = new Set((tables[0]?.values ?? []).map((r: any) => r[0] as string));
        if (!names.has('teams') || !names.has('sessions')) {
          imported.close();
          return { ok: false, error: 'File không phải dữ liệu sao lưu của Gun LMS.' };
        }
        imported.close();
      } catch (err) {
        return { ok: false, error: `File không đọc được: ${err instanceof Error ? err.message : String(err)}` };
      }
      db.close();
      db = new SQL.Database(bytes);
      db.exec('PRAGMA foreign_keys = ON;');
      await persist();
      location.reload();
      return { ok: true };
    },
    'dev:seed': async () => {
      if (localStorage.getItem('gun_lms_wiped')) return { seeded: false, reason: 'wiped' };
      const n = (dbLike.prepare('SELECT COUNT(*) AS n FROM teams').get() as { n: number }).n;
      if (n > 0) return { seeded: false, reason: 'already has data' };
      seedDemo(dbLike);
      await persist();
      return { seeded: true };
    },
    'dev:reset': async () => {
      localStorage.removeItem('gun_lms_wiped');
      localStorage.removeItem(STORAGE_KEY);
      await idbRemove(IDB_DB_KEY);
      location.reload();
    },
    'app:wipe': async () => {
      localStorage.setItem('gun_lms_wiped', '1');
      localStorage.removeItem(STORAGE_KEY);
      await idbRemove(IDB_DB_KEY);
      location.reload();
      return { ok: true, wiped: true };
    },
    'dev:restoreBackup': async () => {
      const backup = await idbGet(IDB_BACKUP_KEY);
      if (!backup) return { restored: false, reason: 'no_backup' };
      localStorage.removeItem(STORAGE_KEY);
      await idbRemove(IDB_DB_KEY);
      await idbSet(IDB_DB_KEY, backup);
      location.reload();
      return { restored: true };
    },
    'app:info': () => ({
      version: 'browser-dev',
      dbPath: `(browser:${savedSource})`,
      userData: '(browser)',
    }),
    'planPrint:printPdf': async (args: { dataBase64: string; fileName: string }) => {
      const bytes = Uint8Array.from(atob(args.dataBase64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const tab = window.open(url, '_blank', 'noopener,noreferrer');
      if (!tab) throw new Error('Trình duyệt chặn cửa sổ mới — hãy cho phép popup để in PDF');
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return { ok: true };
    },
    'planPrint:openAttachment': async (args: { dataBase64: string; fileName: string }) => {
      const bytes = Uint8Array.from(atob(args.dataBase64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = args.fileName;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      return { path: args.fileName };
    },
  };

  const allHandlers: Record<string, (...args: any[]) => any> = { ...handlers, ...stubs };

  window.api = {
    invoke: async (channel: string, ...args: unknown[]) => {
      const fn = allHandlers[channel];
      if (!fn) return { ok: false, error: `No mock handler for channel: ${channel}` };
      try {
        const data = await fn(...args);
        if (isPersistedMutation(channel)) await persist();
        return { ok: true, data };
      } catch (err: any) {
        console.error(`[browser-mock:${channel}]`, err);
        return { ok: false, error: err?.message ?? String(err) };
      }
    },
  };

  // Dev convenience: window.__resetDb() wipes the persisted DB and reloads.
  (window as any).__resetDb = async () => {
    localStorage.removeItem(STORAGE_KEY);
    await idbRemove(IDB_DB_KEY);
    location.reload();
  };

  console.info(`[browser-mock] sql.js harness ready (source: ${savedSource}) — window.__resetDb() to reset`);
}
