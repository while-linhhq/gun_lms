# Coach Athlete Analytics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Biến trang Phân tích thành hồ sơ đánh giá từng VĐV, đối chiếu VĐV tương đồng, cảnh báo theo ngưỡng HLV cấu hình; bổ sung chỉ số thi tuyển vào Tổng quan và bảo đảm mọi chuỗi thời gian tăng dần.

**Architecture:** Giữ `createHandlers(db: DbLike)` làm data layer dùng chung Electron và browser mock. Tách chuẩn hóa điểm thi tuyển, trung vị, xu hướng và cảnh báo thành hàm thuần trong `src/shared`, rồi để handlers truy vấn SQLite và ghép response; renderer chỉ trình bày contract đã tính. `SCHEMA_DDL` tiếp tục là nguồn schema runtime duy nhất.

**Tech Stack:** TypeScript, SQLite (`better-sqlite3`/`sql.js`), React 18, TanStack Query, Recharts, Node `assert`, esbuild.

## Global Constraints

- Không thêm dependency.
- Nhóm so sánh dùng toàn hệ thống, cùng `athletes.skill_group`, `athletes.gender`, `selection_contents.id`; không lọc qua `team_members`.
- Chọn tối đa 5 VĐV đối chiếu; VĐV trọng tâm không tính vào giới hạn.
- Điểm thi tuyển so sánh bằng phần trăm chuẩn hóa; điểm thô chỉ hiển thị trong đúng nội dung.
- APM/SPP/STP dùng `total_score`; RFP dùng `grand_total`; điểm tối đa lấy từ config, không hard-code `600`.
- `pass_override` ưu tiên `computed.pass_effective`, rồi `computed.passed`.
- Tập luyện sắp `session_date ASC, session_id ASC`; thi tuyển sắp `exam_date ASC, exam_id ASC, participant_id ASC`.
- Thiếu dữ liệu trả `null` hoặc trạng thái trống, không đổi thành `0`.
- Cảnh báo tập luyện và thi tuyển tính riêng, không trộn hai chuỗi.
- Chỉ bảng cấu hình cảnh báo được persist; dữ liệu phân tích luôn tính từ nguồn.
- Cấu hình gồm đủ `group_1`, `group_2`, `group_3`, `unclassified`, lưu chung toàn hệ thống trong một transaction.
- Không tự đề xuất bài tập hoặc thay đổi kế hoạch.
- Electron và browser mock dùng cùng DDL, handlers và contract.

## File Structure

**Create:**

- `src/shared/selection-scoring/analytics.ts` — chuẩn hóa một lượt thi tuyển và tính điểm tối đa.
- `src/shared/athlete-analytics.ts` — contract, trung vị, xu hướng, validation và cảnh báo thuần.
- `src/renderer/src/components/analytics/AlertSettingsModal.tsx` — cấu hình cảnh báo bốn phân đẳng cấp.
- `scripts/check-coach-athlete-analytics.mjs` — runnable assert check cho logic và handlers.

**Modify:**

- `src/shared/ddl.ts` — bảng `analytics_alert_settings` và bốn dòng mặc định.
- `src/shared/handlers.ts` — pass override đúng và năm analytics handlers.
- `src/shared/selection-scoring/aggregate-results.ts` — aggregate tôn trọng override.
- `src/renderer/src/lib/types.ts` — renderer contracts.
- `src/renderer/src/lib/persistence-channels.ts` — persist mutation cấu hình trong browser.
- `src/renderer/src/browser-mock.ts` — migration/persistence parity nếu bootstrap hiện tại cần đánh dấu thay đổi.
- `src/renderer/src/pages/DashboardPage.tsx` — bốn chỉ số thi tuyển.
- `src/renderer/src/pages/AnalyticsPage.tsx` — hồ sơ VĐV, hai biểu đồ, đối chiếu và cảnh báo.
- `scripts/check-browser-persistence.mjs` — assertion mutation channel.
- `package.json` — script `check:coach-analytics`.

Không sửa Drizzle schema trong task này; runtime hiện tạo DB bằng `SCHEMA_DDL`, còn `src/main/db/schema.ts` không phải nguồn schema migration.

---

### Task 1: Chuẩn hóa điểm thi tuyển và quy tắc phân tích thuần

**Files:**
- Create: `src/shared/selection-scoring/analytics.ts`
- Create: `src/shared/athlete-analytics.ts`
- Create: `scripts/check-coach-athlete-analytics.mjs`
- Modify: `package.json:8-21`

**Interfaces:**
- Consumes: `computeScoreSheet`, `getTemplate`, `parseApmConfig`, `parseSppConfig`, `parseStpConfig`, `parseRfpConfig`.
- Produces:

