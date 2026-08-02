# Athlete Evaluation Tags Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cho phép HLV gắn tag màu theo từng lần thi tuyển và đánh giá huấn luyện, rồi tổng hợp và quản lý toàn bộ lịch sử tag trên hồ sơ VĐV.

**Architecture:** Dùng `athlete_tags` làm danh mục riêng cho từng VĐV và hai bảng nối có foreign key tới hai loại đánh giá. Mọi business rule nằm trong shared handlers dùng chung Electron/browser; renderer dùng một tag-input component và một modal quản lý. Một script Node `assert` chạy schema, helper và handler trên SQLite in-memory để giữ transaction, ownership và summary đúng mà không thêm test framework.

**Tech Stack:** TypeScript, React 18, Electron, SQLite (`better-sqlite3`/`node:sqlite`), browser `sql.js`, TanStack Query, esbuild, Node `assert`.

## Global Constraints

- Không thêm dependency hoặc test framework.
- Tag thuộc riêng từng VĐV; cùng tên có thể tồn tại cho VĐV khác.
- Tên normalize theo `NFC → trim Unicode → gộp whitespace Unicode thành một space → toLocaleLowerCase('vi-VN')`.
- Tên dài 1–40 Unicode code point; dùng `Array.from(name).length` ở renderer/backend.
- Mỗi đánh giá tối đa 10 tag ID nguyên dương, duy nhất.
- Màu chỉ gồm `red`, `orange`, `yellow`, `green`, `blue`, `purple`, `pink`, `teal`.
- Space và dấu phẩy là ký tự thường; Enter chọn tag hoặc mở popover tạo; Enter trong IME composition không tạo.
- Đổi tên/màu áp dụng toàn lịch sử. Archive chỉ đặt `is_active = 0`, giữ liên kết lịch sử.
- Tag inactive vẫn hiện trong lịch sử cũ nhưng không được gắn mới, gợi ý hoặc hiện trong summary.
- Lưu điểm thi, attendance, note, pass override và tag phải nguyên tử trong một transaction.
- Lưu toàn bộ đánh giá huấn luyện phải nguyên tử trong một batch transaction.
- `tag_ids` bị thiếu giữ liên kết hiện tại; `tag_ids: []` xóa toàn bộ liên kết của đánh giá đó.
- Backend lấy `athlete_id` tin cậy từ record DB; không tin owner ID do renderer gửi.
- Summary dùng ngày nghiệp vụ `selection_exams.exam_date` và `sessions.session_date`, không dùng thời điểm tạo liên kết.
- Mọi response đánh giá luôn trả `tags: []` khi không có tag.
- Browser và Electron dùng cùng `SCHEMA_DDL`, handlers và TypeScript contract.
- Mọi transaction dùng `DbLike.transaction`; Electron dùng `better-sqlite3`, browser dùng adapter `makeDbLike` tại `src/renderer/src/browser-mock.ts:90-143`. Không mở transaction lồng nhau; helper ghi dữ liệu nhận transaction hiện hành qua cùng `db`.
- Tag inactive chỉ bị từ chối khi gắn mới. Nếu tag inactive đã liên kết với chính evaluation đang sửa, payload được phép giữ tag đó; bỏ rồi lưu sẽ xóa liên kết và không thể chọn lại.
- Không xóa hoặc đổi semantics caller hiện có khi caller không gửi field tag.

---

### Task 1: Add tag schema, pure rules, contracts, and runnable check

**Files:**
- Create: `src/shared/athlete-tags.ts`
- Create: `scripts/check-athlete-tags.mjs`
- Modify: `src/shared/ddl.ts`
- Modify: `src/shared/api-types.ts`
- Modify: `src/renderer/src/lib/types.ts`
- Modify: `package.json`

**Interfaces:**
- Produces: `AthleteTagColor`, `ATHLETE_TAG_COLORS`, `normalizeAthleteTagName(raw)`, `validateAthleteTagName(raw)`, `validateAthleteTagColor(raw)`, `validateTagIds(raw)`.
- Produces: `AthleteTag`, `EvaluationTag`, `AthleteTagSummary`, `TaggedSelectionHistoryItem`, `TaggedTrainingHistoryItem` contracts.
- Produces: tables `athlete_tags`, `selection_participant_tags`, `session_record_tags` and required indexes.
- Produces: `npm run check:athlete-tags` runnable check extended by later tasks.

- [ ] **Step 1: Create failing foundation assertions**

Create `scripts/check-athlete-tags.mjs` using temp esbuild bundles and `DatabaseSync(':memory:')`, matching `scripts/check-coach-athlete-analytics.mjs`. Initial assertions:

```js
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
  db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '%tag%' ORDER BY name").all().map((row) => row.name),
  ['athlete_tags', 'selection_participant_tags', 'session_record_tags'],
);
const ddlAthleteId = Number(db.prepare("INSERT INTO athletes (full_name, gender, status) VALUES ('DDL tag athlete', 'male', 'active')").run().lastInsertRowid);
assert.throws(() => db.prepare("INSERT INTO athlete_tags (athlete_id, name, normalized_name, color) VALUES (?, 'x', 'x', 'black')").run(ddlAthleteId), /CHECK constraint failed/);
```

Add package script:

```json
"check:athlete-tags": "node scripts/check-athlete-tags.mjs"
```

- [ ] **Step 2: Run check and verify expected failure**

Run: `npm run check:athlete-tags`

Expected: FAIL because `src/shared/athlete-tags.ts` or tag tables do not exist.

- [ ] **Step 3: Add minimal pure tag module**

Create `src/shared/athlete-tags.ts`:

