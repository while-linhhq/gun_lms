import { ipcMain, app, dialog } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { rawDb, getMediaDir, getDbPath } from './db';
import { createHandlers, type DbLike } from '../shared/handlers';
import { seedDemo as sharedSeedDemo } from '../shared/seed';
import { SCHEMA_DDL } from '../shared/ddl';
import { registerPlanPrintHandlers } from './plan-print-handlers';

// ------------------------------------------------------------------
// Register all data-layer handlers (shared with the browser harness)
// plus Electron-only handlers (filesystem, dialogs, app metadata).
// ------------------------------------------------------------------
export function registerIpc() {
  // better-sqlite3's Database satisfies the DbLike contract used by the
  // shared handler map, so the exact same SQL logic runs here and in the
  // browser test harness.
  const handlers = createHandlers(rawDb() as unknown as DbLike);
  for (const [channel, fn] of Object.entries(handlers)) {
    ipcMain.handle(channel, async (_evt, ...args) => {
      try {
        return { ok: true, data: await fn(...args) };
      } catch (err: any) {
        console.error(`[ipc:${channel}]`, err);
        return { ok: false, error: err?.message ?? String(err) };
      }
    });
  }

  // ---- Electron-only handlers (no browser equivalent) ----
  const handle = (channel: string, fn: (...args: any[]) => any) => {
    ipcMain.handle(channel, async (_evt, ...args) => {
      try {
        return { ok: true, data: await fn(...args) };
      } catch (err: any) {
        console.error(`[ipc:${channel}]`, err);
        return { ok: false, error: err?.message ?? String(err) };
      }
    });
  };

  // ---- Media: save an image file into userData/media ----
  handle('media:saveImage', (args: { sub: string; fileName: string; dataBase64: string }) => {
    const dir = getMediaDir(args.sub);
    const safeName = `${Date.now()}-${args.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const dest = path.join(dir, safeName);
    fs.writeFileSync(dest, Buffer.from(args.dataBase64, 'base64'));
    return { path: dest };
  });

  // ---- Backup: copy the DB file to a user-chosen location ----
  handle('backup:export', async () => {
    const res = await dialog.showSaveDialog({
      title: 'Export backup',
      defaultPath: `gun_lms-backup-${new Date().toISOString().slice(0, 10)}.db`,
      filters: [{ name: 'SQLite DB', extensions: ['db'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    fs.copyFileSync(getDbPath(), res.filePath);
    return { canceled: false, path: res.filePath };
  });

  // ---- Seed demo data (idempotent-ish; only if empty) ----
  handle('dev:seed', () => {
    const count = (rawDb().prepare(`SELECT COUNT(*) AS n FROM teams`).get() as { n: number }).n;
    if (count > 0) return { seeded: false, reason: 'already has data' };
    seedDemo();
    return { seeded: true };
  });

  handle('dev:reset', () => {
    // Drop all tables
    const tables = rawDb().prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`).all() as { name: string }[];
    rawDb().exec('PRAGMA foreign_keys = OFF;');
    for (const t of tables) {
      rawDb().exec(`DROP TABLE IF EXISTS ${t.name}`);
    }
    rawDb().exec('PRAGMA foreign_keys = ON;');
    
    // Recreate schema and seed
    rawDb().exec(SCHEMA_DDL);
    seedDemo();
    return { ok: true, reset: true };
  });

  handle('app:info', () => ({
    version: app.getVersion(),
    dbPath: getDbPath(),
    userData: app.getPath('userData'),
  }));

  registerPlanPrintHandlers(handle);
}

// ------------------------------------------------------------------
// Demo seed — delegates to the shared seed logic against the main DB.
// ------------------------------------------------------------------
export function seedDemo() {
  sharedSeedDemo(rawDb() as unknown as DbLike);
}