```ts
export type AnalyticsSkillGroup = 'group_1' | 'group_2' | 'group_3' | 'unclassified';

export interface SelectionNormalizationRow {
  participant_id: number;
  exam_id: number;
  exam_name: string;
  exam_date: string;
  athlete_id: number;
  content_id: number;
  scoring_template: string;
  config_json: string | null;
  score_payload_json: string | null;
  score_computed_json: string | null;
  pass_override: number | null;
}

export interface NormalizedSelectionAttempt {
  participant_id: number;
  exam_id: number;
  exam_name: string;
  exam_date: string;
  athlete_id: number;
  content_id: number;
  template: 'APM' | 'SPP' | 'STP' | 'RFP';
  score: number;
  max_score: number;
  percentage: number;
  passed: boolean;
}

export function maxScoreForTemplate(
  templateId: string,
  configJson: string | null | undefined,
): number | null;

export function normalizeSelectionAttempt(
  row: SelectionNormalizationRow,
): NormalizedSelectionAttempt | null;

export interface AlertSettingsInput {
  skill_group: AnalyticsSkillGroup;
  decline_streak_count: number;
  below_group_median_percentage: number;
  attendance_threshold_percentage: number;
}

export interface AnalyticsAlert {
  code: 'training_decline' | 'selection_decline' | 'below_group_median' | 'low_attendance';
  message: string;
  actual: number | null;
  threshold: number | null;
  streak_count?: number;
}

export function median(values: number[]): number | null;
export function hasStrictDecline(values: number[], requiredCount: number): boolean;
export function validateAlertSettings(input: AlertSettingsInput): AlertSettingsInput;
export function buildAnalyticsAlerts(input: {
  training_scores: number[];
  selection_percentages: number[];
  average_percentage: number | null;
  group_median_percentage: number | null;
  attendance_rate: number | null;
  settings: AlertSettingsInput;
}): AnalyticsAlert[];
```

- [ ] **Step 1: Tạo check script thất bại trước implementation**

Bundle TypeScript shared modules bằng esbuild đã cài sẵn, import bundle và chạy assertions. Test fixtures phải bao phủ:

```js
assert.equal(maxScoreForTemplate('APM', JSON.stringify({
  series_count: 4,
  max_series_score: 90,
  pass_threshold: 300,
  time_limit_seconds: 4500,
})), 360);
assert.equal(maxScoreForTemplate('SPP', JSON.stringify({
  series_per_stage: 5,
  max_series_score: 40,
  pass_threshold: 300,
})), 400);
assert.equal(maxScoreForTemplate('STP', JSON.stringify({
  max_total: 480,
  pass_threshold: 400,
  series_per_phase: 4,
  max_series_score: 40,
})), 480);
assert.equal(maxScoreForTemplate('RFP', JSON.stringify({
  max_grand_total: 500,
  pass_threshold: 400,
})), 500);
assert.equal(maxScoreForTemplate('UNKNOWN', '{}'), null);

assert.equal(median([10, 20, 30]), 20);
assert.equal(median([10, 20, 30, 40]), 25);
assert.equal(median([]), null);
assert.equal(hasStrictDecline([90, 80, 70], 3), true);
assert.equal(hasStrictDecline([90, 80, 80], 3), false);
assert.equal(hasStrictDecline([90, 80], 3), false);
```

Dùng computed fallback để test bốn template, payload JSON lỗi, điểm 0, template lạ, config max tùy chỉnh và thứ tự pass:

```js
assert.equal(normalizeSelectionAttempt({
  ...apmBase,
  score_payload_json: '{bad',
  score_computed_json: JSON.stringify({ total_score: 270, passed: false, pass_effective: false }),
  pass_override: 1,
})?.passed, true);
assert.equal(normalizeSelectionAttempt({
  ...apmBase,
  score_payload_json: '{bad',
  score_computed_json: JSON.stringify({ total_score: 0, passed: false }),
}), null);
```

Cảnh báo exact boundary:

```js
const settings = {
  skill_group: 'group_1',
  decline_streak_count: 3,
  below_group_median_percentage: 10,
  attendance_threshold_percentage: 80,
};
assert.deepEqual(buildAnalyticsAlerts({
  training_scores: [90, 80, 70],
  selection_percentages: [95, 85, 75],
  average_percentage: 70,
  group_median_percentage: 80,
  attendance_rate: 79.9,
  settings,
}).map((a) => a.code), [
  'training_decline',
  'selection_decline',
  'below_group_median',
  'low_attendance',
]);
assert.equal(buildAnalyticsAlerts({
  training_scores: [],
  selection_percentages: [],
  average_percentage: null,
  group_median_percentage: null,
  attendance_rate: null,
  settings,
}).length, 0);
```

