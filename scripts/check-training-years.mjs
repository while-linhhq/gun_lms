import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const dir = mkdtempSync(join(tmpdir(), 'gun-lms-years-'));
const esbuild = resolve('node_modules/.bin/esbuild');
try {
  execFileSync(esbuild, ['src/shared/handlers.ts', '--bundle', '--platform=node', '--format=esm', `--outfile=${join(dir, 'handlers.mjs')}`], { stdio: 'ignore' });
  execFileSync(esbuild, ['src/shared/ddl.ts', '--bundle', '--platform=node', '--format=esm', `--outfile=${join(dir, 'ddl.mjs')}`], { stdio: 'ignore' });
  const [{ createHandlers }, { SCHEMA_DDL }] = await Promise.all([
    import(pathToFileURL(join(dir, 'handlers.mjs')).href),
    import(pathToFileURL(join(dir, 'ddl.mjs')).href),
  ]);

  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(SCHEMA_DDL);
  db.prepare('INSERT INTO training_years (year) VALUES (?)').run(2026);
  const year2026 = db.prepare('SELECT id FROM training_years WHERE year = 2026').get();
  db.prepare('INSERT INTO training_years (year) VALUES (?)').run(2027);
  const year2027 = db.prepare('SELECT id FROM training_years WHERE year = 2027').get();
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

  const source = handlers['trainingPlans:create']({ year_id: year2026.id, title: 'Giáo án nguồn' });
  const second = handlers['trainingPlans:create']({ year_id: year2026.id, title: 'Giáo án bổ sung' });
  handlers['planFiles:add']({ planId: source.id, fileName: 'test.pdf', mime: 'application/pdf', dataBase64: 'cGRm' });
  const activeA = db.prepare(`INSERT INTO athletes (full_name, gender, status, skill_group) VALUES (?, ?, ?, ?)`).run('VĐV A', 'male', 'active', 'group_1').lastInsertRowid;
  const activeB = db.prepare(`INSERT INTO athletes (full_name, gender, status, skill_group) VALUES (?, ?, ?, ?)`).run('VĐV B', 'female', 'active', 'group_1').lastInsertRowid;
  const otherGroup = db.prepare(`INSERT INTO athletes (full_name, gender, status, skill_group) VALUES (?, ?, ?, ?)`).run('VĐV khác nhóm', 'male', 'active', 'group_2').lastInsertRowid;
  const inactive = db.prepare(`INSERT INTO athletes (full_name, gender, status, skill_group) VALUES (?, ?, ?, ?)`).run('VĐV nghỉ', 'female', 'inactive', 'group_1').lastInsertRowid;
  const comp = handlers['planCompetitions:create']({ year_id: year2026.id, skill_group: 'group_1', name: 'Giải 2026' });
  const stage = handlers['planStages:create']({ competition_id: comp.id, name: 'Chuẩn bị', start_date: '2026-01-01', end_date: '2026-01-08' });
  const oneDayStage = handlers['planStages:create']({ competition_id: comp.id, name: 'Một ngày', start_date: '2026-01-10', end_date: '2026-01-10' });
  const sevenDayStage = handlers['planStages:create']({ competition_id: comp.id, name: 'Bảy ngày', start_date: '2026-01-11', end_date: '2026-01-17' });
  assert.throws(() => handlers['planStages:create']({ competition_id: comp.id, name: 'Trùng', start_date: '2026-01-08', end_date: '2026-01-09' }), /trùng ngày/);
  assert.throws(() => handlers['planStages:create']({ competition_id: comp.id, name: 'Ngoài năm', start_date: '2026-12-30', end_date: '2027-01-02' }), /năm đã chọn/);
  handlers['planStageAthletes:setPlans'](stage.id, activeA, [source.id, second.id, source.id]);
  handlers['planStageAthletes:setPlans'](stage.id, activeB, [source.id]);
  handlers['planStages:update'](stage.id, { start_date: '2026-01-01', end_date: '2026-01-08' });
  const legacyRange = db.prepare('SELECT DISTINCT start_date, end_date FROM plan_stage_athlete_plans WHERE stage_id = ?').get(stage.id);
  assert.equal(legacyRange.start_date, '2026-01-01');
  assert.equal(legacyRange.end_date, '2026-01-08');
  const copied = handlers['trainingPlans:copyToYear'](source.id, year2027.id);

  assert.equal(copied.year_id, year2027.id);
  assert.equal(handlers['trainingPlans:list']({ year_id: year2026.id }).length, 2);
  assert.equal(handlers['trainingPlans:list']({ year_id: year2027.id }).length, 1);
  assert.equal(handlers['planFiles:list'](copied.id).length, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM plan_stage_athlete_plans WHERE plan_id = ?').get(copied.id).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM plan_stage_athlete_plans WHERE stage_id = ? AND athlete_id = ?').get(stage.id, activeA).n, 2);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM plan_stage_athlete_plans WHERE stage_id = ? AND plan_id = ?').get(stage.id, source.id).n, 2);
  const tree = handlers['planBoard:tree'](year2026.id);
  const compStages = tree.find((column) => column.skill_group === 'group_1').competitions[0].stages;
  assert.equal(compStages.find((row) => row.id === stage.id).week_count, 2);
  assert.equal(compStages.find((row) => row.id === oneDayStage.id).week_count, 1);
  assert.equal(compStages.find((row) => row.id === sevenDayStage.id).week_count, 1);
  const athletes = compStages.find((row) => row.id === stage.id).athletes;
  assert.deepEqual(athletes.map((athlete) => athlete.id), [activeA, activeB]);
  assert.throws(() => handlers['planStageAthletes:setPlans'](stage.id, otherGroup, [source.id]), /không thuộc nhóm/);
  assert.throws(() => handlers['planStageAthletes:setPlans'](stage.id, inactive, [source.id]), /không còn hoạt động/);
  assert.throws(() => handlers['planStageAthletes:setPlans'](stage.id, activeA, [copied.id]), /cùng năm/);
  assert.throws(() => handlers['planStageAthletes:setPlans'](stage.id, activeA, [-1]), /Không tìm thấy giáo án/);
  assert.throws(() => handlers['planStageAthletes:setPlans'](stage.id, activeA, ['bad-id']), /Không tìm thấy giáo án/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM plan_stage_athlete_plans WHERE stage_id = ? AND athlete_id = ?').get(stage.id, activeA).n, 2);
  db.prepare(`UPDATE athletes SET skill_group = 'group_2' WHERE id = ?`).run(activeA);
  assert.equal(handlers['planBoard:tree'](year2026.id).find((column) => column.skill_group === 'group_1').competitions[0].stages.find((row) => row.id === stage.id).athletes.some((athlete) => athlete.id === activeA), false);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM plan_stage_athlete_plans WHERE athlete_id = ?').get(activeA).n, 2);
  db.prepare(`UPDATE athletes SET skill_group = 'group_1' WHERE id = ?`).run(activeA);

  const lessonSchedule = handlers['planStageAthleteCalendar:get'](stage.id, activeA).plans[0];
  handlers['planStageAthletePlans:updateRange'](lessonSchedule.id, '2026-01-02', '2026-01-04');
  const updatedExisting = handlers['planStageAthletePlans:create'](stage.id, activeA, lessonSchedule.plan_id, '2026-01-05', '2026-01-06');
  assert.equal(updatedExisting.start_date, '2026-01-05');
  assert.equal(updatedExisting.end_date, '2026-01-06');
  assert.throws(() => handlers['planStages:update'](stage.id, { start_date: '2026-01-01', end_date: '2026-01-03' }), /vượt giai đoạn/);
  assert.equal(db.prepare('SELECT end_date FROM plan_stages WHERE id = ?').get(stage.id).end_date, '2026-01-08');

  const ammo = db.prepare(`INSERT INTO resources (name, resource_type, unit, current_qty) VALUES (?, 'ammo', 'viên', 100)`).run('Đạn 5.6mm').lastInsertRowid;
  const gun = db.prepare(`INSERT INTO resources (name, resource_type, unit, current_qty) VALUES (?, 'gun', 'khẩu', 2)`).run('Súng mẫu').lastInsertRowid;
  const ammoPlanA = handlers['planStageAthleteAmmoSchedules:create'](stage.id, activeA, { name: 'Kế hoạch đạn A', lines: [{ resource_id: ammo, quantity: 30 }], start_date: '2026-01-01', end_date: '2026-01-05' });
  const ammoPlanB = handlers['planStageAthleteAmmoSchedules:create'](stage.id, activeA, { name: 'Kế hoạch đạn B', lines: [{ resource_id: ammo, quantity: 20 }], start_date: '2026-01-06', end_date: '2026-01-08' });
  assert.equal(ammoPlanA.lines[0].quantity, 30);
  assert.equal(handlers['planStageAthleteCalendar:get'](stage.id, activeA).ammoSchedules.length, 2);
  const updatedAmmo = handlers['planStageAthleteAmmoSchedules:update'](ammoPlanB.id, { name: 'Kế hoạch đạn B sửa', lines: [{ resource_id: ammo, quantity: 25 }], start_date: '2026-01-05', end_date: '2026-01-07' });
  assert.equal(updatedAmmo.lines[0].quantity, 25);
  assert.throws(() => handlers['planStageAthleteAmmoSchedules:create'](stage.id, activeA, { name: 'Súng', lines: [{ resource_id: gun, quantity: 10 }], start_date: '2026-01-01', end_date: '2026-01-01' }), /loại đạn/);
  assert.throws(() => handlers['planStageAthleteAmmoSchedules:create'](stage.id, activeA, { name: 'Rỗng', lines: [{ resource_id: ammo, quantity: 0 }], start_date: '2026-01-01', end_date: '2026-01-01' }), /số nguyên dương/i);
  handlers['planStageAthleteAmmoSchedules:delete'](ammoPlanB.id);
  assert.equal(handlers['planStageAthleteCalendar:get'](stage.id, activeA).ammoSchedules.length, 1);
  assert.throws(() => handlers['trainingPlans:copyToYear'](source.id, year2026.id), /năm khác/);
  assert.throws(() => handlers['trainingYears:create']({ year: 2026 }), /đã tồn tại/);
  assert.throws(() => handlers['trainingYears:delete'](year2027.id), /Không thể xóa năm/);
  assert.throws(() => handlers['ammoPlan:usage']({ year: 2026, from: '2025-12-31', to: '2026-12-31' }), /Khoảng ngày/);
  handlers['planFiles:delete'](handlers['planFiles:list'](copied.id)[0].id);
  assert.equal(handlers['planFiles:list'](source.id).length, 1);
  db.close();
  console.log('training years check: PASS');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
