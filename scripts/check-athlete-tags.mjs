import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const dir = mkdtempSync(join(tmpdir(), 'gun-lms-athlete-tags-'));
const esbuild = resolve('node_modules/.bin/esbuild');
try {
  execFileSync(esbuild, [
    'src/shared/athlete-tags.ts',
    '--bundle', '--platform=node', '--format=esm',
    `--outfile=${join(dir, 'athlete-tags.mjs')}`,
  ], { stdio: 'ignore' });
  execFileSync(esbuild, [
    'src/shared/handlers.ts',
    '--bundle', '--platform=node', '--format=esm',
    '--external:better-sqlite3',
    `--outfile=${join(dir, 'handlers.mjs')}`,
  ], { stdio: 'ignore' });
  execFileSync(esbuild, [
    'src/shared/ddl.ts',
    '--bundle', '--platform=node', '--format=esm',
    `--outfile=${join(dir, 'ddl.mjs')}`,
  ], { stdio: 'ignore' });
  execFileSync(esbuild, [
    'src/renderer/src/lib/athlete-tag-input.ts',
    '--bundle', '--platform=node', '--format=esm',
    `--outfile=${join(dir, 'athlete-tag-input.mjs')}`,
  ], { stdio: 'ignore' });

  const [{ normalizeAthleteTagName, validateAthleteTagName, validateAthleteTagColor, validateTagIds }, { createHandlers }, { SCHEMA_DDL }, {
    rankAthleteTagSuggestions,
    resolveAthleteTagEnterAction,
  }] = await Promise.all([
    import(pathToFileURL(join(dir, 'athlete-tags.mjs')).href),
    import(pathToFileURL(join(dir, 'handlers.mjs')).href),
    import(pathToFileURL(join(dir, 'ddl.mjs')).href),
    import(pathToFileURL(join(dir, 'athlete-tag-input.mjs')).href),
  ]);

  assert.deepEqual(normalizeAthleteTagName('  PHONG  ĐỘ  '), {
    name: 'PHONG ĐỘ',
    normalized_name: 'phong độ',
  });
  assert.deepEqual(
    normalizeAthleteTagName('Lập kỷ lục'),
    normalizeAthleteTagName('Lập kỷ lục'),
  );
  assert.equal(validateAthleteTagName('a'.repeat(40)), 'a'.repeat(40));
  assert.throws(() => validateAthleteTagName(''));
  assert.throws(() => validateAthleteTagName('a'.repeat(41)));
  for (const color of ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'teal']) {
    assert.equal(validateAthleteTagColor(color), color);
  }
  assert.throws(() => validateAthleteTagColor('black'));
  const existing = { id: 7, athlete_id: 1, name: 'Phong độ tốt', color: 'green', is_active: true, usage_count: 0, last_used_at: null };
  const tags = [
    { ...existing, id: 7, name: 'Phong độ tốt', last_used_at: '2026-08-01' },
    { ...existing, id: 3, name: 'Phong thủ', last_used_at: '2026-08-02' },
    { ...existing, id: 5, name: 'Tốt', last_used_at: null },
  ];
  assert.equal(resolveAthleteTagEnterAction({ isComposing: true, exactMatch: null, activeTag: null, input: 'Phong độ tốt' }).type, 'none');
  assert.equal(resolveAthleteTagEnterAction({ isComposing: false, exactMatch: existing, activeTag: null, input: 'phong độ tốt' }).type, 'select');
  assert.equal(resolveAthleteTagEnterAction({ isComposing: false, exactMatch: null, activeTag: existing, input: 'phong' }).type, 'select');
  assert.equal(resolveAthleteTagEnterAction({ isComposing: false, exactMatch: null, activeTag: null, input: 'Phong độ tốt' }).type, 'create');
  assert.equal(resolveAthleteTagEnterAction({ isComposing: false, exactMatch: null, activeTag: null, input: 'Phong độ, tốt' }).type, 'create');
  assert.deepEqual(rankAthleteTagSuggestions(tags, 'phong').map((tag) => tag.id), [3, 7]);
  assert.deepEqual(validateTagIds([3, 1]), [3, 1]);
  assert.throws(() => validateTagIds([1, 1]), /không được trùng/);
  assert.throws(() => validateTagIds(Array.from({ length: 11 }, (_, i) => i + 1)), /Tối đa 10/);

  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA_DDL);
  db.exec(SCHEMA_DDL);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  assert.deepEqual(
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('athlete_tags', 'selection_participant_tags', 'session_record_tags') ORDER BY name").all().map((row) => row.name),
    ['athlete_tags', 'selection_participant_tags', 'session_record_tags'],
  );
  const ddlAthleteId = Number(db.prepare("INSERT INTO athletes (full_name, gender, status) VALUES ('DDL tag athlete', 'male', 'active')").run().lastInsertRowid);
  assert.throws(() => db.prepare("INSERT INTO athlete_tags (athlete_id, name, normalized_name, color) VALUES (?, 'x', 'x', 'black')").run(ddlAthleteId), /CHECK constraint failed/);

  const handlers = createHandlers({
    prepare: (sql) => db.prepare(sql),
    exec: (sql) => db.exec(sql),
    transaction: (fn) => (...args) => {
      db.exec('BEGIN');
      try { const result = fn(...args); db.exec('COMMIT'); return result; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  });
  function seedAthleteTagFixtures(db, handlers) {
    const athleteA = Number(db.prepare("INSERT INTO athletes (full_name, gender, status, skill_group) VALUES ('Tag A', 'male', 'active', 'group_1')").run().lastInsertRowid);
    const athleteB = Number(db.prepare("INSERT INTO athletes (full_name, gender, status, skill_group) VALUES ('Tag B', 'male', 'active', 'group_1')").run().lastInsertRowid);
    const season = handlers['selectionSeasons:create']({ gender: 'male', year: 2099 });
    const competition = db.prepare('SELECT id FROM selection_competitions WHERE season_id = ?').get(season.id);
    const content = handlers['selectionContents:create']({ competition_id: competition.id, name: 'Tag content', scoring_template: 'APM', config_json: JSON.stringify({ series_count: 4, max_series_score: 90, pass_threshold: 300 }) });
    const exam = handlers['selectionExams:createForContent']({ content_id: content.id, exam_date: '2099-02-01', athlete_ids: [athleteA] });
    const participantId = exam.participants[0].id;
    const secondExam = handlers['selectionExams:createForContent']({ content_id: content.id, exam_date: '2099-02-01', athlete_ids: [athleteA] });
    const secondParticipantId = secondExam.participants[0].id;
    const validPayload = { trial: { target_image: null }, series: [{ score: 90 }, { score: 90 }, { score: 90 }, { score: 10 }] };
    handlers['selectionExamParticipants:update'](participantId, { score_payload_json: JSON.stringify(validPayload) });
    const disciplineId = Number(db.prepare("INSERT INTO disciplines (name, max_score, is_active) VALUES ('Tag discipline', 100, 1)").run().lastInsertRowid);
    const sessionId = Number(db.prepare("INSERT INTO sessions (discipline_id, session_date) VALUES (?, '2099-02-02')").run(disciplineId).lastInsertRowid);
    const record = handlers['sessionRecords:save']({ session_id: sessionId, athlete_id: athleteA, attendance_status: 'present', performance_score: 80, coach_comment: 'Trước tag' });
    const secondSessionId = Number(db.prepare("INSERT INTO sessions (discipline_id, session_date) VALUES (?, '2099-02-02')").run(disciplineId).lastInsertRowid);
    const secondRecord = handlers['sessionRecords:save']({ session_id: secondSessionId, athlete_id: athleteA, attendance_status: 'present', performance_score: 81, coach_comment: 'Chưa tag' });
    return { athleteA, athleteB, examId: exam.exam.id, participantId, secondParticipantId, sessionId, secondSessionId, disciplineId, recordId: record.id, secondRecordId: secondRecord.id, validPayload, changedPayload: { trial: { target_image: null }, series: [{ score: 80 }, { score: 80 }, { score: 80 }, { score: 10 }] } };
  }
  const fixture = seedAthleteTagFixtures(db, handlers);
  const { athleteA, athleteB, examId, participantId, secondParticipantId, sessionId, secondSessionId, recordId, secondRecordId, validPayload, changedPayload } = fixture;
  const first = handlers['athleteTags:create']({ athlete_id: athleteA, name: ' Phong  độ tốt ', color: 'green' });
  const batchTagA = handlers['athleteTags:create']({ athlete_id: athleteA, name: 'Batch A', color: 'blue' });
  const batchTagB = handlers['athleteTags:create']({ athlete_id: athleteB, name: 'Batch B', color: 'orange' });
  const newSessionId = Number(db.prepare("INSERT INTO sessions (discipline_id, session_date) VALUES (?, '2099-02-03')").run(fixture.disciplineId ?? 1).lastInsertRowid);
  const batchRows = handlers['sessionRecords:saveBatch']([
    { session_id: newSessionId, athlete_id: athleteA, attendance_status: 'present', performance_score: 81, coach_comment: 'Mới A', tag_ids: [batchTagA.id] },
    { session_id: newSessionId, athlete_id: athleteB, attendance_status: 'present', performance_score: 71, coach_comment: 'Mới B', tag_ids: [batchTagB.id] },
  ]);
  assert.equal(batchRows.length, 2);
  assert.deepEqual(batchRows.map((row) => row.tags.map((tag) => tag.id)), [[batchTagA.id], [batchTagB.id]]);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM session_records WHERE session_id = ?').get(newSessionId).n, 2);
  handlers['athleteTags:archive']({ tag_id: batchTagA.id });
  const recordB = Number(db.prepare("INSERT INTO session_records (session_id, athlete_id, attendance_status, performance_score) VALUES (?, ?, 'present', 70)").run(sessionId, athleteB).lastInsertRowid);
  const existingBatchRows = handlers['sessionRecords:saveBatch']([
    { id: recordId, session_id: sessionId, athlete_id: athleteA, attendance_status: 'present', performance_score: 80, coach_comment: 'Tốt', tag_ids: [first.id] },
    { id: recordB, session_id: sessionId, athlete_id: athleteB, attendance_status: 'present', performance_score: 70, coach_comment: 'Ổn', tag_ids: [] },
  ]);
  assert.deepEqual(existingBatchRows.map((row) => row.tags.map((tag) => tag.id)), [[first.id], []]);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM session_records WHERE session_id = ?').get(sessionId).n, 2);
  assert.throws(() => handlers['sessionRecords:saveBatch']([
    { session_id: 999999, athlete_id: athleteA, performance_score: 1 },
  ]), /Không tìm thấy buổi tập/);
  assert.throws(() => handlers['sessionRecords:saveBatch']([
    { session_id: sessionId, athlete_id: 999999, performance_score: 1 },
  ]), /Không tìm thấy VĐV/);
  assert.throws(() => handlers['sessionRecords:save']({ session_id: sessionId, athlete_id: athleteA, performance_score: true }), /Điểm đánh giá không hợp lệ/);
  assert.throws(() => handlers['sessionRecords:save']({ session_id: sessionId, athlete_id: athleteA, performance_score: '' }), /Điểm đánh giá không hợp lệ/);
  const beforeA = db.prepare('SELECT performance_score, coach_comment FROM session_records WHERE id = ?').get(recordId);
  assert.throws(() => handlers['sessionRecords:saveBatch']([
    { id: recordId, session_id: sessionId, athlete_id: athleteA, attendance_status: 'present', performance_score: 10, coach_comment: 'Rollback', tag_ids: [first.id] },
    { id: recordB, session_id: sessionId, athlete_id: athleteB, attendance_status: 'present', performance_score: 20, coach_comment: 'Sai tag', tag_ids: [first.id] },
  ]), /không thuộc VĐV/);
  assert.deepEqual(db.prepare('SELECT performance_score, coach_comment FROM session_records WHERE id = ?').get(recordId), beforeA);
  assert.throws(() => handlers['sessionRecords:save']({ id: recordId, session_id: sessionId, athlete_id: athleteB }), /athlete_id không khớp/);
  assert.throws(() => handlers['sessionRecords:save']({ id: recordId, session_id: sessionId + 1, athlete_id: athleteA }), /session_id không khớp/);
  assert.doesNotThrow(() => handlers['sessionRecords:save']({ id: recordId, session_id: sessionId, athlete_id: athleteA, coach_comment: 'Giữ tag' }));
  assert.deepEqual(handlers['sessionRecords:listBySession'](sessionId).find((row) => row.id === recordId).tags.map((tag) => tag.id), [first.id]);
  const same = handlers['athleteTags:create']({ athlete_id: athleteA, name: 'phong độ tốt', color: 'red' });
  assert.equal(same.id, first.id);
  assert.equal(same.color, 'green');
  assert.doesNotThrow(() => handlers['athleteTags:create']({ athlete_id: athleteA, name: 'PHONG ĐỘ TỐT', color: 'pink' }));
  const otherOwner = handlers['athleteTags:create']({ athlete_id: athleteB, name: 'Phong độ tốt', color: 'blue' });
  assert.notEqual(otherOwner.id, first.id);
  handlers['athleteTags:archive']({ tag_id: first.id });
  assert.equal(handlers['athleteTags:list']({ athlete_id: athleteA }).some((tag) => tag.id === first.id), false);
  const restored = handlers['athleteTags:create']({ athlete_id: athleteA, name: 'Phong độ tốt', color: 'purple' });
  assert.equal(restored.id, first.id);
  assert.equal(restored.color, 'purple');
  assert.equal(restored.is_active, true);
  const renamed = handlers['athleteTags:update']({ tag_id: first.id, name: 'Lập kỷ lục', color: 'yellow' });
  assert.equal(renamed.name, 'Lập kỷ lục');
  assert.equal(renamed.color, 'yellow');
  assert.equal(renamed.is_active, true);
  const responseTag = handlers['athleteTags:create']({ athlete_id: athleteA, name: 'Response archive', color: 'orange' });
  const archivedResponse = handlers['athleteTags:archive']({ tag_id: responseTag.id });
  assert.equal(archivedResponse.is_active, false);
  assert.equal(handlers['athleteTags:list']({ athlete_id: athleteA }).some((tag) => tag.id === responseTag.id), false);
  assert.equal(handlers['athleteTags:summary']({ athlete_id: athleteA }).some((tag) => tag.id === responseTag.id), false);
  const collision = handlers['athleteTags:create']({ athlete_id: athleteA, name: 'Tên đã tồn tại', color: 'red' });
  assert.throws(() => handlers['athleteTags:update']({ tag_id: first.id, name: collision.name, color: 'red' }), /đã tồn tại/);
  const trainingTag = handlers['athleteTags:create']({ athlete_id: athleteA, name: 'Tập luyện', color: 'teal' });
  handlers['selectionExamParticipants:update'](participantId, { score_payload: validPayload, tag_ids: [first.id] });
  handlers['sessionRecords:save']({ id: recordId, session_id: sessionId, athlete_id: athleteA, tag_ids: [trainingTag.id, first.id] });
  assert.deepEqual(handlers['selectionExams:getDetail'](examId).participants[0].tags.map((tag) => tag.id), [first.id]);
  assert.deepEqual(handlers['sessionRecords:listBySession'](sessionId)[0].tags.map((tag) => tag.id), [first.id, trainingTag.id]);
  const orphanExamId = Number(db.prepare("INSERT INTO selection_exams (name, exam_date) VALUES ('Orphan exam', '2099-01-01')").run().lastInsertRowid);
  const orphanParticipantId = Number(db.prepare("INSERT INTO selection_exam_participants (exam_id, athlete_id) VALUES (?, ?)").run(orphanExamId, athleteA).lastInsertRowid);
  const allHistory = handlers['athletes:evaluationHistory']({ athlete_id: athleteA });
  assert.deepEqual(allHistory.selection.map((item) => item.participant_id), [secondParticipantId, participantId, orphanParticipantId]);
  assert.equal(allHistory.selection.at(-1).content_name, '');
  assert.equal(allHistory.selection.at(-1).exam_id, orphanExamId);
  assert.equal(allHistory.training.some((item) => item.session_record_id === secondRecordId), true);
  assert.equal(allHistory.training.at(-1).session_record_id, recordId);
  assert.equal(allHistory.training.find((item) => item.session_date === '2099-02-02').session_record_id, secondRecordId);
  const filteredHistory = handlers['athletes:evaluationHistory']({ athlete_id: athleteA, tag_id: first.id });
  assert.deepEqual(filteredHistory.selection.map((item) => item.participant_id), [participantId]);
  const athleteProfile = handlers['athletes:profile'](athleteA);
  assert.deepEqual(
    athleteProfile.selectionExams.find((item) => item.exam_id === examId).tags.map((tag) => tag.id),
    [first.id],
  );
  assert.deepEqual(filteredHistory.training.map((item) => item.session_record_id), [recordId]);
  assert.deepEqual(filteredHistory.selection[0].tags.map((tag) => tag.id), [first.id]);
  assert.equal(filteredHistory.training[0].tags.some((tag) => tag.id === first.id), true);
  assert.throws(() => handlers['athletes:evaluationHistory']({ athlete_id: athleteA, tag_id: otherOwner.id }), /không thuộc VĐV/);
  const beforeAtomic = db.prepare('SELECT score_payload_json, note FROM selection_exam_participants WHERE id = ?').get(participantId);
  assert.throws(() => handlers['selectionExamParticipants:update'](participantId, { score_payload: changedPayload, pass_override: true, tag_ids: [trainingTag.id] }), /Lý do điều chỉnh là bắt buộc/);
  assert.deepEqual(handlers['selectionExams:getDetail'](examId).participants[0].tags.map((tag) => tag.id), [first.id]);
  assert.throws(() => handlers['selectionExamParticipants:update'](participantId, { score_payload: changedPayload, tag_ids: [otherOwner.id] }), /không thuộc/);
  assert.deepEqual(db.prepare('SELECT score_payload_json, note FROM selection_exam_participants WHERE id = ?').get(participantId), beforeAtomic);
  assert.throws(() => handlers['selectionExamParticipants:update'](participantId, { tag_ids: [first.id, first.id] }), /không được trùng/);
  assert.deepEqual(db.prepare('SELECT score_payload_json, note FROM selection_exam_participants WHERE id = ?').get(participantId), beforeAtomic);
  assert.throws(() => handlers['selectionExamParticipants:update'](participantId, {
    score_payload: changedPayload,
    tag_ids: Array.from({ length: 11 }, (_, i) => i + 1),
  }), /Tối đa 10/);
  assert.deepEqual(db.prepare('SELECT score_payload_json, note FROM selection_exam_participants WHERE id = ?').get(participantId), beforeAtomic);
  const archived = handlers['athleteTags:create']({ athlete_id: athleteA, name: 'Đã ẩn', color: 'orange' });
  assert.doesNotThrow(() => handlers['selectionExamParticipants:update'](participantId, { tag_ids: [first.id, archived.id] }));
  handlers['athleteTags:archive']({ tag_id: archived.id });
  const archivedTraining = handlers['athleteTags:create']({ athlete_id: athleteA, name: 'Đã ẩn tập', color: 'pink' });
  handlers['sessionRecords:save']({ id: recordId, session_id: sessionId, athlete_id: athleteA, tag_ids: [trainingTag.id, archivedTraining.id] });
  handlers['athleteTags:archive']({ tag_id: archivedTraining.id });
  const historyWithInactiveTag = handlers['athletes:evaluationHistory']({ athlete_id: athleteA, tag_id: archivedTraining.id });
  assert.deepEqual(historyWithInactiveTag.training.map((item) => item.session_record_id), [recordId]);
  assert.deepEqual(historyWithInactiveTag.training[0].tags.map((tag) => tag.id), [trainingTag.id, archivedTraining.id]);
  assert.equal(historyWithInactiveTag.training[0].tags.find((tag) => tag.id === archivedTraining.id).is_active, false);
  assert.doesNotThrow(() => handlers['sessionRecords:save']({ id: recordId, session_id: sessionId, athlete_id: athleteA, coach_comment: 'Giữ tag' }));
  assert.deepEqual(handlers['sessionRecords:listBySession'](sessionId).find((row) => row.id === recordId).tags.map((tag) => tag.id), [trainingTag.id, archivedTraining.id]);
  assert.doesNotThrow(() => handlers['selectionExamParticipants:update'](participantId, { note: 'Giữ tag' }));
  assert.doesNotThrow(() => handlers['sessionRecords:save']({ id: recordId, session_id: sessionId, athlete_id: athleteA, tag_ids: [trainingTag.id, archivedTraining.id] }));
  assert.throws(() => handlers['sessionRecords:save']({ id: recordId, session_id: sessionId, athlete_id: athleteA, tag_ids: [archived.id] }), /đã bị ẩn/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM selection_participant_tags WHERE participant_id = ?').get(participantId).n, 2);
  assert.doesNotThrow(() => handlers['selectionExamParticipants:update'](participantId, { tag_ids: [] }));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM selection_participant_tags WHERE participant_id = ?').get(participantId).n, 0);
  assert.throws(() => handlers['selectionExamParticipants:update'](participantId, { tag_ids: [archived.id] }), /đã bị ẩn/);
  handlers['selectionExamParticipants:update'](participantId, { tag_ids: [first.id] });
  assert.doesNotThrow(() => handlers['selectionExamParticipants:update'](participantId, { note: 'Giữ tag' }));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM selection_participant_tags WHERE participant_id = ?').get(participantId).n, 1);
  const participantB = Number(db.prepare('INSERT INTO selection_exam_participants (exam_id, athlete_id, score_payload_json) VALUES (?, ?, ?)').run(examId, athleteB, JSON.stringify(validPayload)).lastInsertRowid);
  assert.throws(() => handlers['selectionExamParticipants:update'](participantB, { tag_ids: [archived.id] }), /không thuộc VĐV/);
  db.prepare('INSERT INTO selection_participant_tags (participant_id, tag_id) VALUES (?, ?)').run(participantB, first.id);
  const secondRecordB = Number(db.prepare('INSERT INTO session_records (session_id, athlete_id, attendance_status, performance_score) VALUES (?, ?, \'present\', 70)').run(sessionId, athleteB).lastInsertRowid);
  db.prepare('INSERT INTO session_record_tags (session_record_id, tag_id) VALUES (?, ?)').run(secondRecordB, trainingTag.id);
  assert.equal(handlers['athleteTags:list']({ athlete_id: athleteA }).find((tag) => tag.id === first.id).usage_count, 1);
  assert.equal(handlers['athleteTags:list']({ athlete_id: athleteA }).find((tag) => tag.id === trainingTag.id).usage_count, 1);
  const summary = handlers['athleteTags:summary']({ athlete_id: athleteA });
  assert.equal(summary.length, 2);
  assert.equal(summary.find((tag) => tag.id === first.id).selection_usage_count, 1);
  assert.equal(summary.find((tag) => tag.id === first.id).training_usage_count, 0);
  assert.equal(summary.find((tag) => tag.id === trainingTag.id).selection_usage_count, 0);
  assert.equal(summary.find((tag) => tag.id === trainingTag.id).training_usage_count, 1);
  assert.deepEqual(handlers['athleteTags:summary']({ athlete_id: athleteA, tag_id: first.id }).map((tag) => tag.id), [first.id]);
  assert.deepEqual(handlers['athleteTags:summary']({ athlete_id: athleteA, tag_id: first.id }).map((tag) => tag.training_usage_count), [0]);
  assert.deepEqual(handlers['athleteTags:summary']({ athlete_id: athleteA, tag_id: trainingTag.id }).map((tag) => tag.selection_usage_count), [0]);
  assert.throws(() => handlers['athleteTags:summary']({ athlete_id: athleteA, tag_id: otherOwner.id }), /không thuộc/);
  db.close();

  console.log('athlete tags check: PASS');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