- [ ] **Step 2: Chạy check để xác nhận đỏ**

Run: `node scripts/check-coach-athlete-analytics.mjs`

Expected: FAIL vì modules chưa tồn tại.

- [ ] **Step 3: Implement chuẩn hóa tối thiểu**

Trong `selection-scoring/analytics.ts`:

1. Xác minh `getTemplate(templateId)` tồn tại.
2. Parse và tính lại `score_payload_json` trước bằng `computeScoreSheet`.
3. Nếu parse/tính lỗi, parse `score_computed_json`.
4. Lấy điểm bằng `template.rankValue(computed)`; bỏ nếu không hữu hạn hoặc `<= 0`.
5. Tính max đúng công thức trong Global Constraints; bỏ nếu không hữu hạn hoặc `<= 0`.
6. Resolve `passed`:

```ts
const passed = row.pass_override !== null
  ? row.pass_override === 1
  : typeof computed.pass_effective === 'boolean'
    ? computed.pass_effective
    : computed.passed === true;
```

7. Giữ `percentage = score / maxScore * 100` đủ precision; API handler mới làm tròn.

Trong `athlete-analytics.ts`:

- `median` sort bản sao số hữu hạn; odd lấy giữa, even lấy trung bình hai giữa.
- `hasStrictDecline` chỉ xét `requiredCount` giá trị cuối theo thứ tự cũ tới mới; mọi cặp phải `previous > next`; `requiredCount < 2` trả false.
- `validateAlertSettings` yêu cầu skill group hợp lệ, streak là integer `>= 2`, phần trăm hữu hạn trong `[0, 100]`.
- `buildAnalyticsAlerts` trả thứ tự cố định như assertion; điều kiện dưới nhóm dùng `median - average >= threshold`; chuyên cần dùng `< threshold`; median `null` thì không cảnh báo.

- [ ] **Step 4: Thêm npm script và chạy xanh**

Trong `package.json`:

```json
"check:coach-analytics": "node scripts/check-coach-athlete-analytics.mjs"
```

Run:

```bash
npm run check:coach-analytics
npm run typecheck
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/shared/selection-scoring/analytics.ts src/shared/athlete-analytics.ts scripts/check-coach-athlete-analytics.mjs package.json
git commit -m "feat(analytics): add athlete analysis rules"
```

---

### Task 2: Sửa pass override xuyên suốt kết quả thi tuyển

**Files:**
- Modify: `src/shared/handlers.ts:1188-1269,1519-1609,1796-1846`
- Modify: `src/shared/selection-scoring/aggregate-results.ts:57-71,151-164`
- Modify: `scripts/check-coach-athlete-analytics.mjs`

**Interfaces:**
- Consumes: `effectivePass` from `src/shared/selection-scoring/compute.ts` hoặc cùng thứ tự resolve đã chốt.
- Produces: `saveParticipantScore()` giữ override hiện tại nếu payload-only save; cập nhật override khi caller gửi; aggregate dùng pass hiệu lực.

- [ ] **Step 1: Thêm integration assertion đỏ**

Khởi tạo SQLite in-memory từ `SCHEMA_DDL`, tạo một nội dung APM, kỳ thi, VĐV và participant. Qua `createHandlers(dbLike)`:

```js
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

handlers['selectionExamParticipants:update'](participantId, {
  score_payload: validApmPayload,
});
row = db.prepare(`SELECT pass_override, pass_override_reason FROM selection_exam_participants WHERE id = ?`).get(participantId);
assert.equal(row.pass_override, 1);
assert.equal(row.pass_override_reason, 'HLV xác nhận đạt');
```

Test override non-null thiếu reason throw `Lý do điều chỉnh là bắt buộc`.

- [ ] **Step 2: Chạy đỏ**

Run: `npm run check:coach-analytics`

Expected: FAIL vì handler hiện clear `pass_override` và reason.

- [ ] **Step 3: Sửa `saveParticipantScore` tối thiểu**

Resolve state:

```ts
const nextOverride = passOverride?.pass_override !== undefined
  ? passOverride.pass_override
  : row.pass_override === null
    ? null
    : row.pass_override === 1;
const nextReason = nextOverride === null
  ? null
  : passOverride?.pass_override_reason !== undefined
    ? String(passOverride.pass_override_reason ?? '').trim()
    : row.pass_override_reason;
if (nextOverride !== null && !nextReason) {
  throw new Error('Lý do điều chỉnh là bắt buộc');
}
const passEffective = nextOverride ?? Boolean(computed.passed);
const computedOut = { ...computed, pass_effective: passEffective };
```

