import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const dir = mkdtempSync(join(tmpdir(), 'gun-lms-tgt-'));
const esbuild = resolve('node_modules/.bin/esbuild');
try {
  execFileSync(esbuild, ['src/shared/handlers.ts', '--bundle', '--platform=node', '--format=esm', `--outfile=${join(dir, 'handlers.mjs')}`], { stdio: 'ignore' });
  execFileSync(esbuild, ['src/shared/ddl.ts', '--bundle', '--platform=node', '--format=esm', `--outfile=${join(dir, 'ddl.mjs')}`], { stdio: 'ignore' });
  execFileSync(esbuild, ['src/shared/selection-scoring/registry.ts', '--bundle', '--platform=node', '--format=esm', `--outfile=${join(dir, 'registry.mjs')}`], { stdio: 'ignore' });
  execFileSync(esbuild, ['src/shared/selection-scoring/simulated-targets.ts', '--bundle', '--platform=node', '--format=esm', `--outfile=${join(dir, 'sim.mjs')}`], { stdio: 'ignore' });
  const [{ createHandlers }, { SCHEMA_DDL }, { getTemplate }, { getSimulatedTarget }] = await Promise.all([
    import(pathToFileURL(join(dir, 'handlers.mjs')).href),
    import(pathToFileURL(join(dir, 'ddl.mjs')).href),
    import(pathToFileURL(join(dir, 'registry.mjs')).href),
    import(pathToFileURL(join(dir, 'sim.mjs')).href),
  ]);

  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(SCHEMA_DDL);
  const handlers = createHandlers({
    prepare: (sql) => db.prepare(sql),
    exec: (sql) => db.exec(sql),
    transaction: (fn) => (...args) => {
      db.exec('BEGIN');
      try {
        const value = fn(...args);
        db.exec('COMMIT');
        return value;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  });

  // 1. Seeded defaults for all 4 templates.
  const seeded = handlers['selectionTargets:get']().assignments;
  assert.deepEqual(seeded, {
    APM: 'issf-ap10',
    SPP: 'issf-pp25',
    STP: 'issf-pp25',
    RFP: 'issf-rfp25',
  });

  // 2. Assign APM -> RIF50 persists + reads back.
  handlers['selectionTargets:set']('APM', 'issf-rifle50');
  assert.equal(handlers['selectionTargets:get']().assignments.APM, 'issf-rifle50');
  assert.equal(db.prepare(`SELECT target_id FROM selection_target_assignments WHERE template = 'APM'`).get().target_id, 'issf-rifle50');
  // Others untouched.
  assert.equal(handlers['selectionTargets:get']().assignments.SPP, 'issf-pp25');

  // 3. Validation.
  assert.throws(() => handlers['selectionTargets:set']('NOPE', 'issf-ap10'), /Template không hợp lệ/);
  assert.throws(() => handlers['selectionTargets:set']('APM', 'issf-bogus'), /Bia không tồn tại/);

  // 4. Decimal scoring: APM normalized with RIF50 yields decimal shot scores; AP10 stays integer.
  const rawShot = { nx: 0.55, ny: 0.55, score: 10 };
  const payload = { trial: { sim_shots: [rawShot] }, series: [{ sim_shots: [rawShot] }] };
  const apm = getTemplate('APM');
  const rifle50 = getSimulatedTarget('issf-rifle50');
  const ap10 = getSimulatedTarget('issf-ap10');
  assert.ok(apm && rifle50 && ap10, 'deps resolve');
  const normRifle = apm.normalizePayload(payload, null, rifle50);
  const shotRifle = normRifle.series[0].sim_shots[0];
  assert.notEqual(Math.floor(Number(shotRifle.score)), Number(shotRifle.score), 'RIF50 score must be decimal');
  const normAp10 = apm.normalizePayload(payload, null, ap10);
  assert.ok(Number.isInteger(Number(normAp10.series[0].sim_shots[0].score)), 'AP10 score must be integer');

  db.close();
  console.log('target assignments check: PASS');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