```ts
export const ATHLETE_TAG_COLORS = [
  'red', 'orange', 'yellow', 'green',
  'blue', 'purple', 'pink', 'teal',
] as const;

export type AthleteTagColor = (typeof ATHLETE_TAG_COLORS)[number];

export function normalizeAthleteTagName(raw: unknown) {
  if (typeof raw !== 'string') throw new Error('Tên tag không hợp lệ');
  const name = raw.normalize('NFC').trim().replace(/\s+/gu, ' ');
  return { name, normalized_name: name.toLocaleLowerCase('vi-VN') };
}

export function validateAthleteTagName(raw: unknown): string {
  const { name } = normalizeAthleteTagName(raw);
  const length = Array.from(name).length;
  if (length < 1 || length > 40) throw new Error('Tên tag phải có từ 1 đến 40 ký tự');
  return name;
}

export function validateAthleteTagColor(raw: unknown): AthleteTagColor {
  if (!ATHLETE_TAG_COLORS.includes(raw as AthleteTagColor)) throw new Error('Màu tag không hợp lệ');
  return raw as AthleteTagColor;
}

export function validateTagIds(raw: unknown): number[] {
  if (!Array.isArray(raw)) throw new Error('Danh sách tag không hợp lệ');
  if (raw.length > 10) throw new Error('Tối đa 10 tag cho mỗi đánh giá');
  const ids = raw.map((id) => {
    if (!Number.isInteger(id) || id <= 0) throw new Error('ID tag không hợp lệ');
    return id as number;
  });
  if (new Set(ids).size !== ids.length) throw new Error('Tag không được trùng');
  return ids;
}
```

- [ ] **Step 4: Add idempotent DDL**

Add tables after their parent tables exist in `SCHEMA_DDL` and indexes with current index block:

```sql
CREATE TABLE IF NOT EXISTS athlete_tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  color TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  UNIQUE (athlete_id, normalized_name),
  CHECK (length(name) BETWEEN 1 AND 40),
  CHECK (color IN ('red','orange','yellow','green','blue','purple','pink','teal')),
  CHECK (is_active IN (0, 1))
);
CREATE TABLE IF NOT EXISTS selection_participant_tags (
  participant_id INTEGER NOT NULL REFERENCES selection_exam_participants(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES athlete_tags(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY (participant_id, tag_id)
);
CREATE TABLE IF NOT EXISTS session_record_tags (
  session_record_id INTEGER NOT NULL REFERENCES session_records(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES athlete_tags(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY (session_record_id, tag_id)
);
CREATE INDEX IF NOT EXISTS idx_athlete_tags_athlete ON athlete_tags(athlete_id);
CREATE INDEX IF NOT EXISTS idx_selection_participant_tags_tag ON selection_participant_tags(tag_id);
CREATE INDEX IF NOT EXISTS idx_session_record_tags_tag ON session_record_tags(tag_id);
```

- [ ] **Step 5: Add contracts and empty tag arrays**

Export exact contracts from shared API types and mirror renderer types:

```ts
export interface EvaluationTag {
  id: number;
  name: string;
  color: AthleteTagColor;
  is_active: boolean;
}
export interface AthleteTag extends EvaluationTag {
  athlete_id: number;
  usage_count: number;
  last_used_at: string | null;
}
export interface AthleteTagSummary {
  id: number;
  name: string;
  color: AthleteTagColor;
  usage_count: number;
  selection_usage_count: number;
  training_usage_count: number;
  last_used_at: string | null;
}
```

Add `tags: EvaluationTag[]` to session-record and selection-participant detail rows. Define history item interfaces exactly as spec. Import `AthleteTagColor` from shared module where build boundaries permit; mirror union in renderer only if existing renderer/shared import rules require it.

- [ ] **Step 6: Run foundation checks**

Run:

```bash
npm run check:athlete-tags
npm run typecheck
git diff --check
```

Expected: all PASS; script prints `athlete tags check: PASS`.

- [ ] **Step 7: Commit foundation**

```bash
git add package.json scripts/check-athlete-tags.mjs src/shared/athlete-tags.ts src/shared/ddl.ts src/shared/api-types.ts src/renderer/src/lib/types.ts
git commit -m "feat(tags): add athlete tag schema and contracts

Co-Authored-By: Claude <noreply@anthropic.com>"
```

---

### Task 2: Add tag CRUD, loading, ownership validation, and summary

**Files:**
- Modify: `src/shared/handlers.ts`
- Modify: `src/shared/api-types.ts`
- Modify: `scripts/check-athlete-tags.mjs`

**Interfaces:**
- Consumes: Task 1 validators and tables.
- Add shared IPC payload interfaces in `src/shared/api-types.ts`: `AthleteTagsListInput`, `AthleteTagCreateInput`, `AthleteTagUpdateInput`, `AthleteTagArchiveInput`, `AthleteTagSummaryInput`, `SelectionParticipantUpdateInput` with `tag_ids?: number[]`, and `SessionRecordSaveInput` with `tag_ids?: number[]`. Renderer and handlers use these exact snake_case fields.
- Produces: `athleteTags:list({ athlete_id, include_inactive? })`, `athleteTags:create({ athlete_id, name, color })`, `athleteTags:update({ tag_id, name, color })`, `athleteTags:archive({ tag_id })`, `athleteTags:summary({ athlete_id, tag_id? })`.
- Produces: internal `assertAttachableOwnedTagIds(athleteId, requestedIds, currentLinkedIds)`, `replaceSelectionParticipantTags`, `replaceSessionRecordTags`, and bulk tag loaders.
- Produces: `tags` arrays from `selectionExams:getDetail` and `sessionRecords:listBySession`.

- [ ] **Step 1: Extend check with failing CRUD and summary assertions**