UPDATE phải ghi payload, computed, override integer/null, reason và timestamp; không hard-code `NULL`.

- [ ] **Step 4: Sửa aggregate và queries**

Mở rộng `RawParticipantResultRow`:

```ts
pass_override: number | null;
pass_override_reason: string | null;
```

Mọi SELECT gửi vào `aggregateContentResults` phải chọn hai cột trên. Resolve `passed` theo override, `pass_effective`, `passed`; không chỉ đọc `computed.passed`.

- [ ] **Step 5: Chạy xanh**

Run:

```bash
npm run check:coach-analytics
npm run typecheck
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/shared/handlers.ts src/shared/selection-scoring/aggregate-results.ts scripts/check-coach-athlete-analytics.mjs
git commit -m "fix(selection): preserve pass overrides"
```

---

### Task 3: Thêm schema và persistence cấu hình cảnh báo

**Files:**
- Modify: `src/shared/ddl.ts:310-471`
- Modify: `src/renderer/src/lib/persistence-channels.ts`
- Modify: `scripts/check-browser-persistence.mjs`
- Modify: `scripts/check-coach-athlete-analytics.mjs`

**Interfaces:**
- Consumes: `SCHEMA_DDL`, browser `isPersistedMutation`.
- Produces: bảng `analytics_alert_settings`, bốn default rows, persisted channel `analytics:alertSettings:update`.

- [ ] **Step 1: Thêm assertions đỏ**

Sau `db.exec(SCHEMA_DDL)`:

```js
const rows = db.prepare(`SELECT * FROM analytics_alert_settings ORDER BY skill_group`).all();
assert.equal(rows.length, 4);
assert.deepEqual(rows.map((r) => r.skill_group), [
  'group_1', 'group_2', 'group_3', 'unclassified',
]);
assert.equal(rows[0].decline_streak_count, 3);
assert.equal(rows[0].below_group_median_percentage, 10);
assert.equal(rows[0].attendance_threshold_percentage, 80);
```

Trong persistence check:

```js
assert.equal(isPersistedMutation('analytics:alertSettings:update'), true);
assert.equal(isPersistedMutation('analytics:alertSettings:get'), false);
```

- [ ] **Step 2: Chạy đỏ**

Run:

```bash
npm run check:coach-analytics
node scripts/check-browser-persistence.mjs
```

Expected: analytics check FAIL vì bảng thiếu; persistence check FAIL nếu channel chưa match đúng policy.

- [ ] **Step 3: Thêm DDL idempotent**

Trong `SCHEMA_DDL`:

```sql
CREATE TABLE IF NOT EXISTS analytics_alert_settings (
  skill_group TEXT PRIMARY KEY,
  decline_streak_count INTEGER NOT NULL DEFAULT 3,
  below_group_median_percentage REAL NOT NULL DEFAULT 10,
  attendance_threshold_percentage REAL NOT NULL DEFAULT 80,
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  CHECK (skill_group IN ('group_1', 'group_2', 'group_3', 'unclassified')),
  CHECK (decline_streak_count >= 2),
  CHECK (below_group_median_percentage BETWEEN 0 AND 100),
  CHECK (attendance_threshold_percentage BETWEEN 0 AND 100)
);
INSERT OR IGNORE INTO analytics_alert_settings
  (skill_group, decline_streak_count, below_group_median_percentage, attendance_threshold_percentage)
VALUES
  ('group_1', 3, 10, 80),
  ('group_2', 3, 10, 80),
  ('group_3', 3, 10, 80),
  ('unclassified', 3, 10, 80);
```

Không thêm migration riêng: Electron `runMigrations()` và browser bootstrap đều đã `db.exec(SCHEMA_DDL)`. `INSERT OR IGNORE` giữ cấu hình người dùng qua boot.

- [ ] **Step 4: Thêm mutation persistence**

Thêm explicit channel `analytics:alertSettings:update` vào `PERSISTED_MUTATION_CHANNELS`; không persist GET.

- [ ] **Step 5: Chạy xanh**

Run:

```bash
npm run check:coach-analytics
node scripts/check-browser-persistence.mjs
npm run typecheck
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/shared/ddl.ts src/renderer/src/lib/persistence-channels.ts scripts/check-browser-persistence.mjs scripts/check-coach-athlete-analytics.mjs
git commit -m "feat(analytics): persist alert settings"
```

---

### Task 4: Implement analytics handlers và contract

