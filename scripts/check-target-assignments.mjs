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

  // 1. Seeded defaults (SPP split by stage).
  const seeded = handlers['selectionTargets:get']().assignments;
  assert.deepEqual(seeded, {
    APM: 'issf-ap10',
    SPP_S1: 'issf-pp25',
    SPP_S2: 'issf-pp25',
    STP: 'issf-pp25',
    RFP: 'issf-rfp25',
    PAIR: 'issf-rfp25',
  });

  // 2. Assign APM -> RIF50 persists + reads back.
  handlers['selectionTargets:set']('APM', 'issf-rifle50');
  assert.equal(handlers['selectionTargets:get']().assignments.APM, 'issf-rifle50');
  assert.equal(db.prepare(`SELECT target_id FROM selection_target_assignments WHERE template = 'APM'`).get().target_id, 'issf-rifle50');
  // Others untouched.
  assert.equal(handlers['selectionTargets:get']().assignments.SPP_S1, 'issf-pp25');

  // 2b. SPP stages can differ; AR10 assignable.
  handlers['selectionTargets:set']('SPP_S2', 'issf-ar10');
  assert.equal(handlers['selectionTargets:get']().assignments.SPP_S2, 'issf-ar10');
  assert.equal(handlers['selectionTargets:get']().assignments.SPP_S1, 'issf-pp25');

  // 2c. Display name override.
  handlers['selectionTargets:setDisplayName']('issf-ar10', 'Bia AR 10m (đổi tên)');
  assert.equal(handlers['selectionTargets:get']().displayNames['issf-ar10'], 'Bia AR 10m (đổi tên)');
  handlers['selectionTargets:clearDisplayName']('issf-ar10');
  assert.equal(handlers['selectionTargets:get']().displayNames['issf-ar10'], undefined);

  // 3. Validation.
  assert.throws(() => handlers['selectionTargets:set']('NOPE', 'issf-ap10'), /Template không hợp lệ/);
  assert.throws(() => handlers['selectionTargets:set']('APM', 'issf-bogus'), /Bia không tồn tại/);
  assert.throws(() => handlers['selectionTargets:set']('SPP', 'issf-pp25'), /Template không hợp lệ/);

  // 4. Decimal scoring: APM normalized with RIF50/AR10 yields decimal shot scores; AP10 stays integer.
  const rawShot = { nx: 0.55, ny: 0.55, score: 10 };
  const payload = { trial: { sim_shots: [rawShot] }, series: [{ sim_shots: [rawShot] }] };
  const apm = getTemplate('APM');
  const rifle50 = getSimulatedTarget('issf-rifle50');
  const ar10 = getSimulatedTarget('issf-ar10');
  const ap10 = getSimulatedTarget('issf-ap10');
  assert.ok(apm && rifle50 && ar10 && ap10, 'deps resolve');
  const normRifle = apm.normalizePayload(payload, null, rifle50);
  const shotRifle = normRifle.series[0].sim_shots[0];
  assert.notEqual(Math.floor(Number(shotRifle.score)), Number(shotRifle.score), 'RIF50 score must be decimal');
  const normAr = apm.normalizePayload(payload, null, ar10);
  assert.notEqual(Math.floor(Number(normAr.series[0].sim_shots[0].score)), Number(normAr.series[0].sim_shots[0].score), 'AR10 score must be decimal');
  const normAp10 = apm.normalizePayload(payload, null, ap10);
  assert.ok(Number.isInteger(Number(normAp10.series[0].sim_shots[0].score)), 'AP10 score must be integer');

  // 5. Per-content target override: gán bia riêng cho 1 content không ảnh hưởng content khác.
  const season = handlers['selectionSeasons:create']({ gender: 'M', year: 2026, note: null });
  const comp = handlers['selectionCompetitions:create']({ season_id: season.id, name: 'Giải test', sort_order: 0, is_active: 1 });
  const contentA = handlers['selectionContents:create']({ competition_id: comp.id, name: 'Content A', scoring_template: 'APM', config_json: '{}', is_active: 1 });
  const contentB = handlers['selectionContents:create']({ competition_id: comp.id, name: 'Content B', scoring_template: 'APM', config_json: '{}', is_active: 1 });
  assert.ok(contentA.id && contentB.id, 'contents created');

  // 5a. Default: config_json chưa có sim_targets → resolved theo global (đang RIF50 do set ở bước 2).
  let a = handlers['selectionContents:getWithContext'](contentA.id);
  assert.equal(a.config_json, '{}', 'no sim_targets before set');

  // 5b. Set target chỉ cho content A.
  handlers['selectionContents:setTarget'](contentA.id, 'APM', 'issf-ap10');
  a = handlers['selectionContents:getWithContext'](contentA.id);
  assert.ok(a.config_json.includes('"sim_targets"'), 'config_json carries sim_targets');
  const parsedA = JSON.parse(a.config_json);
  assert.equal(parsedA.sim_targets.APM, 'issf-ap10');

  // 5c. Content B không bị ảnh hưởng — config vẫn trống, global không đổi.
  const b = handlers['selectionContents:getWithContext'](contentB.id);
  assert.equal(b.config_json, '{}', 'content B untouched');
  assert.equal(handlers['selectionTargets:get']().assignments.APM, 'issf-rifle50', 'global untouched');

  // 5d. SPP per-stage override riêng content.
  handlers['selectionContents:setTarget'](contentA.id, 'SPP_S2', 'issf-ar10');
  a = handlers['selectionContents:getWithContext'](contentA.id);
  assert.equal(JSON.parse(a.config_json).sim_targets.SPP_S2, 'issf-ar10');

  // 5e. Validation.
  assert.throws(() => handlers['selectionContents:setTarget'](contentA.id, 'NOPE', 'issf-ap10'), /Template không hợp lệ/);
  assert.throws(() => handlers['selectionContents:setTarget'](contentA.id, 'APM', 'issf-bogus'), /Bia không tồn tại/);
  assert.throws(() => handlers['selectionContents:setTarget'](99999, 'APM', 'issf-ap10'), /Không tìm thấy nội dung/);

  // 6. Form display names (tab Form điểm).
  handlers['selectionForms:setDisplayName']('APM', 'Súng ngắn 10m (đổi tên)');
  assert.equal(handlers['selectionForms:get']().displayNames.APM, 'Súng ngắn 10m (đổi tên)');
  handlers['selectionForms:clearDisplayName']('APM');
  assert.equal(handlers['selectionForms:get']().displayNames.APM, undefined);
  assert.throws(() => handlers['selectionForms:setDisplayName']('NOPE', 'x'), /Template không hợp lệ/);

  // 7. PAIR — form cặp: default bia rfp25, per-content override, compute member_total.
  const pairTpl = getTemplate('PAIR');
  assert.ok(pairTpl?.implemented, 'PAIR template implemented');

  // 7a. Per-content target override cho PAIR.
  handlers['selectionContents:setTarget'](contentA.id, 'PAIR', 'issf-rfp25');
  const pairContent = handlers['selectionContents:getWithContext'](contentA.id);
  assert.equal(JSON.parse(pairContent.config_json).sim_targets.PAIR, 'issf-rfp25');
  assert.throws(() => handlers['selectionContents:setTarget'](contentA.id, 'PAIR', 'issf-bogus'), /Bia không tồn tại/);

  // 7b. Compute: 1 người = 6 strings × 50 = 300.
  const member = pairTpl.emptyPayload('{}');
  for (const phase of ['s8', 's6', 's4']) {
    member[phase].l1.score = 50;
    member[phase].l2.score = 50;
  }
  const pairComp = pairTpl.compute(member, '{}');
  assert.equal(pairComp.member_total, 300, 'PAIR member_total = 6 strings × 50');
  assert.equal(pairTpl.rankValue(pairComp), 300);
  assert.equal(pairComp.passed, true, '300 >= default pass_threshold 250');

  const lowMember = pairTpl.emptyPayload('{}');
  for (const phase of ['s8', 's6', 's4']) {
    lowMember[phase].l1.score = 40;
    lowMember[phase].l2.score = 40;
  }
  const pairCompLow = pairTpl.compute(lowMember, '{}');
  assert.equal(pairCompLow.member_total, 240);
  assert.equal(pairCompLow.passed, false, '240 < 250');

  db.close();
  console.log('target assignments check: PASS');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