Before these assertions, define and call this deterministic fixture helper in `scripts/check-athlete-tags.mjs`; every later handler test resets to a new in-memory DB or calls this helper with fresh IDs:

```js
function seedAthleteTagFixtures(db, handlers) {
  const athleteA = Number(db.prepare("INSERT INTO athletes (full_name, gender, status, skill_group) VALUES ('Tag A', 'male', 'active', 'group_1')").run().lastInsertRowid);
  const athleteB = Number(db.prepare("INSERT INTO athletes (full_name, gender, status, skill_group) VALUES ('Tag B', 'male', 'active', 'group_1')").run().lastInsertRowid);
  const season = handlers['selectionSeasons:create']({ gender: 'male', year: 2099 });
  const competition = db.prepare('SELECT id FROM selection_competitions WHERE season_id = ?').get(season.id);
  const content = handlers['selectionContents:create']({ competition_id: competition.id, name: 'Tag content', scoring_template: 'APM', config_json: JSON.stringify({ series_count: 4, max_series_score: 90, pass_threshold: 300 }) });
  const exam = handlers['selectionExams:createForContent']({ content_id: content.id, exam_date: '2099-02-01', athlete_ids: [athleteA] });
  const participantId = exam.participants[0].id;
  const validPayload = { trial: { target_image: null }, series: [{ score: 90 }, { score: 90 }, { score: 90 }, { score: 10 }] };
  handlers['selectionExamParticipants:update'](participantId, { score_payload: validPayload });
  const disciplineId = Number(db.prepare("INSERT INTO disciplines (name, max_score, is_active) VALUES ('Tag discipline', 100, 1)").run().lastInsertRowid);
  const sessionId = Number(db.prepare("INSERT INTO sessions (discipline_id, session_date) VALUES (?, '2099-02-02')").run(disciplineId).lastInsertRowid);
  const record = handlers['sessionRecords:save']({ session_id: sessionId, athlete_id: athleteA, attendance_status: 'present', performance_score: 80, coach_comment: 'Trước tag' });
  return { athleteA, athleteB, examId: exam.exam.id, participantId, sessionId, recordId: record.id, validPayload, changedPayload: { trial: { target_image: null }, series: [{ score: 80 }, { score: 80 }, { score: 80 }, { score: 10 }] } };
}
```

After creating two athletes and minimum selection/session fixtures, assert:

```js
const fixture = seedAthleteTagFixtures(db, handlers);
const { athleteA, athleteB, examId, participantId, sessionId, recordId, validPayload, changedPayload } = fixture;
const first = handlers['athleteTags:create']({ athlete_id: athleteA, name: ' Phong  độ tốt ', color: 'green' });
const same = handlers['athleteTags:create']({ athlete_id: athleteA, name: 'phong độ tốt', color: 'red' });
assert.equal(same.id, first.id);
assert.equal(same.color, 'green');
// Two sequential calls cover deterministic conflict semantics. SQLite serializes writes;
// INSERT ... ON CONFLICT DO NOTHING prevents UNIQUE leakage after either writer wins.
assert.doesNotThrow(() => handlers['athleteTags:create']({ athlete_id: athleteA, name: 'PHONG ĐỘ TỐT', color: 'pink' }));
const otherOwner = handlers['athleteTags:create']({ athlete_id: athleteB, name: 'Phong độ tốt', color: 'blue' });
assert.notEqual(otherOwner.id, first.id);

handlers['athleteTags:archive']({ tag_id: first.id });
assert.equal(handlers['athleteTags:list']({ athlete_id: athleteA }).length, 0);
const restored = handlers['athleteTags:create']({ athlete_id: athleteA, name: 'Phong độ tốt', color: 'purple' });
assert.equal(restored.id, first.id);
assert.equal(restored.color, 'purple');
assert.equal(restored.is_active, true);

const renamed = handlers['athleteTags:update']({ tag_id: first.id, name: 'Lập kỷ lục', color: 'yellow' });
assert.equal(renamed.name, 'Lập kỷ lục');
assert.equal(renamed.color, 'yellow');
assert.throws(() => handlers['athleteTags:update']({ tag_id: first.id, name: 'Tên đã tồn tại', color: 'red' }), /đã tồn tại/);
```

Insert links directly for this task's summary test, then assert counts, active filtering, `last_used_at`, stable order, and historical inactive tags still load.

- [ ] **Step 2: Run focused check and verify failure**

Run: `npm run check:athlete-tags`

Expected: FAIL with missing `athleteTags:create` handler.

- [ ] **Step 3: Add shared handler helpers**

Inside `createHandlers`, add exact helper:

