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
import { seedDemo } from '@shared/seed';

const STORAGE_KEY = 'gun_lms_db_v1';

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

  const saved = localStorage.getItem(STORAGE_KEY);
  const db: Database = saved ? new SQL.Database(fromBase64(saved)) : new SQL.Database();

  db.exec('PRAGMA foreign_keys = ON;');
  
  // ---- Schema Check & Auto-Wipe for Stale Data ----
  // If local storage has the old schema (e.g. sessions has class_id but not team_id),
  // we must wipe it entirely because CREATE TABLE IF NOT EXISTS cannot alter it.
  const isCompatibleSchema = () => {
    const tables = db.exec(`SELECT name FROM sqlite_master WHERE type = 'table'`);
    if (!tables.length) return false;
    const tableNames = new Set(tables[0].values.map((r: any) => r[0] as string));
    if (!tableNames.has('teams') || !tableNames.has('team_members') || !tableNames.has('sessions')) return false;

    const sessionCols = db.exec(`PRAGMA table_info(sessions)`);
    if (!sessionCols.length) return false;
    // PRAGMA table_info returns [cid, name, type, notnull, dflt_value, pk]
    const cols = new Set(sessionCols[0].values.map((r: any) => r[1] as string));
    return cols.has('team_id') && cols.has('plan_id') && !cols.has('class_id');
  };

  if (saved && !isCompatibleSchema()) {
    console.warn('[browser-mock] Incompatible schema detected. Wiping local database.');
    const tables = db.exec(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`);
    db.exec('PRAGMA foreign_keys = OFF;');
    if (tables.length) {
      for (const t of tables[0].values) {
        db.exec(`DROP TABLE IF EXISTS "${t[0]}"`);
      }
    }
    db.exec('PRAGMA foreign_keys = ON;');
    localStorage.removeItem(STORAGE_KEY);
  }

  // Create tables using current schema
  db.exec(SCHEMA_DDL);
  addMissingColumn('disciplines', 'team_id', 'INTEGER REFERENCES teams(id) ON DELETE CASCADE');
  addMissingColumn('athletes', 'athlete_code', 'TEXT');
  addMissingColumn('athletes', 'ethnic_group', 'TEXT');
  addMissingColumn('athletes', 'id_card', 'TEXT');
  addMissingColumn('athletes', 'email', 'TEXT');
  addMissingColumn('athletes', 'address', 'TEXT');
  addMissingColumn('athletes', 'dormitory', 'TEXT');
  addMissingColumn('athletes', 'height_cm', 'REAL');
  addMissingColumn('athletes', 'weight_kg', 'REAL');
  addMissingColumn('team_score_columns', 'form_id', 'INTEGER REFERENCES score_forms(id) ON DELETE CASCADE');
  backfillDisciplineTeams();
  backfillSessionScheduleEvents();
  backfillScoreForms();

  const dbLike = makeDbLike(db);

  function addMissingColumn(table: string, column: string, def: string) {
    const info = db.exec(`PRAGMA table_info(${table})`);
    if (!info.length) return;
    const cols = new Set(info[0].values.map((r: any) => r[1] as string));
    if (!cols.has(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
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
    const res = db.exec(`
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
        const insRes = db.exec(`INSERT INTO score_forms (team_id, title) VALUES (${teamId}, 'Form điểm')`);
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

  const persist = () => {
    try {
      localStorage.setItem(STORAGE_KEY, toBase64(db.export()));
    } catch (err) {
      console.warn('[browser-mock] persist failed', err);
    }
  };

  // Seed once on a fresh DB.
  const count = (dbLike.prepare('SELECT COUNT(*) AS n FROM teams').get() as { n: number }).n;
  if (count === 0) {
    seedDemo(dbLike);
    persist();
  }

  const handlers = createHandlers(dbLike);

  // Browser stubs for Electron-only channels (no filesystem / dialogs).
  const stubs: Record<string, (...args: any[]) => any> = {
    'media:saveImage': (args: { fileName: string; dataBase64: string }) => ({
      // In browser mode keep the data URL in memory so <img> can render it.
      path: `data:image/*;base64,${args.dataBase64}`,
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
    'dev:seed': () => {
      const n = (dbLike.prepare('SELECT COUNT(*) AS n FROM teams').get() as { n: number }).n;
      if (n > 0) return { seeded: false, reason: 'already has data' };
      seedDemo(dbLike);
      persist();
      return { seeded: true };
    },
    'dev:reset': () => {
      localStorage.removeItem(STORAGE_KEY);
      location.reload();
    },
    'app:info': () => ({ version: 'browser-dev', dbPath: '(in-memory)', userData: '(browser)' }),
  };

  const allHandlers: Record<string, (...args: any[]) => any> = { ...handlers, ...stubs };

  // Channels that mutate state → persist after running.
  const isMutating = (channel: string) =>
    /:(create|update|delete|save|link|unlink)$/.test(channel) ||
    channel === 'resourceTxn:create';

  window.api = {
    invoke: async (channel: string, ...args: unknown[]) => {
      const fn = allHandlers[channel];
      if (!fn) return { ok: false, error: `No mock handler for channel: ${channel}` };
      try {
        const data = await fn(...args);
        if (isMutating(channel)) persist();
        return { ok: true, data };
      } catch (err: any) {
        console.error(`[browser-mock:${channel}]`, err);
        return { ok: false, error: err?.message ?? String(err) };
      }
    },
  };

  // Dev convenience: window.__resetDb() wipes the persisted DB and reloads.
  (window as any).__resetDb = () => {
    localStorage.removeItem(STORAGE_KEY);
    location.reload();
  };

  console.info('[browser-mock] sql.js harness ready — window.__resetDb() to reset');
}