**Files:**
- Modify: `src/shared/handlers.ts:2600-2820`
- Modify: `src/renderer/src/lib/types.ts:452-550`
- Modify: `scripts/check-coach-athlete-analytics.mjs`

**Interfaces:**
- Consumes: Task 1 normalization/rules; Task 3 table.
- Produces five IPC channels:

```text
analytics:selectionDashboard
analytics:athleteOptions
analytics:athleteProfile
analytics:alertSettings:get
analytics:alertSettings:update
```

Renderer contracts:

```ts
export interface SelectionDashboardStats {
  scored_exam_count: number;
  scored_attempt_count: number;
  pass_rate: number | null;
  average_percentage: number | null;
}

export interface AnalyticsAthleteOption {
  id: number;
  full_name: string;
  gender: string | null;
  skill_group: 'group_1' | 'group_2' | 'group_3' | 'unclassified';
  avatar_path: string | null;
}

export interface AnalyticsContentOption {
  id: number;
  name: string;
  scoring_template: 'APM' | 'SPP' | 'STP' | 'RFP';
  valid_attempt_count: number;
}

export interface AthleteOptionsResponse {
  athlete: AnalyticsAthleteOption;
  contents: AnalyticsContentOption[];
  compare_athletes: AnalyticsAthleteOption[];
}

export interface TrainingTrendPoint {
  session_id: number;
  session_date: string;
  score: number;
}

export interface SelectionTrendPoint {
  participant_id: number;
  exam_id: number;
  exam_name: string;
  exam_date: string;
  score: number;
  max_score: number;
  percentage: number;
  passed: boolean;
}

export interface AthleteComparisonRow {
  athlete_id: number;
  full_name: string;
  average_percentage: number | null;
  latest_raw_score: number | null;
  latest_max_score: number | null;
  trend: 'up' | 'down' | 'flat' | 'none';
  attendance_rate: number | null;
  active_alert_count: number;
}

export interface AthleteAnalyticsProfile {
  athlete: AnalyticsAthleteOption;
  content: AnalyticsContentOption & {
    competition_name: string;
    legacy_event_id: number | null;
    discipline_id: number | null;
  };
  metrics: {
    average_percentage: number | null;
    latest_raw_score: number | null;
    latest_max_score: number | null;
    pass_rate: number | null;
    attendance_rate: number | null;
    active_alert_count: number;
  };
  training_trend: TrainingTrendPoint[];
  selection_trend: SelectionTrendPoint[];
  group_median_percentage: number | null;
  group_size: number;
  alerts: AnalyticsAlert[];
  comparisons: AthleteComparisonRow[];
  training_state: 'linked' | 'unlinked_content' | 'no_training_data';
}

export interface AnalyticsAlertSettings {
  skill_group: 'group_1' | 'group_2' | 'group_3' | 'unclassified';
  decline_streak_count: number;
  below_group_median_percentage: number;
  attendance_threshold_percentage: number;
  updated_at: string;
}
```

- [ ] **Step 1: Thêm handler integration fixtures và assertions đỏ**

Tạo fixtures:

- target male/group_1/content A;
- peer male/group_1/content A;
- wrong gender, wrong group, wrong content, inactive peer;
- hai attempts cùng ngày nhưng exam/participant IDs khác;
- hai session records cùng ngày nhưng session IDs khác;
- một participant chưa chấm và một JSON lỗi;
- config alert custom.

Assertions:

```js
const dashboard = handlers['analytics:selectionDashboard']();
assert.equal(dashboard.scored_attempt_count, validAttemptCount);
assert.equal(dashboard.scored_exam_count, distinctValidExamCount);
assert.equal(dashboard.pass_rate, expectedPassRate);

const options = handlers['analytics:athleteOptions'](targetId, contentId);
assert.deepEqual(options.compare_athletes.map((a) => a.id), [validPeerId]);

const profile = handlers['analytics:athleteProfile']({
  athlete_id: targetId,
  content_id: contentId,
  compare_athlete_ids: [validPeerId],
});
assert.deepEqual(profile.selection_trend.map((p) => [p.exam_date, p.exam_id, p.participant_id]), expectedSelectionOrder);
assert.deepEqual(profile.training_trend.map((p) => [p.session_date, p.session_id]), expectedTrainingOrder);
assert.equal(profile.group_size, 2);
assert.equal(profile.group_median_percentage, expectedMedian);
assert.equal(profile.comparisons[0].athlete_id, targetId);
assert.throws(() => handlers['analytics:athleteProfile']({
  athlete_id: targetId,
  content_id: contentId,
  compare_athlete_ids: [wrongGroupId],
}), /không đủ điều kiện đối chiếu/);
assert.throws(() => handlers['analytics:athleteProfile']({
  athlete_id: targetId,
  content_id: contentId,
  compare_athlete_ids: [1, 2, 3, 4, 5, 6],
}), /tối đa 5/);
```