```ts
const assertAttachableOwnedTagIds = (
  athleteId: number,
  raw: unknown,
  currentLinkedIds: number[],
) => {
  const ids = validateTagIds(raw);
  if (!ids.length) return ids;
  const rows = db.prepare(`SELECT id, athlete_id, is_active FROM athlete_tags WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids) as Array<{ id: number; athlete_id: number; is_active: number }>;
  const byId = new Map(rows.map((row) => [row.id, row]));
  const current = new Set(currentLinkedIds);
  for (const id of ids) {
    const row = byId.get(id);
    if (!row || row.athlete_id !== athleteId) throw new Error('Tag không thuộc VĐV');
    if (!row.is_active && !current.has(id)) throw new Error('Tag đã bị ẩn');
  }
  return ids;
};
```

Add replace helpers that delete then insert inside caller transaction. Active owned IDs are allowed. Inactive owned IDs are allowed only when already present in `currentLinkedIds` for this same evaluation; this lets old evaluations preserve archived tags. Inactive IDs not currently linked are rejected. Add bulk loaders keyed by participant/session-record ID; never run one query per row. Loader must include inactive tags and assign `[]` for missing IDs.

- [ ] **Step 4: Add five tag handlers**

Implement exact payloads and semantics from spec:

- `list({ athlete_id, include_inactive? })`: validate positive athlete ID, aggregate both usage sources and business dates, order recent then ID.
- `create({ athlete_id, name, color })`: transaction; `INSERT ... ON CONFLICT DO NOTHING`; read by normalized key; active duplicate returns existing unchanged; inactive duplicate updates display name/color and reactivates.
- `update({ tag_id, name, color })`: collision query excludes current ID; update name, normalized name, color, timestamp together.
- `archive({ tag_id })`: idempotent update only, no junction deletion.
- `summary({ athlete_id, tag_id? })`: validate optional tag ownership; apply `tag_id` predicate inside both selection and training aggregate queries; return only matching active-used summary row in array form or `[]` when active but unused. Without `tag_id`, return all active-used tags. Union two source aggregates; `usage_count = selection_usage_count + training_usage_count`; sort `last_used_at DESC, id ASC`.

Keep SQL date aliases as ISO `YYYY-MM-DD` strings.

- [ ] **Step 5: Attach tags to existing read handlers**

After current participant/session queries, call bulk loaders and return:

```ts
return rows.map((row) => ({
  ...row,
  tags: tagsBySourceId.get(row.id) ?? [],
}));
```

Use actual participant/source ID field names in each response. Do not filter inactive tags in history reads.

- [ ] **Step 6: Run checks**

```bash
npm run check:athlete-tags
npm run typecheck
git diff --check
```

Expected: CRUD, reactivation, summary and tag-loading assertions PASS.

- [ ] **Step 7: Commit handlers**

```bash
git add src/shared/handlers.ts src/shared/api-types.ts scripts/check-athlete-tags.mjs
git commit -m "feat(tags): add tag CRUD and ownership validation

Co-Authored-By: Claude <noreply@anthropic.com>"
```

---

### Task 3: Save selection fields and tags atomically

**Files:**
- Modify: `src/shared/handlers.ts`
- Modify: `src/shared/api-types.ts`
- Modify: `scripts/check-athlete-tags.mjs`

**Interfaces:**
- Consumes: `assertAttachableOwnedTagIds`, participant tag replace/load helpers.
- Changes: `selectionExamParticipants:update(participantId, payload)` accepts `tag_ids?: number[]`.
- Guarantees: all present attendance, note, score, pass override and tag fields commit or rollback together.

- [ ] **Step 1: Add failing transaction assertions**

Create active owned tag, foreign tag and archived tag. Assert:

```js
handlers['selectionExamParticipants:update'](participantId, {
  score_payload: validPayload,
  note: 'Phong độ ổn định',
  tag_ids: [ownedTag.id],
});
assert.deepEqual(
  handlers['selectionExams:getDetail'](examId).participants[0].tags.map((tag) => tag.id),
  [ownedTag.id],
);

const before = db.prepare('SELECT score_payload_json, note FROM selection_exam_participants WHERE id = ?').get(participantId);
assert.throws(() => handlers['selectionExamParticipants:update'](participantId, {
  score_payload: changedPayload,
  note: 'Không được lưu',
  tag_ids: [foreignTag.id],
}), /không thuộc VĐV/);
assert.deepEqual(
  db.prepare('SELECT score_payload_json, note FROM selection_exam_participants WHERE id = ?').get(participantId),
  before,
);
assert.throws(() => handlers['selectionExamParticipants:update'](participantId, { tag_ids: [ownedTag.id, ownedTag.id] }), /không được trùng/);
handlers['athleteTags:archive']({ tag_id: ownedTag.id });
assert.doesNotThrow(() => handlers['selectionExamParticipants:update'](participantId, {
  note: 'Giữ tag đã ẩn',
  tag_ids: [ownedTag.id],
}));
assert.throws(() => handlers['selectionExamParticipants:update'](otherParticipantId, {
  tag_ids: [ownedTag.id],
}), /đã bị ẩn/);
handlers['selectionExamParticipants:update'](participantId, { note: 'Giữ tag' });
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM selection_participant_tags WHERE participant_id = ?').get(participantId).n, 1);
handlers['selectionExamParticipants:update'](participantId, { tag_ids: [] });
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM selection_participant_tags WHERE participant_id = ?').get(participantId).n, 0);
```

Also assert archived tag rejects and 11 IDs reject before any write.

- [ ] **Step 2: Run check and verify rollback test fails**

Run: `npm run check:athlete-tags`

Expected: FAIL because update ignores `tag_ids` or partial writes survive.

- [ ] **Step 3: Refactor participant update into one transaction**

Read participant and trusted `athlete_id` before writes. Validate every present payload field and tag ownership. Move current attendance/note updates and score/pass logic into one `db.transaction(() => { ... })()` call. Replace tag links only when `Object.prototype.hasOwnProperty.call(payload, 'tag_ids')`.

Ranking rule:

```ts
const affectsRanking =
  'attendance_status' in payload ||
  'score_payload' in payload ||
  'pass_override' in payload;
```

Recalculate rank inside same transaction only when needed. Return fresh row with `tags` after commit. Make current `saveParticipantScore` transaction-aware or fold it into transaction; no nested separately committing mutation.

- [ ] **Step 4: Run selection transaction checks**

```bash
npm run check:athlete-tags
npm run typecheck
git diff --check
```

Expected: invalid tags roll back score/note; omitted/empty `tag_ids` semantics PASS.

- [ ] **Step 5: Commit selection transaction**

```bash
git add src/shared/handlers.ts scripts/check-athlete-tags.mjs
git commit -m "feat(tags): atomically save selection tags with scores

