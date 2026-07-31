# Athlete Stage Calendar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Thêm ngày giai đoạn và calendar cá nhân để xếp giáo án, kế hoạch đạn theo khoảng ngày bằng kéo thả.

**Architecture:** Mở rộng bảng stage và athlete-plan hiện có; thêm bảng ammo schedule riêng. Shared DDL và handlers tiếp tục là nguồn runtime chung cho Electron và browser. UI calendar tách thành component riêng, dùng CSS Grid, HTML drag events và Pointer Events, không thêm dependency.

**Tech Stack:** SQLite, better-sqlite3, sql.js, TypeScript, React 18, TanStack Query, date-fns, CSS Grid.

## Global Constraints

- Ngày ISO `YYYY-MM-DD`, nằm hoàn toàn trong năm Plan Board.
- Stage cùng competition không giao ngày.
- Số tuần là `ceil(inclusiveDayCount / 7)`.
- Một giáo án chỉ có một khoảng cho mỗi stage và athlete; giáo án khác được chồng ngày.
- Ammo quantity là tổng toàn khoảng, không nhân số ngày và không đổi tồn kho.
- Calendar bắt đầu đúng ngày đầu stage, bảy ngày mỗi hàng.
- Không thêm dependency kéo thả.
- Dữ liệu cũ chưa có ngày giữ `NULL`; khi stage nhận ngày, link giáo án cũ nhận toàn khoảng.
- Chặn thu hẹp stage nếu calendar item nằm ngoài phạm vi mới.
- Verification nhanh: data check, typecheck, `git diff --check`; không bắt buộc build/Electron smoke.

---

### Task 1: Schema, types, and migrations

**Files:**
- Modify: `src/shared/ddl.ts`
- Modify: `src/main/db/index.ts`
- Modify: `src/main/db/schema.ts`
- Modify: `src/renderer/src/browser-mock.ts`
- Modify: `src/renderer/src/lib/types.ts`

**Interfaces:**
- Produces `plan_stages.start_date/end_date` and `plan_stage_athlete_plans.start_date/end_date`.
- Produces table `plan_stage_athlete_ammo_plans`.
- Produces typed `PlanBoardStage.start_date/end_date/week_count` and calendar item types.

- [ ] **Step 1: Extend shared DDL**

Add nullable stage and lesson-range columns plus ammo table/indexes:

```sql
start_date TEXT,
end_date TEXT
```

```sql
CREATE TABLE IF NOT EXISTS plan_stage_athlete_ammo_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stage_id INTEGER NOT NULL REFERENCES plan_stages(id) ON DELETE CASCADE,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  resource_id INTEGER NOT NULL REFERENCES resources(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE INDEX IF NOT EXISTS idx_stage_athlete_ammo_stage_athlete
  ON plan_stage_athlete_ammo_plans(stage_id, athlete_id, start_date, end_date);
```

- [ ] **Step 2: Add idempotent Electron and browser migrations**

Before `SCHEMA_DDL`, call existing `addMissingColumn` equivalent for four nullable columns. Let shared DDL create ammo table. Mark browser migration changed and persist exported DB.

- [ ] **Step 3: Update Drizzle and renderer types**

Add exact fields and interfaces:

```ts
start_date: string | null;
end_date: string | null;
week_count: number | null;
```

```ts
interface AthleteLessonSchedule { id: number; plan_id: number; title: string; start_date: string; end_date: string }
interface AthleteAmmoSchedule { id: number; resource_id: number; resource_name: string; quantity: number; start_date: string; end_date: string; note: string | null }
```

- [ ] **Step 4: Run TypeScript check after handler stubs exist in Task 2**

Run: `npm run typecheck`
Expected: PASS after Tasks 1–3 compile together.

---

### Task 2: Date validation and calendar handlers

**Files:**
- Modify: `src/shared/handlers.ts`
- Modify: `src/renderer/src/lib/persistence-channels.ts`

**Interfaces:**
- Consumes schema from Task 1.
- Produces stage create/update date validation.
- Produces `planStageAthleteCalendar:get(stageId, athleteId)`.
- Produces lesson create/update/delete and ammo create/update/delete channels.

- [ ] **Step 1: Add shared date helpers**

Implement strict ISO parsing without timezone drift:

```ts
const isoDate = (raw: unknown, label: string): string => {
  const value = String(raw ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${label} không hợp lệ`);
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error(`${label} không hợp lệ`);
  }
  return value;
};
```

Add inclusive-day/week helpers and a validator that verifies stage year, stage bounds, athlete active/group, and item bounds.

- [ ] **Step 2: Extend stage create/update**

Create requires both dates. Update allows legacy stage to receive dates. Before mutation:

```sql
SELECT 1 FROM plan_stages
WHERE competition_id = ? AND id <> ?
  AND start_date IS NOT NULL AND end_date IS NOT NULL
  AND start_date <= ? AND end_date >= ?