Test settings update cần đúng bốn unique groups, invalid percentage/streak throw, valid update giữ sau GET.

- [ ] **Step 2: Chạy đỏ**

Run: `npm run check:coach-analytics`

Expected: FAIL vì channels chưa tồn tại.

- [ ] **Step 3: Implement normalized selection row loader**

Trong `createHandlers`, query shared projection:

```sql
SELECT sep.id AS participant_id, sep.exam_id, se.name AS exam_name,
  se.exam_date, sep.athlete_id, sep.pass_override,
  sep.score_payload_json, sep.score_computed_json,
  sc.id AS content_id, sc.name AS content_name,
  sc.scoring_template, sc.config_json, sc.legacy_event_id,
  ce.discipline_id, a.full_name, a.gender, a.skill_group,
  a.status, a.avatar_path, scomp.name AS competition_name
FROM selection_exam_participants sep
JOIN selection_exams se ON se.id = sep.exam_id
JOIN selection_contents sc ON sc.id = se.content_id
JOIN selection_competitions scomp ON scomp.id = sc.competition_id
JOIN athletes a ON a.id = sep.athlete_id
LEFT JOIN competition_events ce ON ce.id = sc.legacy_event_id
```

Normalize từng row bằng Task 1; bỏ row `null`.

- [ ] **Step 4: Implement dashboard/settings handlers**

- Dashboard: distinct valid exam IDs, valid attempts, pass rate và average percentage; làm tròn một chữ số ở response.
- Settings GET: trả bốn nhóm theo order cố định; nếu thiếu row, merge default trong memory, không mutate.
- Settings UPDATE: payload phải đúng 4 entries và mỗi group đúng một lần; validate từng entry; upsert cả bốn trong một `db.transaction`; trả GET result.

- [ ] **Step 5: Implement options/profile handlers**

`athleteOptions`:

- target phải tồn tại;
- contents chỉ gồm content target có normalized attempt;
- content truyền vào phải thuộc list đó;
- peer active, cùng group/gender, có normalized attempt trong exact content, bỏ target; sort Vietnamese name rồi ID.

`athleteProfile`:

- validate positive IDs, unique compare IDs, target không nằm trong compare, max 5;
- reject mọi peer sai điều kiện;
- selection sort exact order đã chốt;
- target/peer metrics dùng full history exact content;
- group median lấy một average percentage mỗi eligible active athlete; dưới 2 người trả `null`;
- trend `up/down/flat` so first và last percentage, dưới 2 điểm là `none`;
- training link qua `legacy_event_id -> competition_events.discipline_id`;
- training query:

```sql
SELECT s.id AS session_id, s.session_date, sr.performance_score AS score,
  sr.attendance_status
FROM session_records sr
JOIN sessions s ON s.id = sr.session_id
WHERE sr.athlete_id = ? AND s.discipline_id = ?
ORDER BY s.session_date ASC, s.id ASC, sr.id ASC
```

- chỉ score hữu hạn vào `training_trend`;
- attendance denominator: `present`, `late`, `absent`, `excused`; numerator: `present`, `late`; pending bỏ;
- không link trả `unlinked_content`; link nhưng không record trả `no_training_data`; có record trả `linked`;
- build alerts backend cho target và từng comparison; response percentages làm tròn một chữ số, rule dùng raw value.

- [ ] **Step 6: Chạy xanh**

Run:

```bash
npm run check:coach-analytics
npm run typecheck
git diff --check
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/shared/handlers.ts src/renderer/src/lib/types.ts scripts/check-coach-athlete-analytics.mjs
git commit -m "feat(analytics): add athlete profile handlers"
```

---

### Task 5: Bổ sung thi tuyển vào trang Tổng quan

**Files:**
- Modify: `src/renderer/src/pages/DashboardPage.tsx:142-507`

**Interfaces:**
- Consumes: `SelectionDashboardStats`, `analytics:selectionDashboard` from Task 4.
- Produces: khu vực Thi tuyển với bốn cards; lỗi query không làm mất dashboard hiện tại.

- [ ] **Step 1: Thêm handler smoke assertion trước UI**

Trong shared check, khóa shape:

```js
assert.deepEqual(Object.keys(handlers['analytics:selectionDashboard']()).sort(), [
  'average_percentage',
  'pass_rate',
  'scored_attempt_count',
  'scored_exam_count',
]);
```