Co-Authored-By: Claude <noreply@anthropic.com>"
```

---

### Task 4: Save training evaluation batch atomically

**Files:**
- Modify: `src/shared/handlers.ts`
- Modify: `src/shared/api-types.ts`
- Modify: `src/renderer/src/lib/types.ts`
- Modify: `scripts/check-athlete-tags.mjs`

**Interfaces:**
- Consumes: session-record tag ownership/replace/load helpers.
- Produces: `sessionRecords:saveBatch(payloads)`.
- Preserves: `sessionRecords:save(payload)` as one-record compatibility wrapper.

- [ ] **Step 1: Add failing batch assertions**

Create one session, two athletes, two owned tags, and existing records. Assert:

```js
handlers['sessionRecords:saveBatch']([
  { session_id: sessionId, athlete_id: athleteA, attendance_status: 'present', performance_score: 80, coach_comment: 'Tốt', tag_ids: [tagA.id] },
  { session_id: sessionId, athlete_id: athleteB, attendance_status: 'present', performance_score: 70, coach_comment: 'Ổn', tag_ids: [tagB.id] },
]);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM session_records WHERE session_id = ?').get(sessionId).n, 2);

const beforeA = db.prepare('SELECT performance_score, coach_comment FROM session_records WHERE session_id = ? AND athlete_id = ?').get(sessionId, athleteA);
assert.throws(() => handlers['sessionRecords:saveBatch']([
  { session_id: sessionId, athlete_id: athleteA, attendance_status: 'present', performance_score: 10, coach_comment: 'Rollback', tag_ids: [tagA.id] },
  { session_id: sessionId, athlete_id: athleteB, attendance_status: 'present', performance_score: 20, coach_comment: 'Sai tag', tag_ids: [tagA.id] },
]), /không thuộc VĐV/);
assert.deepEqual(db.prepare('SELECT performance_score, coach_comment FROM session_records WHERE session_id = ? AND athlete_id = ?').get(sessionId, athleteA), beforeA);
```

Also assert update-by-ID rejects mismatched `athlete_id` and `session_id`, while omitted `tag_ids` preserves existing links.

- [ ] **Step 2: Run check and verify missing batch handler failure**

Run: `npm run check:athlete-tags`

Expected: FAIL with missing `sessionRecords:saveBatch`.

- [ ] **Step 3: Extract validated record save helper**

Create exact internal contracts:

```ts
type ValidatedSessionRecord = {
  id: number | null;
  session_id: number;
  athlete_id: number;
  attendance_status: string;
  late_minutes: number | null;
  performance_score: number | null;
  score_detail_json: string | null;
  live_ammo: number | null;
  dry_fire: number | null;
  confirm_photo_path: string | null;
  coach_comment: string | null;
  tag_ids?: number[];
  existing_tag_ids: number[];
};

function validateSessionRecordPayload(raw: unknown): ValidatedSessionRecord;
function saveValidatedSessionRecord(
  tx: DbLike,
  payload: ValidatedSessionRecord,
): SessionRecordRow;
```

Before writes:

- Existing `id`: load DB record; reject supplied session/athlete IDs that differ; set trusted IDs from DB and load `existing_tag_ids` from DB.
- New record: validate session and athlete exist; set `existing_tag_ids: []`.
- Validate current attendance/score/comment/photo/ammo fields using current rules.
- If `tag_ids` is present, call `assertAttachableOwnedTagIds(trustedAthleteId, tag_ids, existing_tag_ids)`.

After validation, upsert record and replace links only when `tag_ids` exists. Call exact helper in both handlers:

```ts
h['sessionRecords:saveBatch'] = (raw: unknown) => {
  if (!Array.isArray(raw) || raw.length === 0) throw new Error('Danh sách đánh giá không hợp lệ');
  const payloads = raw.map(validateSessionRecordPayload);
  return db.transaction(() => payloads.map((payload) => saveValidatedSessionRecord(db, payload)))();
};
h['sessionRecords:save'] = (raw: unknown) => {
  const payload = validateSessionRecordPayload(raw);
  return db.transaction(() => saveValidatedSessionRecord(db, payload))();
};
```

`DbLike.transaction` is existing transaction adapter, not a direct `better-sqlite3` call; do not nest transactions.

- [ ] **Step 4: Add batch and compatibility handlers**

Use exact handlers defined in Step 3. Validate all payloads before first write in batch. `saveValidatedSessionRecord(db, payload)` performs no nested transaction. Return fresh records with `tags` arrays.

- [ ] **Step 5: Run batch checks**

```bash
npm run check:athlete-tags
npm run typecheck
git diff --check
```

Expected: two-record commit, whole-batch rollback, trusted-owner checks and preserve semantics PASS.

- [ ] **Step 6: Commit training backend**

```bash
git add src/shared/handlers.ts src/shared/api-types.ts src/renderer/src/lib/types.ts scripts/check-athlete-tags.mjs
git commit -m "feat(tags): atomically save training evaluation batch

