import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const dir = mkdtempSync(join(tmpdir(), 'gun-lms-coach-analytics-'));
const esbuild = resolve('node_modules/.bin/esbuild');
try {
  execFileSync(esbuild, [
    'src/shared/selection-scoring/analytics.ts',
    '--bundle', '--platform=node', '--format=esm',
    `--outfile=${join(dir, 'selection-analytics.mjs')}`,
  ], { stdio: 'ignore' });
  execFileSync(esbuild, [
    'src/shared/athlete-analytics.ts',
    '--bundle', '--platform=node', '--format=esm',
    `--outfile=${join(dir, 'athlete-analytics.mjs')}`,
  ], { stdio: 'ignore' });
  execFileSync(esbuild, [
    'src/shared/handlers.ts',
    '--bundle', '--platform=node', '--format=esm',
    `--outfile=${join(dir, 'handlers.mjs')}`,
  ], { stdio: 'ignore' });
  execFileSync(esbuild, [
    'src/shared/ddl.ts',
    '--bundle', '--platform=node', '--format=esm',
    `--outfile=${join(dir, 'ddl.mjs')}`,
  ], { stdio: 'ignore' });

  const [{ maxScoreForTemplate, normalizeSelectionAttempt }, {
    median,
    hasStrictDecline,
    validateAlertSettings,
    buildAnalyticsAlerts,
  }, { createHandlers }, { SCHEMA_DDL }] = await Promise.all([
    import(pathToFileURL(join(dir, 'selection-analytics.mjs')).href),
    import(pathToFileURL(join(dir, 'athlete-analytics.mjs')).href),
    import(pathToFileURL(join(dir, 'handlers.mjs')).href),
    import(pathToFileURL(join(dir, 'ddl.mjs')).href),
  ]);

  assert.equal(maxScoreForTemplate('APM', JSON.stringify({ series_count: 4, max_series_score: 90, pass_threshold: 300, time_limit_seconds: 4500 })), 360);
  assert.equal(maxScoreForTemplate('SPP', JSON.stringify({ series_per_stage: 5, max_series_score: 40, pass_threshold: 300 })), 400);
  assert.equal(maxScoreForTemplate('STP', JSON.stringify({ max_total: 480, pass_threshold: 400, series_per_phase: 4, max_series_score: 40 })), 480);
  assert.equal(maxScoreForTemplate('RFP', JSON.stringify({ max_grand_total: 500, pass_threshold: 400 })), 500);
  assert.equal(maxScoreForTemplate('UNKNOWN', '{}'), null);

  assert.equal(median([10, 20, 30]), 20);
  assert.equal(median([10, 20, 30, 40]), 25);
  assert.equal(median([]), null);
  assert.equal(hasStrictDecline([90, 80, 70], 3), true);
  assert.equal(hasStrictDecline([90, 80, 80], 3), false);
  assert.equal(hasStrictDecline([90, 80], 3), false);
  assert.equal(hasStrictDecline([90, 80, Number.NaN], 3), false);
  assert.equal(hasStrictDecline([90, Number.NaN, 70], 3), false);
  assert.equal(hasStrictDecline([90, 80, Number.POSITIVE_INFINITY, 70], 3), false);
  assert.equal(hasStrictDecline([100, Number.NaN, 90, 80], 2), true);

  const apmBase = {
    participant_id: 1, exam_id: 2, exam_name: 'APM test', exam_date: '2026-01-01', athlete_id: 3, content_id: 4,
    scoring_template: 'APM', config_json: JSON.stringify({ series_count: 4, max_series_score: 90, pass_threshold: 300 }),
    score_payload_json: JSON.stringify({ trial: { target_image: null }, series: [{ score: 90 }, { score: 90 }, { score: 90 }, { score: 10 }] }),
    score_computed_json: null, pass_override: null,
  };
  assert.equal(normalizeSelectionAttempt(apmBase)?.score, 280);
  assert.equal(normalizeSelectionAttempt(apmBase)?.max_score, 360);
  assert.equal(normalizeSelectionAttempt(apmBase)?.percentage, (280 / 360) * 100);

  const sppBase = { ...apmBase, scoring_template: 'SPP', config_json: JSON.stringify({ series_per_stage: 5, max_series_score: 40 }), score_payload_json: JSON.stringify({ stages: [{ series: [{ score: 30 }] }, { series: [{ score: 20 }] }] }) };
  assert.equal(normalizeSelectionAttempt(sppBase)?.score, 50);
  const stpBase = { ...apmBase, scoring_template: 'STP', config_json: JSON.stringify({ max_total: 480 }), score_payload_json: JSON.stringify({ phase1: [{ score: 20 }], phase2: [{ score: 30 }], phase3: [{ score: 40 }] }) };
  assert.equal(normalizeSelectionAttempt(stpBase)?.score, 90);
  const rfpBase = { ...apmBase, scoring_template: 'RFP', config_json: JSON.stringify({ max_grand_total: 500 }), score_payload_json: JSON.stringify({ rounds: [{ s8: { l1: 10, l2: 10 }, s6: { l1: 10, l2: 10 }, s4: { l1: 10, l2: 10 } }, { s8: { l1: 10, l2: 10 }, s6: { l1: 10, l2: 10 }, s4: { l1: 10, l2: 10 } }] }) };
  assert.equal(normalizeSelectionAttempt(rfpBase)?.score, 120);

  assert.equal(normalizeSelectionAttempt({ ...apmBase, score_payload_json: '{bad', score_computed_json: JSON.stringify({ total_score: 270, passed: false, pass_effective: false }), pass_override: 1 })?.passed, true);
  assert.equal(normalizeSelectionAttempt({ ...apmBase, score_payload_json: '{bad', score_computed_json: JSON.stringify({ total_score: 0, passed: false }) }), null);
  assert.equal(normalizeSelectionAttempt({ ...apmBase, scoring_template: 'UNKNOWN' }), null);
  assert.equal(normalizeSelectionAttempt({ ...apmBase, score_payload_json: JSON.stringify({ trial: {}, series: [{ score: 10 }] }), score_computed_json: JSON.stringify({ total_score: 270, passed: true }), pass_override: 0 })?.passed, false);

  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA_DDL);
  const rows = db.prepare(`SELECT * FROM analytics_alert_settings ORDER BY skill_group`).all();
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.map((r) => r.skill_group), [
    'group_1', 'group_2', 'group_3', 'unclassified',
  ]);
  assert.equal(rows[0].decline_streak_count, 3);
  assert.equal(rows[0].below_group_median_percentage, 10);
  assert.equal(rows[0].attendance_threshold_percentage, 80);
  db.prepare("UPDATE analytics_alert_settings SET decline_streak_count = 7 WHERE skill_group = 'group_1'").run();
  db.exec(SCHEMA_DDL);
  const migratedRows = db.prepare('SELECT * FROM analytics_alert_settings ORDER BY skill_group').all();
  assert.equal(migratedRows.length, 4);
  assert.deepEqual(migratedRows.map((r) => r.skill_group), [
    'group_1', 'group_2', 'group_3', 'unclassified',
  ]);
  assert.equal(migratedRows.find((r) => r.skill_group === 'group_1').decline_streak_count, 7);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');

  const handlers = createHandlers({
    prepare: (sql) => db.prepare(sql),
    exec: (sql) => db.exec(sql),
    transaction: (fn) => (...args) => {
      db.exec('BEGIN');
      try {
        const result = fn(...args);
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  });
  const athleteId = Number(db.prepare("INSERT INTO athletes (full_name, gender, status, skill_group) VALUES ('APM test athlete', 'male', 'active', 'group_1')").run().lastInsertRowid);
  const season = handlers['selectionSeasons:create']({ gender: 'male', year: 2099 });
  const competition = db.prepare('SELECT id FROM selection_competitions WHERE season_id = ?').get(season.id);
  const content = handlers['selectionContents:create']({
    competition_id: competition.id,
    name: 'APM test content',
    scoring_template: 'APM',
    config_json: JSON.stringify({ series_count: 4, max_series_score: 90, pass_threshold: 300 }),
  });
  const secondContent = handlers['selectionContents:create']({
    competition_id: competition.id,
    name: 'APM another content',
    scoring_template: 'APM',
    config_json: JSON.stringify({ series_count: 4, max_series_score: 90, pass_threshold: 300 }),
  });
  const nullDisciplineEvent = Number(db.prepare("INSERT INTO competition_events (name, gender, scoring_template, config_json) VALUES ('Legacy no discipline', 'male', 'APM', '{}')").run().lastInsertRowid);
  const linkedEventId = Number(db.prepare("INSERT INTO competition_events (name, gender, scoring_template, config_json) VALUES ('Linked placeholder', 'male', 'APM', '{}')").run().lastInsertRowid);
  db.prepare('UPDATE selection_contents SET legacy_event_id = ? WHERE id = ?').run(linkedEventId, content.id);
  db.prepare('UPDATE selection_contents SET legacy_event_id = ? WHERE id = ?').run(nullDisciplineEvent, secondContent.id);
  const peerId = Number(db.prepare("INSERT INTO athletes (full_name, gender, status, skill_group) VALUES ('APM peer', 'male', 'active', 'group_1')").run().lastInsertRowid);
  const wrongGenderId = Number(db.prepare("INSERT INTO athletes (full_name, gender, status, skill_group) VALUES ('APM wrong gender', 'female', 'active', 'group_1')").run().lastInsertRowid);
  const wrongGroupId = Number(db.prepare("INSERT INTO athletes (full_name, gender, status, skill_group) VALUES ('APM wrong group', 'male', 'active', 'group_2')").run().lastInsertRowid);
  const inactivePeerId = Number(db.prepare("INSERT INTO athletes (full_name, gender, status, skill_group) VALUES ('APM inactive', 'male', 'inactive', 'group_1')").run().lastInsertRowid);
  const exam = handlers['selectionExams:createForContent']({ content_id: content.id, exam_date: '2099-01-01', athlete_ids: [athleteId] });
  const secondContentExam = handlers['selectionExams:createForContent']({ content_id: secondContent.id, exam_date: '2099-01-01', athlete_ids: [athleteId] });
  db.prepare('INSERT INTO selection_exam_participants (exam_id, athlete_id, score_payload_json) VALUES (?, ?, ?)').run(exam.exam.id, peerId, JSON.stringify({ trial: {}, series: [{ score: 80 }, { score: 80 }, { score: 80 }, { score: 40 }] }));
  for (const id of [wrongGenderId, wrongGroupId, inactivePeerId]) db.prepare('INSERT INTO selection_exam_participants (exam_id, athlete_id, score_payload_json) VALUES (?, ?, ?)').run(exam.exam.id, id, JSON.stringify({ trial: {}, series: [{ score: 80 }, { score: 80 }, { score: 80 }, { score: 40 }] }));
  const participantId = exam.participants[0].id;
  const validApmPayload = {
    trial: { target_image: null },
    series: [{ score: 90 }, { score: 90 }, { score: 90 }, { score: 10 }],
  };

  handlers['selectionExamParticipants:update'](participantId, {
    score_payload: validApmPayload,
    pass_override: true,
    pass_override_reason: 'HLV xác nhận đạt',
  });
  let row = db.prepare(`SELECT pass_override, pass_override_reason, score_computed_json
    FROM selection_exam_participants WHERE id = ?`).get(participantId);
  assert.equal(row.pass_override, 1);
  assert.equal(row.pass_override_reason, 'HLV xác nhận đạt');
  assert.equal(JSON.parse(row.score_computed_json).pass_effective, true);

  handlers['selectionExamParticipants:update'](participantId, { score_payload: validApmPayload });
  row = db.prepare(`SELECT pass_override, pass_override_reason FROM selection_exam_participants WHERE id = ?`).get(participantId);
  assert.equal(row.pass_override, 1);
  assert.equal(row.pass_override_reason, 'HLV xác nhận đạt');

  const sameDayExam = handlers['selectionExams:createForContent']({ content_id: content.id, exam_date: '2099-01-01', athlete_ids: [athleteId] });
  const secondExam = handlers['selectionExams:createForContent']({ content_id: content.id, exam_date: '2099-01-02', athlete_ids: [athleteId] });
  const sameDayParticipantId = sameDayExam.participants[0].id;
  handlers['selectionExamParticipants:update'](sameDayParticipantId, { score_payload: validApmPayload });
  const freshParticipantId = secondExam.participants[0].id;
  assert.throws(
    () => handlers['selectionExamParticipants:update'](freshParticipantId, {
      score_payload: validApmPayload,
      pass_override: true,
    }),
    /Lý do điều chỉnh là bắt buộc/,
  );
  handlers['selectionExamParticipants:update'](freshParticipantId, { score_payload: validApmPayload });
  const dashboard = handlers['analytics:selectionDashboard']();
  assert.equal(dashboard.scored_attempt_count, 7);
  assert.equal(dashboard.scored_exam_count, 3);
  const secondPeerId = Number(db.prepare("INSERT INTO athletes (full_name, gender, status, skill_group) VALUES ('APM peer', 'male', 'active', 'group_1')").run().lastInsertRowid);
  db.prepare('INSERT INTO selection_exam_participants (exam_id, athlete_id, score_payload_json) VALUES (?, ?, ?)').run(exam.exam.id, secondPeerId, JSON.stringify({ trial: {}, series: [{ score: 80 }, { score: 80 }, { score: 80 }, { score: 40 }] }));
  const options = handlers['analytics:athleteOptions'](athleteId, content.id);
  assert.deepEqual(options.compare_athletes.map((a) => a.id), [peerId, secondPeerId]);
  const settingsBefore = handlers['analytics:alertSettings:get']();
  assert.deepEqual(options.contents.map((c) => [c.name, c.id]), [['APM test content', content.id]]);
  assert.throws(() => handlers['analytics:athleteProfile']({ athlete_id: athleteId, content_id: content.id, compare_athlete_ids: [wrongGenderId] }), /không đủ điều kiện đối chiếu/);
  assert.throws(() => handlers['analytics:athleteProfile']({ athlete_id: athleteId, content_id: content.id, compare_athlete_ids: [wrongGroupId] }), /không đủ điều kiện đối chiếu/);
  assert.throws(() => handlers['analytics:athleteProfile']({ athlete_id: athleteId, content_id: content.id, compare_athlete_ids: [inactivePeerId] }), /không đủ điều kiện đối chiếu/);
  assert.throws(() => handlers['analytics:athleteProfile']({ athlete_id: athleteId, content_id: content.id, compare_athlete_ids: [1, 2, 3, 4, 5, 6] }), /Tối đa 5/);
  const profile = handlers['analytics:athleteProfile']({ athlete_id: athleteId, content_id: content.id, compare_athlete_ids: [peerId] });
  assert.deepEqual(profile.selection_trend.map((p) => [p.exam_date, p.exam_id, p.participant_id]), [
    ['2099-01-01', exam.exam.id, participantId],
    ['2099-01-01', sameDayExam.exam.id, sameDayParticipantId],
    ['2099-01-02', secondExam.exam.id, freshParticipantId],
  ]);
  assert.throws(() => handlers['selectionExamParticipants:update'](freshParticipantId, { score_payload: validApmPayload, pass_override: 'false' }), /boolean hoặc null/);
  assert.equal(profile.group_size, 3);
  assert.equal(profile.group_median_percentage, 77.8);
  assert.equal(profile.training_state, 'unlinked_content');
  assert.deepEqual(profile.selection_trend.map((p) => [p.exam_date, p.exam_id, p.participant_id]), profile.selection_trend.slice().sort((a, b) => a.exam_date.localeCompare(b.exam_date) || a.exam_id - b.exam_id || a.participant_id - b.participant_id).map((p) => [p.exam_date, p.exam_id, p.participant_id]));
  assert.equal(dashboard.pass_rate, 14.3);
  assert.equal(dashboard.average_percentage, 77.8);
  assert.throws(() => handlers['analytics:alertSettings:update']({ settings: settingsBefore.map((s) => ({ ...s, below_group_median_percentage: null })) }), /không hợp lệ/);
  assert.throws(() => handlers['analytics:alertSettings:update']({ settings: settingsBefore.map((s) => ({ ...s, attendance_threshold_percentage: '80' })) }), /không hợp lệ/);
  assert.throws(() => handlers['analytics:alertSettings:update'](settingsBefore), /Payload cấu hình không hợp lệ/);
  const linkedDiscipline = Number(db.prepare("INSERT INTO disciplines (name, max_score, is_active) VALUES ('Linked', 100, 1)").run().lastInsertRowid);
  const linkedEvent = Number(db.prepare("INSERT INTO competition_events (discipline_id, name, gender, scoring_template, config_json) VALUES (?, 'Linked event', 'male', 'APM', '{}')").run(linkedDiscipline).lastInsertRowid);
  db.prepare('UPDATE selection_contents SET legacy_event_id = ? WHERE id = ?').run(linkedEvent, content.id);
  const sessionA = Number(db.prepare("INSERT INTO sessions (discipline_id, session_date) VALUES (?, '2099-01-03')").run(linkedDiscipline).lastInsertRowid);
  const sessionB = Number(db.prepare("INSERT INTO sessions (discipline_id, session_date) VALUES (?, '2099-01-03')").run(linkedDiscipline).lastInsertRowid);
  db.prepare("INSERT INTO session_records (session_id, athlete_id, attendance_status, performance_score) VALUES (?, ?, 'present', 80.123)").run(sessionA, athleteId);
  db.prepare("INSERT INTO session_records (session_id, athlete_id, attendance_status, performance_score) VALUES (?, ?, 'present', 70.456)").run(sessionB, athleteId);
  const linkedProfile = handlers['analytics:athleteProfile']({ athlete_id: athleteId, content_id: content.id, compare_athlete_ids: [peerId] });
  assert.deepEqual(linkedProfile.training_trend.map((p) => [p.session_date, p.session_id]), [['2099-01-03', sessionA], ['2099-01-03', sessionB]]);
  assert.deepEqual(linkedProfile.training_trend.map((p) => p.score), [80.123, 70.456]);
  assert.deepEqual(linkedProfile.alerts.filter((a) => a.code === 'low_attendance').map((a) => [a.actual, a.threshold]), []);
  assert.deepEqual(profile.training_trend.map((p) => [p.session_date, p.session_id]), profile.training_trend.slice().sort((a, b) => a.session_date.localeCompare(b.session_date) || a.session_id - b.session_id).map((p) => [p.session_date, p.session_id]));
  if (profile.alerts.length) for (const alert of profile.alerts) { assert.equal(alert.actual, alert.actual == null ? null : Math.round(alert.actual * 10) / 10); assert.equal(alert.threshold, alert.threshold == null ? null : Math.round(alert.threshold * 10) / 10); }
  db.prepare("DELETE FROM analytics_alert_settings WHERE skill_group = 'group_3'").run();
  const settingsMissing = handlers['analytics:alertSettings:get']();
  assert.equal(settingsMissing.find((s) => s.skill_group === 'group_3').attendance_threshold_percentage, 80);
  assert.deepEqual(settingsMissing.map((s) => s.skill_group), ['group_1', 'group_2', 'group_3', 'unclassified']);
  assert.throws(() => handlers['analytics:alertSettings:update']({ settings: settingsBefore.map((s) => ({ ...s, decline_streak_count: '' })) }), /không hợp lệ/);
  const settingsUpdated = handlers['analytics:alertSettings:update']({ settings: settingsBefore.map((s) => ({ ...s, decline_streak_count: 4 })) });
  assert.equal(settingsUpdated.find((s) => s.skill_group === 'group_3').decline_streak_count, 4);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM analytics_alert_settings WHERE skill_group = 'group_3'").get().n, 1);
  db.close();

  const settings = { skill_group: 'group_1', decline_streak_count: 3, below_group_median_percentage: 10, attendance_threshold_percentage: 80 };
  assert.deepEqual(buildAnalyticsAlerts({ training_scores: [90, 80, 70], selection_percentages: [95, 85, 75], average_percentage: 70, group_median_percentage: 80, attendance_rate: 79.9, settings }).map((a) => a.code), ['training_decline', 'selection_decline', 'below_group_median', 'low_attendance']);
  assert.equal(buildAnalyticsAlerts({ training_scores: [], selection_percentages: [], average_percentage: null, group_median_percentage: null, attendance_rate: null, settings }).length, 0);
  assert.equal(buildAnalyticsAlerts({ training_scores: [90, 80, 70], selection_percentages: [95, 85, 75], average_percentage: 70, group_median_percentage: 80, attendance_rate: 80, settings }).filter((a) => a.code === 'low_attendance').length, 0);
  assert.throws(() => validateAlertSettings({ ...settings, decline_streak_count: 1 }));
  assert.throws(() => validateAlertSettings({ ...settings, attendance_threshold_percentage: 101 }));

  console.log('coach athlete analytics check: PASS');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