Run: `npm run check:coach-analytics`

Expected: PASS; đây là contract gate trước renderer.

- [ ] **Step 2: Thêm query độc lập**

```ts
const selectionStats = useQuery({
  queryKey: ['analytics', 'selectionDashboard'],
  queryFn: () => ipc<SelectionDashboardStats>('analytics:selectionDashboard'),
  enabled,
});
```

Không gộp vào `analytics:dashboard`.

- [ ] **Step 3: Render khu vực `Thi tuyển`**

Bốn cards:

- `Số kỳ thi có điểm` — `scored_exam_count`.
- `Lượt VĐV đã chấm` — `scored_attempt_count`.
- `Tỷ lệ đạt` — `pass_rate === null ? '—' : value + '%'`.
- `Điểm trung bình` — `average_percentage === null ? '—' : value + '%'`.

Dùng primitive/card style sẵn có. Không hiển thị điểm thô chung.

Nếu query loading, chỉ skeleton/spinner trong section. Nếu query lỗi, section hiện `Không thể tải dữ liệu thi tuyển` và nút refetch; phần dashboard khác giữ nguyên.

- [ ] **Step 4: Verify**

Run:

```bash
npm run typecheck
npm run check:coach-analytics
git diff --check
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/src/pages/DashboardPage.tsx
git commit -m "feat(dashboard): show selection analytics"
```

---

### Task 6: Thêm modal cấu hình cảnh báo

**Files:**
- Create: `src/renderer/src/components/analytics/AlertSettingsModal.tsx`
- Modify: `src/renderer/src/pages/AnalyticsPage.tsx`

**Interfaces:**
- Consumes: `AnalyticsAlertSettings`, `analytics:alertSettings:get/update`.
- Produces:

```ts
interface AlertSettingsModalProps {
  open: boolean;
  settings: AnalyticsAlertSettings[];
  onClose: () => void;
  onSaved: (settings: AnalyticsAlertSettings[]) => void;
}
```

- [ ] **Step 1: Khóa backend validation bằng assert**

Trong shared check, assert invalid streak `1`, NaN/`101` percentage, thiếu group, duplicate group đều throw; valid update trả đúng 4 rows.

Run: `npm run check:coach-analytics`

Expected: PASS trước UI.

- [ ] **Step 2: Implement modal tối thiểu**

Dùng `Modal`, `Input`, `Button`, `Label` hiện có. Render fixed order:

```text
Nhóm 1
Nhóm 2
Nhóm 3
Chưa phân cấp
```

Mỗi row có:

- `decline_streak_count`: number, min 2, step 1.
- `below_group_median_percentage`: number, min 0, max 100, step 0.1.
- `attendance_threshold_percentage`: number, min 0, max 100, step 0.1.

Client validation giống backend. Invalid field hiện lỗi tiếng Việt và không call IPC. Submit:

```ts
ipc<AnalyticsAlertSettings[]>('analytics:alertSettings:update', {
  settings: draft.map(({ updated_at: _, ...input }) => input),
});
```

Lỗi save giữ draft và modal mở. Thành công gọi `onSaved(result)` rồi đóng.

- [ ] **Step 3: Gắn query/nút vào AnalyticsPage**

Query `['analytics', 'alertSettings']`; nút PageHeader `Cấu hình cảnh báo`; success invalidate settings và current profile query.

- [ ] **Step 4: Verify**

Run:

```bash
npm run typecheck
npm run check:coach-analytics
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/src/components/analytics/AlertSettingsModal.tsx src/renderer/src/pages/AnalyticsPage.tsx
git commit -m "feat(analytics): add alert settings modal"
```

---

### Task 7: Xây hồ sơ Phân tích VĐV và hai biểu đồ

**Files:**
- Modify: `src/renderer/src/pages/AnalyticsPage.tsx:1-117`

**Interfaces:**
- Consumes: `athletes:list`, `analytics:athleteOptions`, `analytics:athleteProfile`, Task 6 modal.
- Produces: bố cục Hồ sơ VĐV trước; không có client-side analytics logic ngoài formatting.

- [ ] **Step 1: Thêm state và queries theo contract**

```ts
const [athleteId, setAthleteId] = useState<number>(0);
const [contentId, setContentId] = useState<number>(0);
const [compareAthleteIds, setCompareAthleteIds] = useState<number[]>([]);
```

- Active target list lấy bằng pattern `useList<AthleteRow>('athletes')`, lọc `status === 'active'` để select.
- Options query enabled khi `athleteId > 0`.
- Profile query enabled khi cả `athleteId` và `contentId` > 0.
- Query keys chứa IDs sorted; IPC request giữ compare selection order hoặc sort numeric ổn định.

