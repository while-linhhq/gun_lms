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
  db.exec(SCHEMA_DDL);

  const dbLike = makeDbLike(db);

  const persist = () => {
    try {
      localStorage.setItem(STORAGE_KEY, toBase64(db.export()));
    } catch (err) {
      console.warn('[browser-mock] persist failed', err);
    }
  };

  // Seed once on a fresh DB.
  const count = (dbLike.prepare('SELECT COUNT(*) AS n FROM classes').get() as { n: number }).n;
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
      const n = (dbLike.prepare('SELECT COUNT(*) AS n FROM classes').get() as { n: number }).n;
      if (n > 0) return { seeded: false, reason: 'already has data' };
      seedDemo(dbLike);
      persist();
      return { seeded: true };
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
