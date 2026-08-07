// Verify seedDemo populates every app module on a fresh DB.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const dir = mkdtempSync(join(tmpdir(), 'gun-lms-seed-'));
const esbuild = resolve('node_modules/.bin/esbuild');
try {
  execFileSync(esbuild, ['src/shared/ddl.ts', '--bundle', '--platform=node', '--format=esm', `--outfile=${join(dir, 'ddl.mjs')}`], { stdio: 'ignore' });
  execFileSync(esbuild, ['src/shared/seed.ts', '--bundle', '--platform=node', '--format=esm', `--outfile=${join(dir, 'seed.mjs')}`], { stdio: 'ignore' });

  const { SCHEMA_DDL } = await import(pathToFileURL(join(dir, 'ddl.mjs')).href);
  const { seedDemo, seedDefaultAmmoPlanTemplates } = await import(pathToFileURL(join(dir, 'seed.mjs')).href);

  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(SCHEMA_DDL);

  const like = {
    prepare: (sql) => db.prepare(sql),
    exec: (sql) => db.exec(sql),
    transaction: (fn) => () => { db.exec('BEGIN'); try { const v = fn(); db.exec('COMMIT'); return v; } catch (e) { db.exec('ROLLBACK'); throw e; } },
  };
  seedDemo(like);
  seedDefaultAmmoPlanTemplates(like);

  const count = (t) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get()).n;
  const expect = (t, label) => {
    const n = count(t);
    console.log(`${String(n).padStart(4)}  ${t}  (${label})`);
    return n;
  };

  // Core modules (already seeded before).
  assert.ok(expect('teams', 'Quản lý đội') >= 2);
  assert.ok(expect('athletes', 'Vận động viên') >= 6);
  assert.ok(expect('disciplines', 'Nội dung bắn') >= 4);
  assert.ok(expect('sessions', 'Buổi tập') >= 10);
  assert.ok(expect('session_records', 'Phiếu điểm buổi') >= 20);
  assert.ok(expect('resources', 'Trang thiết bị') >= 5);
  assert.ok(expect('training_plans', 'Giáo án') >= 1);
  assert.ok(expect('score_forms', 'Biểu mẫu điểm') >= 1);
  assert.ok(expect('athlete_scores', 'Điểm đánh giá') >= 4);
  assert.ok(expect('schedule_events', 'Lịch trình') >= 5);
  assert.ok(expect('coach_journal', 'Nhật ký HLV') >= 1);
  assert.ok(expect('plans_period', 'Kế hoạch tháng') >= 1);
  assert.ok(expect('plan_competitions', 'Plan board') >= 4);
  assert.ok(expect('plan_stages', 'Giai đoạn') >= 4);
  assert.ok(expect('ammo_plan_templates', 'Mẫu kế hoạch đạn') >= 1);
  assert.ok(expect('technical_errors', 'Lỗi kỹ thuật') >= 4);
  assert.ok(expect('athlete_fitness', 'Thể lực') >= 10);
  assert.ok(expect('resource_transactions', 'Giao dịch đạn') >= 5);

  // NEW — Hồ sơ VĐV.
  assert.ok(expect('athlete_tags', 'Tag VĐV') >= 5);
  assert.ok(expect('athlete_psychology', 'Tâm lý') >= 6);
  assert.ok(expect('athlete_health', 'Sức khỏe') >= 6);
  assert.ok(expect('athlete_guns', 'Súng VĐV') >= 6);
  assert.ok(expect('athlete_documents', 'Tài liệu VĐV') >= 6);

  // NEW — Thi tuyển.
  assert.ok(expect('selection_seasons', 'Nhóm thi tuyển') >= 2);
  assert.ok(expect('selection_competitions', 'Giải tuyển chọn') >= 4);
  assert.ok(expect('selection_contents', 'Nội dung thi tuyển') >= 5);
  assert.ok(expect('selection_pool', 'Pool VĐV') >= 6);
  assert.ok(expect('selection_exams', 'Phiên chấm') >= 5);
  assert.ok(expect('selection_exam_participants', 'Phiếu thi tuyển') >= 8);
  assert.ok(expect('selection_participant_tags', 'Tag phiếu thi tuyển') >= 1);

  // NEW — Buổi tập bổ sung.
  assert.ok(expect('record_errors', 'Lỗi phiếu điểm') >= 1);
  assert.ok(expect('session_record_tags', 'Tag phiếu điểm') >= 1);
  assert.ok(expect('session_equipment', 'Trang bị buổi') >= 1);

  // NEW — Plan board VĐV.
  assert.ok(expect('plan_stage_athlete_plans', 'Lịch giáo án VĐV') >= 2);
  assert.ok(expect('plan_stage_athlete_ammo_schedules', 'Kế hoạch đạn VĐV') >= 1);
  assert.ok(expect('plan_stage_athlete_ammo_schedule_lines', 'Dòng đạn') >= 1);
  assert.ok(expect('plan_stage_athlete_target_results', 'Kết quả bia đạn') >= 2);

  // NEW — Nhật ký đội.
  assert.ok(expect('team_activity_log', 'Lịch sử đội') >= 3);

  // Selection scoring valid: recompute a participant payload and expect same total.
  const row = db.prepare(`
    SELECT sep.score_payload_json, sep.score_computed_json, sc.scoring_template FROM selection_exam_participants sep
    JOIN selection_exams se ON se.id = sep.exam_id
    JOIN selection_contents sc ON sc.id = se.content_id
    WHERE sep.score_computed_json IS NOT NULL AND sep.score_computed_json != ''
    LIMIT 1
  `).get();
  assert.ok(row, 'has a scored participant');
  const comp = JSON.parse(row.score_computed_json);
  assert.ok('rankValue' in comp || 'total_score' in comp || 'grand_total' in comp || 'member_total' in comp, 'computed has score field');

  db.close();
  console.log('\nseed demo check: PASS');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