Co-Authored-By: Claude <noreply@anthropic.com>"
```

---

### Task 5: Build reusable accessible tag input

**Files:**
- Create: `src/renderer/src/lib/athlete-tag-input.ts`
- Create: `src/renderer/src/components/AthleteTagInput.tsx`
- Modify: `scripts/check-athlete-tags.mjs`

**Interfaces:**
- Consumes: `AthleteTag`, `EvaluationTag`, `AthleteTagColor`, `athleteTags:list/create`.
- Produces: `AthleteTagInput` props `{ athleteId, value, onChange, disabled?, max?, error? }`.
- Produces: pure `rankAthleteTagSuggestions` and `resolveAthleteTagEnterAction` for deterministic tests.

- [ ] **Step 1: Add failing pure interaction assertions**

Bundle `src/renderer/src/lib/athlete-tag-input.ts` in check script and assert:

```js
assert.equal(resolveAthleteTagEnterAction({ isComposing: true, exactMatch: null, activeTag: null, input: 'Phong độ tốt' }).type, 'none');
assert.equal(resolveAthleteTagEnterAction({ isComposing: false, exactMatch: existing, activeTag: null, input: 'phong độ tốt' }).type, 'select');
assert.equal(resolveAthleteTagEnterAction({ isComposing: false, exactMatch: null, activeTag: existing, input: 'phong' }).type, 'select');
assert.equal(resolveAthleteTagEnterAction({ isComposing: false, exactMatch: null, activeTag: null, input: 'Phong độ tốt' }).type, 'create');
assert.equal(resolveAthleteTagEnterAction({ isComposing: false, exactMatch: null, activeTag: null, input: 'Phong độ, tốt' }).type, 'create');
assert.deepEqual(rankAthleteTagSuggestions(tags, 'phong').map((tag) => tag.id), expectedIds);
```

Space/comma assertions use full input strings and confirm action remains `create`, not token splitting.

- [ ] **Step 2: Run check and verify missing helper failure**

Run: `npm run check:athlete-tags`

Expected: FAIL because interaction helper module does not exist.

- [ ] **Step 3: Implement pure interaction helper**

Define discriminated result:

```ts
export type AthleteTagEnterAction =
  | { type: 'none' }
  | { type: 'select'; tag: AthleteTag }
  | { type: 'create'; name: string };
```

Ranking uses prefix bucket, contains bucket, descending nullable `last_used_at`, then ascending ID. Exact matching reuses Task 1 normalization.

- [ ] **Step 4: Implement `AthleteTagInput`**

Use existing `Input`, `Label`, `Button`, `cn` and `ipc`. Requirements:

- TanStack Query key `['athleteTags', 'list', athleteId]`.
- Keep selected chips visible while catalog loads.
- Exclude selected IDs from suggestions.
- Never activate first suggestion automatically.
- Input uses `role="combobox"`, `aria-expanded`, `aria-controls`, `aria-describedby`.
- Suggestions use `role="listbox"`; each option uses `role="option"` and `aria-selected`.
- Description text exactly `Nhấn Enter để tạo hoặc chọn tag`.
- Remove button label exactly `Bỏ tag ${tag.name}`.
- Empty Backspace does nothing.
- Escape closes list/popover and returns focus.
- Enter delegates to pure helper and checks `event.nativeEvent.isComposing`.
- Color popover shows eight named buttons; creation starts only after color click.
- Mutation errors keep input and popover open.
- Max 10 checked before select/create.
- Color map stores only token in DB; CSS map stays renderer-local.

- [ ] **Step 5: Run helper and type checks**

```bash
npm run check:athlete-tags
npm run typecheck
git diff --check
```

Expected: interaction assertions and typecheck PASS.

- [ ] **Step 6: Commit reusable input**

```bash
git add src/renderer/src/lib/athlete-tag-input.ts src/renderer/src/components/AthleteTagInput.tsx scripts/check-athlete-tags.mjs
git commit -m "feat(tags): add reusable athlete tag input

Co-Authored-By: Claude <noreply@anthropic.com>"
```

---

### Task 6: Integrate tags into selection scoring UI

**Files:**
- Modify: `src/renderer/src/pages/selection/SelectionExamDetailPage.tsx`
- Modify: `src/renderer/src/lib/types.ts`

**Interfaces:**
- Consumes: participant `tags`, `AthleteTagInput`, atomic `selectionExamParticipants:update`.
- Produces: score draft and tag draft saved in one IPC call.

- [ ] **Step 1: Add participant tag draft contract and verify type failure**

Add `tags: EvaluationTag[]` to local participant row type and `draftTags` state. Temporarily render:

```tsx
<AthleteTagInput
  athleteId={activeParticipant.athlete_id}
  value={draftTags}
  onChange={setDraftTags}
/>
```

Run: `npm run typecheck`

Expected: FAIL until imports, active participant field and save payload are wired correctly.

- [ ] **Step 2: Hydrate and preserve participant tag draft**

On participant open, copy `participant.tags ?? []` into `draftTags`. Keep draft when detail query refetches while current editor is dirty. Read-only state renders tag chips without mutation controls.

- [ ] **Step 3: Save score and tags together**

Extend existing score save payload:

```ts
await ipc('selectionExamParticipants:update', activeParticipant.id, {
  score_payload: payloadToSave,
  tag_ids: draftTags.map((tag) => tag.id),
});
```

Attendance-only mutation omits `tag_ids`. On success invalidate:

```ts
['selectionExams', 'detail', examId]
['athleteTags', 'list', activeParticipant.athlete_id]
['athleteTags', 'summary', activeParticipant.athlete_id]
['athletes', 'evaluationHistory', activeParticipant.athlete_id]
```

On failure keep `draftPayload`, `draftTags` and dirty state. If error says tag archived/inactive, refetch catalog without deleting draft.

- [ ] **Step 4: Run selection checks**

```bash
npm run typecheck
npm run check:athlete-tags
git diff --check
```

Expected: PASS.

- [ ] **Step 5: Commit selection UI**

```bash
git add src/renderer/src/pages/selection/SelectionExamDetailPage.tsx src/renderer/src/lib/types.ts
git commit -m "feat(tags): integrate tags into selection scoring

