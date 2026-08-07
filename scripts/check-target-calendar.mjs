import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const dir = mkdtempSync(join(tmpdir(), 'gun-lms-tgt-'));
const esbuild = resolve('/home/hl0812/Documents/gun_lms/node_modules/.bin/esbuild');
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
  // Runtime-applied columns (see src/main/db/index.ts addMissingColumn).
  db.exec(`ALTER TABLE plan_stage_athlete_plans ADD COLUMN start_time TEXT`);
  db.exec(`ALTER TABLE plan_stage_athlete_plans ADD COLUMN end_time TEXT`);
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

  // Seed year + competition + stage + athlete.
  const yearId = db.prepare(`INSERT INTO training_years (year) VALUES (2026)`).run().lastInsertRowid;
  const compId = db.prepare(`INSERT INTO plan_competitions (year_id, skill_group, name, sort_order) VALUES (?, 'group_1', 'Giải test', 1)`).run(yearId).lastInsertRowid;
  const stageId = db.prepare(`INSERT INTO plan_stages (competition_id, name, start_date, end_date, sort_order) VALUES (?, 'GĐ 1', '2026-01-01', '2026-12-31', 1)`).run(compId).lastInsertRowid;
  const athleteId = db.prepare(`INSERT INTO athletes (full_name, status, skill_group) VALUES ('VĐV Test', 'active', 'group_1')`).run().lastInsertRowid;

  // 1. Create target result with shots at bullseye.
  const shots = [
    { id: 'a', nx: 0, ny: 0, score: 10, innerTen: true },
    { id: 'b', nx: 0.2, ny: 0.1, score: 9, innerTen: false },
  ];
  const created = handlers['planStageAthleteTargetResult:create'](stageId, athleteId, {
    target_date: '2026-05-10',
    target_id: 'issf-ap10',
    shots,
    notes: 'Buổi tập sáng',
  });
  assert.ok(created.id > 0, 'created id');
  assert.equal(created.target_date, '2026-05-10');
  assert.equal(created.shots.length, 2);
  assert.equal(created.total_score, 18, `total score computed from ISSF rings`);
  assert.equal(created.inner_tens, 1, '1 inner ten for bullseye shot');

  // 2. Calendar get returns targetResults.
  const cal = handlers['planStageAthleteCalendar:get'](stageId, athleteId);
  assert.equal(cal.targetResults.length, 1, 'calendar has 1 target result');
  assert.equal(cal.targetResults[0].total_score, created.total_score);
  assert.equal(cal.targetResults[0].shots.length, 2, 'shots parsed from JSON');

  // 2b. Multiple targets on the SAME date — aggregate layout relies on both rows surviving.
  const second = handlers['planStageAthleteTargetResult:create'](stageId, athleteId, {
    target_date: '2026-05-10',
    target_id: 'issf-pp25',
    shots: [{ id: 'c', nx: 0, ny: 0, score: 10, innerTen: true }],
    notes: 'Buổi chiều',
  });
  assert.ok(second.id > 0, 'second target created');
  assert.notEqual(second.id, created.id, 'distinct row id');
  const cal2 = handlers['planStageAthleteCalendar:get'](stageId, athleteId);
  assert.equal(cal2.targetResults.length, 2, 'both targets on same date returned');
  assert.equal(cal2.targetResults.filter((r) => r.target_date === '2026-05-10').length, 2, '2 rows for 2026-05-10');

  // 3. Update shots.
  const updated = handlers['planStageAthleteTargetResult:update'](created.id, {
    shots: [{ id: 'a', nx: 0, ny: 0, score: 10, innerTen: true }],
    notes: 'Sáng — cập nhật',
  });
  assert.equal(updated.shots.length, 1);
  assert.equal(updated.notes, 'Sáng — cập nhật');

  // 4. Delete — the second same-date row must remain untouched.
  handlers['planStageAthleteTargetResult:delete'](created.id);
  const after = handlers['planStageAthleteCalendar:get'](stageId, athleteId);
  assert.equal(after.targetResults.length, 1, 'deleting one row leaves the other');
  assert.equal(after.targetResults[0].id, second.id, 'same-date sibling survives');

  // 5. Validation: bad date outside stage.
  assert.throws(
    () => handlers['planStageAthleteTargetResult:create'](stageId, athleteId, { target_date: '2025-12-31', target_id: 'issf-ap10', shots: [] }),
    /ngoài giai đoạn/,
  );
  // Validation: bad target id.
  assert.throws(
    () => handlers['planStageAthleteTargetResult:create'](stageId, athleteId, { target_date: '2026-05-10', target_id: 'bogus', shots: [] }),
    /Loại bia không hợp lệ/,
  );

  db.close();
  console.log('target calendar check: PASS');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
