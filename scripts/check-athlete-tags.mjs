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
    'src/shared/ddl.ts',
    '--bundle', '--platform=node', '--format=esm',
    `--outfile=${join(dir, 'ddl.mjs')}`,
  ], { stdio: 'ignore' });

  const [{ normalizeAthleteTagName, validateAthleteTagName, validateAthleteTagColor, validateTagIds }, { SCHEMA_DDL }] = await Promise.all([
    import(pathToFileURL(join(dir, 'athlete-tags.mjs')).href),
    import(pathToFileURL(join(dir, 'ddl.mjs')).href),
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
  db.close();

  console.log('athlete tags check: PASS');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