LIMIT 1
```

Reject overlap. On update, reject any lesson/ammo item outside new bounds. In same transaction, backfill null lesson ranges to new full stage bounds.

- [ ] **Step 3: Return stage dates and week count in board tree**

Compute `week_count` from validated dates; legacy stages return `null`.

- [ ] **Step 4: Add lazy calendar query**

```ts
'planStageAthleteCalendar:get': (stageId: number, athleteId: number) => ({
  stage,
  athlete,
  plans,
  ammoPlans,
  availablePlans,
  ammoResources,
})
```

Filter available plans by competition year and ammo resources by `resource_type = 'ammo'`.

- [ ] **Step 5: Add lesson mutations**

```text
planStageAthletePlans:create(stageId, athleteId, planId, startDate, durationDays)
planStageAthletePlans:updateRange(id, startDate, endDate)
planStageAthletePlans:delete(id)
```

Validate before mutation. Preserve unique stage/athlete/plan rule and return Vietnamese duplicate error.

- [ ] **Step 6: Add ammo mutations**

```text
planStageAthleteAmmo:create(stageId, athleteId, resourceId, quantity, startDate, durationDays, note)
planStageAthleteAmmo:update(id, resourceId, quantity, startDate, endDate, note)
planStageAthleteAmmo:delete(id)
```

Require positive integer quantity and ammo resource; do not call inventory handlers.

- [ ] **Step 7: Persist browser mutations**

Add non-regex channels to `SPECIAL_MUTATING_CHANNELS`:

```ts
'planStageAthletePlans:updateRange',
'planStageAthleteAmmo:create',
'planStageAthleteAmmo:update',
'planStageAthleteAmmo:delete',
```

Create/delete lesson channels already match generic suffix regex.

---

### Task 3: Calendar modal and stage UI

**Files:**
- Create: `src/renderer/src/components/plan-files/AthleteStageCalendarModal.tsx`
- Modify: `src/renderer/src/pages/PlansPage.tsx`

**Interfaces:**
- Consumes `planStageAthleteCalendar:get` and mutation channels from Task 2.
- Produces modal opened by athlete row and stage date fields.

- [ ] **Step 1: Add stage form dates and week label**

Add required date inputs for new stages. Edit legacy stages requires dates before calendar opens. Render concise stage text:

```text
02/06/2026–28/06/2026 · 4 tuần
```

Keep athlete row concise:

```text
Nguyễn Văn An · 1 giáo án
```

- [ ] **Step 2: Build modal shell and lazy query**

Near-full viewport modal with header, 220px sidebar, remaining calendar. Query only while modal is open. Show loading and backend errors inline.

- [ ] **Step 3: Build calendar grid and segment layout**

Generate dates from stage start for inclusive count. Use seven-column CSS Grid. Split each item at row boundaries for rendering while keeping one database ID. Greedy lane assignment prevents overlapping segments hiding each other.

- [ ] **Step 4: Add sidebar drag sources and create forms**

Sidebar searches all same-year plans. Drag payload identifies `plan_id`; drop on date opens form with start date and duration days. Ammo creation chooses ammo resource, quantity, note; its drag payload identifies draft ammo data.

- [ ] **Step 5: Add move and resize interactions**

Use Pointer Events. Body drag preserves duration. Left/right handles change one bound. Clamp preview to stage bounds; send mutation on pointer release. On failure, invalidate/reset query and display error.

- [ ] **Step 6: Add item edit/delete form**

Click plan segment: edit range, open plan details, delete. Click ammo segment: edit resource, total quantity, range, note, delete.

- [ ] **Step 7: Replace old assignment modal path**

Athlete row opens calendar. Remove old `setPlans` modal UI from active board path; keep backend legacy channel for compatibility/migration.

---

### Task 4: Fast data verification

**Files:**
- Modify: `scripts/check-training-years.mjs`

**Interfaces:**
- Consumes handlers and DDL from Tasks 1–2.
- Verifies data invariants without Electron UI.

- [ ] **Step 1: Add stage-date assertions**

Create 1-, 7-, and 8-day stages and assert week counts `1`, `1`, `2`. Assert invalid date, outside-year date, reversed range, and overlap fail.

- [ ] **Step 2: Add legacy-link migration assertions**

Create a legacy stage/link with null dates, update stage dates, then assert lesson range equals full stage range.

- [ ] **Step 3: Add lesson calendar assertions**

Assert create/update/delete, same-plan duplicate rejection, overlaps between different plans allowed, and out-of-stage ranges rejected.

- [ ] **Step 4: Add ammo assertions**

Assert same ammo resource can have multiple rows, quantity remains `30` across five days, non-ammo resource and non-positive quantity fail.

- [ ] **Step 5: Add stage shrink guard assertion**

Create item near end, attempt to shrink stage before item end, assert failure and unchanged stage.

- [ ] **Step 6: Run fast verification**

```bash
node scripts/check-training-years.mjs
npm run typecheck
git diff --check
```

Expected: all commands exit `0`. Build and Electron smoke intentionally skipped for speed.