Co-Authored-By: Claude <noreply@anthropic.com>"
```

---

### Task 7: Integrate tags into training batch UI

**Files:**
- Modify: `src/renderer/src/components/SessionEvaluation.tsx`
- Modify: `src/renderer/src/pages/SessionDetailPage.tsx` only if callback typing requires it.

**Interfaces:**
- Consumes: record `tags`, `AthleteTagInput`, `sessionRecords:saveBatch`.
- Produces: one atomic batch call for current Save All action.

- [ ] **Step 1: Extend draft and verify type failure**

Add to `RecordDraft`:

```ts
tags: EvaluationTag[];
```

Hydrate from `record.tags ?? []`, add prop flow to `AthleteEvalCard`, and render input under coach comment. Run `npm run typecheck`; expected FAIL until every draft constructor and card prop supplies `tags`.

- [ ] **Step 2: Preserve dirty tag drafts**

When records refetch, merge server tags only into clean drafts. Keep local tags for dirty cards. Photo-only persistence omits `tag_ids` so backend preserves links.

- [ ] **Step 3: Replace save loop with one batch mutation**

Snapshot all drafts, then call once:

```ts
await ipc('sessionRecords:saveBatch', snapshots.map((draft) => ({
  id: draft.id,
  session_id: sessionId,
  athlete_id: draft.athlete_id,
  attendance_status: draft.attendance_status,
  performance_score: draft.performance_score,
  coach_comment: draft.coach_comment,
  tag_ids: draft.tags.map((tag) => tag.id),
  // preserve existing photo/ammo fields
})));
```

Do not mutate local IDs or clear dirty state before success. Any error keeps all snapshots and reports athlete-specific context from backend. Nếu lỗi chứa `đã bị ẩn`, invalidate/refetch `['athleteTags', 'list', athleteId]` cho mọi VĐV trong batch nhưng giữ nguyên tag draft để HLV bỏ tag hoặc thử lại. Disable tag editing for all cards while save runs. Success refetches records and invalidates list/summary/history for affected athlete IDs.

- [ ] **Step 4: Run training checks**

```bash
npm run typecheck
npm run check:athlete-tags
git diff --check
```

Expected: backend batch assertions and renderer typecheck PASS.

- [ ] **Step 5: Commit training UI**

```bash
git add src/renderer/src/components/SessionEvaluation.tsx src/renderer/src/pages/SessionDetailPage.tsx
git commit -m "feat(tags): integrate tags into training batch evaluation

Co-Authored-By: Claude <noreply@anthropic.com>"
```

---

### Task 8: Add SQL-filtered athlete evaluation history

**Files:**
- Modify: `src/shared/handlers.ts`
- Modify: `src/shared/api-types.ts`
- Modify: `scripts/check-athlete-tags.mjs`

**Interfaces:**
- Consumes: participant/session tag bulk loaders.
- Produces: `athletes:evaluationHistory({ athlete_id, tag_id? })` returning exact `TaggedSelectionHistoryItem[]` and `TaggedTrainingHistoryItem[]`.

- [ ] **Step 1: Add failing history handler assertions**

Use `seedAthleteTagFixtures` from Task 2. Extend fixture with a second exam participant and second session record for `athleteA`; return all IDs explicitly. Define:

```js
const taggedParticipantId = fixture.participantId;
const taggedRecordId = fixture.recordId;
const untaggedParticipantId = fixture.secondParticipantId;
const untaggedRecordId = fixture.secondRecordId;
```

Attach `tagA` only to tagged rows and assert:

```js
const allHistory = handlers['athletes:evaluationHistory']({ athlete_id: athleteA });
assert.equal(allHistory.selection.some((item) => item.participant_id === untaggedParticipantId), true);
assert.equal(allHistory.training.some((item) => item.session_record_id === untaggedRecordId), true);
const filtered = handlers['athletes:evaluationHistory']({ athlete_id: athleteA, tag_id: tagA.id });
assert.deepEqual(filtered.selection.map((item) => item.participant_id), [taggedParticipantId]);
assert.deepEqual(filtered.training.map((item) => item.session_record_id), [taggedRecordId]);
assert.deepEqual(filtered.selection[0].tags.map((tag) => tag.id), [tagA.id]);
assert.throws(() => handlers['athletes:evaluationHistory']({ athlete_id: athleteA, tag_id: foreignTag.id }), /không thuộc VĐV/);
```

Add same-day source rows and assert business date DESC then source ID DESC for each array.

- [ ] **Step 2: Run check and verify failure**

Run: `npm run check:athlete-tags`

Expected: FAIL with missing `athletes:evaluationHistory`.

- [ ] **Step 3: Implement history handler**

Validate athlete ID and optional tag ownership. Query selection and training separately. When `tag_id` exists, join corresponding junction table in SQL; never load all then filter in JS. Attach all historical tags, including inactive, through bulk loaders. Order each query by business date DESC then source ID DESC. Always return `{ selection: [], training: [] }`.

- [ ] **Step 4: Run backend history checks**

```bash
npm run check:athlete-tags
npm run typecheck
git diff --check
```

Expected: ownership, SQL filter, tag loading and stable order PASS.

- [ ] **Step 5: Commit backend history**

```bash
git add src/shared/handlers.ts src/shared/api-types.ts scripts/check-athlete-tags.mjs
git commit -m "feat(tags): add filtered athlete evaluation history

