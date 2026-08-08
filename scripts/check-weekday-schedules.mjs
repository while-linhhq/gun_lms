import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const dir = mkdtempSync(join(tmpdir(), 'gun-lms-weekdays-'));
const esbuild = resolve('node_modules/.bin/esbuild');
try {
  for (const source of ['src/shared/ddl.ts', 'src/shared/handlers.ts', 'src/shared/date-utils.ts']) {
    execFileSync(esbuild, [source, '--bundle', '--platform=node', '--format=esm', `--outfile=${join(dir, source.split('/').pop().replace('.ts', '.mjs'))}`], { stdio: 'ignore' });
  }
  const [{ SCHEMA_DDL }, { createHandlers }, { parseWeekdays, weekdayOccurrenceCount }] = await Promise.all([
    import(pathToFileURL(join(dir, 'ddl.mjs')).href),
    import(pathToFileURL(join(dir, 'handlers.mjs')).href),
    import(pathToFileURL(join(dir, 'date-utils.mjs')).href),
  ]);

  assert.deepEqual(parseWeekdays('[4, 1, 4, 2]'), [1, 2, 4]);
  assert.deepEqual(parseWeekdays(' 1, 2, 4 '), [1, 2, 4]);
  assert.equal(parseWeekdays(null), null);
  assert.equal(parseWeekdays(''), null);
  assert.equal(parseWeekdays('not-weekdays'), null);
  assert.equal(weekdayOccurrenceCount([1, 2, 4], '2026-08-03', '2026-08-09'), 3);

  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(SCHEMA_DDL);
  const like = {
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
  };
  const handlers = createHandlers(like);
  db.prepare('INSERT INTO training_years (year) VALUES (?)').run(2026);
  const yearId = db.prepare('SELECT id FROM training_years WHERE year = 2026').get().id;
  const plan = handlers['trainingPlans:create']({ year_id: yearId, title: 'Giáo án nhiều thứ' });
  const secondPlan = handlers['trainingPlans:create']({ year_id: yearId, title: 'Giáo án cũ' });
  const athleteId = db.prepare(`INSERT INTO athletes (full_name, gender, status, skill_group) VALUES ('VĐV test', 'male', 'active', 'group_1')`).run().lastInsertRowid;
  const competition = handlers['planCompetitions:create']({ year_id: yearId, skill_group: 'group_1', name: 'Giải test' });
  const stage = handlers['planStages:create']({ competition_id: competition.id, name: 'Stage test', start_date: '2026-08-03', end_date: '2026-08-09' });

  const lesson = handlers['planStageAthletePlans:create'](stage.id, athleteId, plan.id, '2026-08-03', '2026-08-09', undefined, undefined, [1, 2, 4]);
  assert.equal(lesson.weekdays, '[1,2,4]');
  assert.deepEqual(parseWeekdays(handlers['planStageAthleteCalendar:get'](stage.id, athleteId).plans[0].weekdays), [1, 2, 4]);
  const lessonUpdated = handlers['planStageAthletePlans:updateRange'](lesson.id, '2026-08-03', '2026-08-09', undefined, undefined, [0, 3, 6]);
  assert.equal(lessonUpdated.weekdays, '[0,3,6]');
  const lessonPreserved = handlers['planStageAthletePlans:updateRange'](lesson.id, '2026-08-04', '2026-08-08');
  assert.equal(lessonPreserved.weekdays, '[0,3,6]');

  const ammoId = db.prepare(`INSERT INTO resources (name, resource_type, unit, current_qty) VALUES ('Đạn test', 'ammo', 'viên', 100)`).run().lastInsertRowid;
  const ammo = handlers['planStageAthleteAmmoSchedules:create'](stage.id, athleteId, {
    name: 'Kế hoạch nhiều thứ',
    start_date: '2026-08-03',
    end_date: '2026-08-09',
    weekdays: [1, 2, 4],
    lines: [{ resource_id: ammoId, quantity: 20 }],
  });
  assert.equal(ammo.weekdays, '[1,2,4]');
  const ammoUpdated = handlers['planStageAthleteAmmoSchedules:update'](ammo.id, {
    name: 'Kế hoạch nhiều thứ sửa',
    start_date: '2026-08-03',
    end_date: '2026-08-09',
    weekdays: '2, 4, 6',
    lines: [{ resource_id: ammoId, quantity: 25 }],
  });
  assert.equal(ammoUpdated.weekdays, '[2,4,6]');

  db.prepare(`INSERT INTO plan_stage_athlete_plans (stage_id, athlete_id, plan_id, sort_order, start_date, end_date, weekdays) VALUES (?, ?, ?, 2, ?, ?, ?)`).run(stage.id, athleteId, secondPlan.id, '2026-08-03', '2026-08-09', '1,2,4');
  const calendar = handlers['planStageAthleteCalendar:get'](stage.id, athleteId);
  assert.deepEqual(parseWeekdays(calendar.plans.find((row) => row.plan_id === secondPlan.id).weekdays), [1, 2, 4]);

  db.close();
  console.log('weekday schedules check: PASS');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