Đổi target xóa content và peers. Khi options load, nếu content hiện tại không hợp lệ, chọn content đầu hoặc 0. Đổi content xóa peers. Peer checkbox không cho vượt 5 và chỉ render response `compare_athletes`.

- [ ] **Step 2: Render sidebar và states**

Sidebar:

- VĐV trọng tâm.
- Skill group/gender read-only qua helpers hiện có.
- Nội dung.
- Peer checkboxes 0–5.

States:

- chưa target: `Hãy chọn VĐV để xem phân tích`;
- target chưa có valid content: `VĐV chưa có kết quả thi tuyển hợp lệ`;
- query lỗi: giữ selectors, hiện lỗi và nút `Thử lại`;
- profile loading: spinner main area.

- [ ] **Step 3: Render metrics và backend alerts**

Thứ tự cards:

1. điểm thi tuyển trung bình `%`;
2. điểm thô gần nhất `score/max_score`;
3. chuyên cần `%`;
4. tỷ lệ đạt `%`;
5. số cảnh báo.

`null` render `—`. Alerts render `message` từ backend; màu đỏ cho decline, amber cho median/attendance. Không tính lại threshold trên client.

- [ ] **Step 4: Render hai chart riêng**

Training chart:

- `data={profile.training_trend}`;
- X `session_date`, Y `score`;
- không sort lại ở renderer;
- `unlinked_content`: `Chưa liên kết nội dung tập luyện`;
- `no_training_data`: `Chưa có dữ liệu tập luyện`.

Selection chart:

- `data={profile.selection_trend}`;
- X `exam_date`, Y `percentage`;
- tooltip hiển thị exam name, date, percentage, `score/max_score`, đạt/chưa đạt;
- không dùng raw score làm Y.

Đối chiếu nhiều VĐV dùng bảng metrics; biểu đồ thi tuyển chỉ vẽ chuỗi của VĐV trọng tâm. Không thêm chuỗi hoặc contract mới chỉ để trang trí.

- [ ] **Step 5: Render bảng đối chiếu**

Target row luôn đầu; selected peers theo selection. Columns:

```text
VĐV | TB thi tuyển | Điểm gần nhất | Xu hướng | Chuyên cần | Cảnh báo
```

Không peer: `Chưa có VĐV phù hợp để đối chiếu`. Group dưới 2 người: không hiện chênh lệch median và backend không trả alert median.

- [ ] **Step 6: Verify renderer**

Run:

```bash
npm run typecheck
npm run check:coach-analytics
git diff --check
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/renderer/src/pages/AnalyticsPage.tsx
git commit -m "feat(analytics): add coach athlete profile"
```

---

### Task 8: Final parity, app smoke và completion gate

**Files:**
- Modify only if verification exposes a defect in files already listed above.

**Interfaces:**
- Consumes: complete feature.
- Produces: verified Electron and browser-safe implementation.

- [ ] **Step 1: Chạy full automated checks**

```bash
npm run check:coach-analytics
node scripts/check-browser-persistence.mjs
npm run typecheck
git diff --check
```

Expected: all exit 0.

- [ ] **Step 2: Kiểm tra migration trên DB tạm**

Chạy `SCHEMA_DDL` hai lần trong assert script và xác nhận:

- vẫn đúng 4 settings rows;
- custom setting không bị default ghi đè;
- `PRAGMA integrity_check` trả `ok`.

Run: `npm run check:coach-analytics`.

Expected: PASS.

- [ ] **Step 3: Khởi chạy Electron và smoke UI**

Run: `npm run dev:desktop`.

Xác nhận:

1. Tổng quan có bốn chỉ số Thi tuyển.
2. Phân tích chọn được VĐV và nội dung.
3. Peer list chỉ cùng group/gender/content, chọn tối đa 5.
4. Hai chart tách riêng và ngày đi cũ tới mới.
5. Modal lưu được bốn nhóm; reload app giữ setting.
6. Content không link discipline hiện đúng empty state.
7. Không có uncaught renderer error.

- [ ] **Step 4: Review diff tập trung**

Kiểm tra:

```bash
git status --short
git diff --stat master...HEAD
git diff --check master...HEAD
```

Bảo đảm không commit `.superpowers/`, DB, screenshot, build output hoặc file ngoài scope.

- [ ] **Step 5: Commit fix verification nếu có**

Chỉ khi Step 1–4 cần sửa:

```bash
git add <exact-files-fixed>
git commit -m "fix(analytics): resolve verification findings"
```

Nếu không có sửa, không tạo empty commit.