Co-Authored-By: Claude <noreply@anthropic.com>"
```

---

### Task 9: Add profile tag summary and management UI

**Files:**
- Create: `src/renderer/src/components/AthleteTagManageModal.tsx`
- Modify: `src/renderer/src/pages/AthleteDetailPage.tsx`
- Modify: `src/renderer/src/lib/types.ts`

**Interfaces:**
- Consumes: `athleteTags:summary/update/archive` and `athletes:evaluationHistory`.
- Produces: `Tag đánh giá` section, local tag filter, retry states, management modal.

- [ ] **Step 1: Build modal against exact contracts**

Create `AthleteTagManageModal` with props:

```ts
interface AthleteTagManageModalProps {
  open: boolean;
  athleteId: number;
  onClose: () => void;
}
```

Implement active-tag query, normalized client search, one editable row, eight-color popover, combined name/color update, and archive through `useAppDialog`. Mutation errors keep modal and draft open. Controls include tag name in accessible label. Success invalidates list, summary, all evaluation-history keys and athlete profile.

- [ ] **Step 2: Add summary and history queries**

In `AthleteDetailPage`:

```ts
const [tagFilterId, setTagFilterId] = useState<number | null>(null);
```

Use keys:

```ts
['athleteTags', 'summary', athleteId]
['athletes', 'evaluationHistory', athleteId, tagFilterId]
```

Summary state branches are independent from rest of profile:

- loading: tag section skeleton only;
- error: show message and `Thử lại` button calling `summaryQuery.refetch()`;
- empty: guidance text, no fake zeros;
- success: chips with color/name/counts/last date.

History error gets its own retry control and does not hide summary or other profile fields.

- [ ] **Step 3: Render filter and management behavior**

Click summary tag sets `tagFilterId`; `Xóa bộ lọc` resets it. Display backend-returned selection/training arrays; no renderer-side full-history filtering. Add **Quản lý tag** button and modal. Archive removes active list/summary but inactive chip remains when history response contains it.

- [ ] **Step 4: Run renderer checks**

```bash
npm run typecheck
npm run check:athlete-tags
git diff --check
```

Expected: PASS. During final smoke, summary error/retry and modal draft retention are mandatory UI checks; report `UNVERIFIED` if environment blocks interaction.

- [ ] **Step 5: Commit profile UI**

```bash
git add src/renderer/src/components/AthleteTagManageModal.tsx src/renderer/src/pages/AthleteDetailPage.tsx src/renderer/src/lib/types.ts
git commit -m "feat(tags): add athlete tag profile management

Co-Authored-By: Claude <noreply@anthropic.com>"
```

---

### Task 10: Verify browser persistence, full feature, and desktop smoke

**Files:**
- Modify: `src/renderer/src/lib/persistence-channels.ts`
- Modify: `scripts/check-browser-persistence.mjs`
- Modify: `scripts/check-athlete-tags.mjs` only for uncovered final assertions.

**Interfaces:**
- Consumes: all prior tasks.
- Produces: persisted `athleteTags:archive`; regression gates for all tag mutations.

- [ ] **Step 1: Add failing persistence assertions**

Add:

```js
assert.equal(isPersistedMutation('athleteTags:create'), true);
assert.equal(isPersistedMutation('athleteTags:update'), true);
assert.equal(isPersistedMutation('athleteTags:archive'), true);
assert.equal(isPersistedMutation('athleteTags:list'), false);
assert.equal(isPersistedMutation('athleteTags:summary'), false);
```

Run: `node scripts/check-browser-persistence.mjs`

Expected: FAIL only for `athleteTags:archive`.

- [ ] **Step 2: Add minimal archive persistence channel**

Add `'athleteTags:archive'` to explicit mutation channels. Do not add create/update because suffix detection already covers them.

- [ ] **Step 3: Complete final automated assertions**

Ensure `scripts/check-athlete-tags.mjs` covers every numbered item from spec, especially:

- DDL rerun and integrity.
- NFC, Unicode whitespace, lowercase, code-point limit.
- Eight colors.
- Concurrent-safe existing/reactivation semantics.
- Rename/recolor reflected in historical joins.
- Archive excluded from active list/summary but retained in history.
- Foreign/inactive/max/duplicate rejection.
- Atomic selection rollback.
- Atomic training batch rollback and trusted ID mismatch.
- Omitted `tag_ids` preservation.
- Summary source counts/business dates/order.
- SQL history filter for both sources.
- Enter/Space/comma/IME helper behavior.

Print only `athlete tags check: PASS` on success.

- [ ] **Step 4: Run full automated gate**

```bash
npm run check:athlete-tags
node scripts/check-browser-persistence.mjs
npm run typecheck
git diff --check
```

Expected: all PASS.

- [ ] **Step 5: Run Electron smoke**

Run `npm run dev:desktop`. Verify app builds and starts. If interactive UI is available, check:

1. Multi-word tag keeps Space and comma; Enter opens color popover.
2. IME Enter does not create prematurely.
3. Selection score and tags persist together after reload.
4. Training Save All persists comments and tags together.
5. Rename/recolor updates old history.
6. Archive removes active suggestion/summary but keeps old history chip.
7. Summary click filters both history sources; clear restores both.

If environment cannot interact with GUI, report build/start evidence and list visual checks as unverified. Do not claim visual PASS.

- [ ] **Step 6: Commit persistence checks**

```bash
git add src/renderer/src/lib/persistence-channels.ts scripts/check-browser-persistence.mjs scripts/check-athlete-tags.mjs
git commit -m "test(tags): verify athlete evaluation tags

Co-Authored-By: Claude <noreply@anthropic.com>"
```

- [ ] **Step 7: Request final whole-feature review**

Review commit range from plan start through HEAD for spec compliance, transaction correctness, data loss, ownership, accessibility and regression. Fix all Critical/Important findings, rerun full gate, and request scoped re-review before branch completion.

The final gate must report UI checks as `PASS` or `UNVERIFIED`; if GUI interaction is unavailable, do not claim feature complete until automated checks are green and the unverified list is explicitly reported.
