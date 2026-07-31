# Training Year Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add system-wide training years before `Giáo án & Kế hoạch`, scope plans, lesson library, and ammo reports by selected year, and copy lesson plans with independent attachments.

**Architecture:** Add `training_years` plus `year_id` foreign keys to plan-owned tables. Keep shared handlers as source of truth for Electron and browser mock. Split `/plans` into year list and `/plans/year/:yearId` detail; pass selected year through query keys, routes, IPC filters, and form navigation. Implement copy as one transactional handler that creates a new plan and new attachment blobs without copying board links.

**Tech Stack:** Electron, better-sqlite3, sql.js browser mock, SQLite DDL/migrations, React 18, React Router, TanStack Query, TypeScript, existing UI components.

## Global Constraints

- Existing data maps to year `2026`.
- Years are system-wide, not team-scoped.
- Year input accepts integer `1900–9999`, unique.
- Each training plan belongs to exactly one year at application level.
- Copy includes content and independent PDF/DOCX/XLSX attachments.
- Copy does not copy `Giải → Giai đoạn` links.
- Reject deleting years with plans, competitions/stages, or period plans.
- Ammo report defaults to selected year and accepts only narrower dates inside that year.
- No new dependency; reuse existing CRUD, IPC, query, modal, and UI patterns.
- Run `npm run typecheck` and runnable data-layer checks before completion.

---

### Task 1: Add year schema and migrations

**Files:**
- Modify: `src/shared/ddl.ts` near `training_plans`, `plans_period`, and plan-board tables
- Modify: `src/main/db/schema.ts` near `trainingPlans` and `plansPeriod`
- Modify: `src/main/db/index.ts` in `runMigrations`
- Modify: `src/renderer/src/browser-mock.ts` in schema bootstrap/migration

**Interfaces:**
- Produces tables/columns: `training_years`, `training_plans.year_id`, `plans_period.year_id`, `plan_competitions.year_id`, and indexes used by handlers.
- Preserves existing `plan_stages` and `plan_stage_plans` structure.

- [ ] **Step 1: Extend canonical DDL**

Add this table before plan-owned tables:

```sql
CREATE TABLE IF NOT EXISTS training_years (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  year INTEGER NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  CHECK (year BETWEEN 1900 AND 9999)
);
```

Add nullable migration-safe `year_id INTEGER REFERENCES training_years(id) ON DELETE RESTRICT` to the three existing tables in fresh-schema definitions. Add indexes:

```sql
CREATE INDEX IF NOT EXISTS idx_training_plans_year ON training_plans(year_id, id);
CREATE INDEX IF NOT EXISTS idx_plan_comp_year_skill ON plan_competitions(year_id, skill_group, sort_order, id);
CREATE INDEX IF NOT EXISTS idx_plans_period_year ON plans_period(year_id, id);
```

- [ ] **Step 2: Extend Drizzle schema mirror**

Add `trainingYears` table and `yearId` fields to `trainingPlans`, `plansPeriod`, and `planCompetitions`. Keep fields nullable in TypeScript schema because SQLite migration adds columns to existing tables before backfill.

- [ ] **Step 3: Add Electron migration**

In `runMigrations`, after `SCHEMA_DDL`:

```ts
addMissingColumn(db, 'training_plans', 'year_id', 'INTEGER REFERENCES training_years(id) ON DELETE RESTRICT');
addMissingColumn(db, 'plans_period', 'year_id', 'INTEGER REFERENCES training_years(id) ON DELETE RESTRICT');
addMissingColumn(db, 'plan_competitions', 'year_id', 'INTEGER REFERENCES training_years(id) ON DELETE RESTRICT');
```

Create indexes, insert year `2026` with `INSERT OR IGNORE`, then update null rows to that ID in one transaction. Run this before any handler can query year-scoped data.

- [ ] **Step 4: Mirror migration in browser mock**

Add identical columns, indexes, `2026` seed, and null backfill to `installBrowserMock()` after `SCHEMA_DDL` and existing column additions. Keep foreign keys disabled only during backfill, as existing migration code does.

- [ ] **Step 5: Run schema checks**

Run:

```bash
npm run typecheck
```

Expected: PASS. Verify both Electron and browser bootstrap compile with the same column names.

- [ ] **Step 6: Commit**

```bash
git add src/shared/ddl.ts src/main/db/schema.ts src/main/db/index.ts src/renderer/src/browser-mock.ts
git commit -m "feat(plans): add training year schema"
```

---

### Task 2: Add year and copy data handlers

**Files:**
- Modify: `src/shared/handlers.ts` near generic CRUD and plan handlers
- Modify: `src/renderer/src/lib/types.ts` near plan row types
- Create: `scripts/check-training-years.mjs`

**Interfaces:**
- Produces `trainingYears:listWithStats()`, `trainingYears:get(id)`, `trainingYears:create({ year })`, `trainingYears:delete(id)`.
- Produces `trainingPlans:copyToYear(planId, targetYearId)`.
- Extends `planBoard:tree(yearId)`, `planStages:setPlans(stageId, planIds)`, and plan list/create validation.

- [ ] **Step 1: Add renderer types**

Add:

```ts
export interface TrainingYearRow {
  id: number;
  year: number;
  created_at: string;
  updated_at: string;
  plan_count: number;
  competition_count: number;
  period_count: number;
}
```

Add `year_id: number | null` to `TrainingPlanRow` and `PlanPeriodRow`. Add `year_id: number` to `PlanCompetitionRow`.

- [ ] **Step 2: Implement year handlers**

Use existing `crud` for `trainingYears`, then wrap it:

- `listWithStats` selects each year with correlated counts and orders `year DESC`.
- `create` parses `Number(payload.year)`, requires integer `1900–9999`, rejects duplicate year with exact duplicate error.
- `get` returns row or null.
- `delete` loads counts for plans, competitions, and periods; throws if any count is nonzero; otherwise deletes row and returns `{ id }`.

Do not cascade plan data from year delete.

- [ ] **Step 3: Scope generic plan CRUD**

Keep generic CRUD for updates/gets, but wrap create/list/delete behavior:

- `trainingPlans:list(filter)` accepts only `year_id` filter from UI and returns rows ordered by ID.
- `trainingPlans:create` requires existing `year_id` and stores it.
- `plansPeriod:create` requires existing `year_id`.
- Existing update handlers preserve `year_id` unless explicitly validated; reject changing it through generic payload.
- `planCompetitions:create` requires existing `year_id`.
- `planCompetitions:update` must not allow moving year.

- [ ] **Step 4: Scope board and enforce cross-year links**

Change `planBoard:tree` to `(yearId: number)`. Query competitions with `WHERE year_id = ?`. For `planStages:setPlans`, resolve stage year through its competition and reject any selected training plan whose `year_id` differs. Preserve existing invalid-ID filtering and transaction.

- [ ] **Step 5: Implement transactional copy**

Add `h['trainingPlans:copyToYear']`:

```ts
(planId: number, targetYearId: number) => TrainingPlanRow
```

Validate source, source year, target year, and different years. In one transaction:

1. Insert target plan with same `team_id`, `title`, `content`, `discipline_id`, `tags`, and target `year_id`.
2. Read source attachment metadata and blobs.
3. Generate unique storage keys under `plan-files/<newPlanId>/...`.
4. Insert copied blobs and metadata with new `plan_id` and same file name/ext/mime/size/order.
5. Do not insert `plan_stage_plans` rows.
6. Return new plan row.

Any exception rolls back plan and all blobs.

- [ ] **Step 6: Scope ammo handler**

Extend `ammoPlan:usage` filter with `year?: number`. Validate `year` integer `1900–9999`, default date range to `year-01-01` and `year-12-31`, and reject supplied dates outside year or `from > to`. Keep response shape and existing team filter.

- [ ] **Step 7: Add runnable data-layer check**

Create `scripts/check-training-years.mjs` using Node `node:sqlite` only if available; otherwise use the project’s existing compiled handler test path documented by package scripts. Prefer a temporary SQLite database and assert:

```js
assert.equal(year2026.plan_count, 1);
assert.throws(() => copyToSameYear(...));
assert.equal(copied.year_id, year2027.id);
assert.equal(copiedFiles.length, sourceFiles.length);
assert.equal(copiedLinks.length, 0);
assert.throws(() => deleteYearWithData(...));
```

The check must exercise migration/backfill, year isolation, cross-year link rejection, copy attachment independence, delete guard, and ammo date validation. If direct handler import is not viable under ESM, expose the same assertions through an existing test harness adapter instead of duplicating handler logic.

- [ ] **Step 8: Run checks**

Run:

```bash
node scripts/check-training-years.mjs
npm run typecheck
```

Expected: both PASS.

- [ ] **Step 9: Commit**

```bash
git add src/shared/handlers.ts src/renderer/src/lib/types.ts scripts/check-training-years.mjs
git commit -m "feat(plans): scope handlers by training year"
```

---

### Task 3: Split plan routes and add year list UI

**Files:**
- Modify: `src/renderer/src/App.tsx`
- Modify: `src/renderer/src/pages/PlansPage.tsx`
- Create: `src/renderer/src/pages/TrainingYearsPage.tsx`
- Create: `src/renderer/src/pages/YearPlansPage.tsx`

**Interfaces:**
- `TrainingYearsPage` owns year list/create/delete and navigates to `/plans/year/:yearId`.
- `YearPlansPage` owns selected-year tabs and renders existing `PlanBoardTab`, `LibraryTab`, and `AmmoPlanTab` with `yearId` props.

- [ ] **Step 1: Add routes**

Change `/plans` to `TrainingYearsPage`; add `/plans/year/:yearId` to `YearPlansPage`. Keep existing form routes temporarily, with `yearId` passed through search params/state.

- [ ] **Step 2: Extract tab shell**

Move current `PlansPage` tab state/header into `YearPlansPage`. Header shows `Năm <year>`, back button, and exactly three existing tabs. Reject missing/nonexistent IDs with an empty error state and back action.

- [ ] **Step 3: Build year list**

Use `useQuery` for `trainingYears:listWithStats`, `useCreate`, and a delete mutation. Render cards sorted by handler result, counts, `Mở năm`, `Xóa năm`, and `Thêm năm`. Modal validates integer four-digit input before mutation. On create, navigate to new year detail. On delete failure, show existing app dialog/error pattern.

- [ ] **Step 4: Add year navigation helper**

Create small helper functions in `YearPlansPage` or existing navigation utility only if needed:

```ts
export const yearPlansPath = (yearId: number) => `/plans/year/${yearId}`;
export const yearIdFromSearch = (location: Location) => Number(new URLSearchParams(location.search).get('yearId'));
```

Avoid a new global context; route param is source of truth.

- [ ] **Step 5: Pass `yearId` to tabs**

Add required `yearId` prop to `PlanBoardTab`, `LibraryTab`, and `AmmoPlanTab`. Include it in every query key and IPC call. Preserve visual layout and existing tab behavior.

- [ ] **Step 6: Run UI typecheck**

Run:

```bash
npm run typecheck
```

Expected: PASS with no missing prop or route errors.

- [ ] **Step 7: Commit**

```bash
git add src/renderer/src/App.tsx src/renderer/src/pages/PlansPage.tsx src/renderer/src/pages/TrainingYearsPage.tsx src/renderer/src/pages/YearPlansPage.tsx
git commit -m "feat(plans): add year selection screen"
```

---

### Task 4: Scope library, board, and forms by year

**Files:**
- Modify: `src/renderer/src/pages/PlansPage.tsx` or extracted tab files from Task 3
- Modify: `src/renderer/src/pages/PlanFormPage.tsx`
- Modify: `src/renderer/src/pages/PeriodFormPage.tsx`
- Modify: `src/renderer/src/components/plan-files/PlanFileList.tsx` only if copy action is placed beside file list

**Interfaces:**
- Create forms receive `yearId` from query string and submit it.
- Edit forms read persisted `year_id`, preserve it, and return to `/plans/year/:yearId`.
- Board and library never display another year’s rows.

- [ ] **Step 1: Scope library queries and create navigation**

Call `useList<TrainingPlanRow>('trainingPlans', { year_id: yearId })`. Navigate create to `/plans/library/create?yearId=${yearId}`. Navigate edit with the same year context. Make the create button disabled or route-safe if year is absent.

- [ ] **Step 2: Update `PlanFormPage`**

Read `yearId` from search params. On create, require existing year and include `year_id`. On edit, use loaded `plan.year_id` as authoritative, reject a mismatched query year, and navigate back to its year detail. Keep existing file attachment editor.

- [ ] **Step 3: Update `PeriodFormPage`**

Apply same create/edit behavior with `plansPeriod` and `year_id`. Return to selected year detail, not hard-coded `/plans`.

- [ ] **Step 4: Scope board operations**

Call `ipc('planBoard:tree', yearId)` and `useList('trainingPlans', { year_id: yearId })`. Send `year_id` for competition creation. Keep stage creation tied to returned competition ID. Assignment modal only sees same-year library.

- [ ] **Step 5: Preserve year when opening plan details**

When opening/editing a plan from board, use its `year_id` or current `yearId` in navigation. Do not allow an edit route to silently switch year.

- [ ] **Step 6: Run checks**

Run:

```bash
npm run typecheck
node scripts/check-training-years.mjs
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/renderer/src/pages/PlansPage.tsx src/renderer/src/pages/PlanFormPage.tsx src/renderer/src/pages/PeriodFormPage.tsx src/renderer/src/components/plan-files/PlanFileList.tsx
git commit -m "feat(plans): filter library and board by year"
```

---

### Task 5: Add copy-to-year UI and attachment verification

**Files:**
- Modify: `src/renderer/src/pages/PlansPage.tsx` or extracted library component
- Modify: `src/renderer/src/pages/PlanFormPage.tsx`
- Modify: `src/renderer/src/lib/types.ts` only if copy result type needs a named type

**Interfaces:**
- Reusable `CopyPlanModal` consumes `sourcePlanId`, `sourceYearId`, and `onClose`.
- Calls `ipc('trainingPlans:copyToYear', sourcePlanId, targetYearId)` and receives `TrainingPlanRow`.

- [ ] **Step 1: Build reusable copy modal**

Load `trainingYears:listWithStats`, filter out source year, render a required year select, and show `Sao chép`. Disable while pending. Surface IPC error text in the modal without closing it.

- [ ] **Step 2: Add card button**

Add `Copy sang năm` button to each library card. Stop event propagation so clicking it does not open the plan. On success invalidate source/destination library and year stats queries, then navigate to `/plans/library/<newId>?yearId=<targetYearId>`.

- [ ] **Step 3: Add edit-page button**

Add `Copy sang năm` beside save/back in `PlanFormPage`, using loaded plan’s persisted `year_id`. Keep original edit route and unsaved form state unchanged while copy runs.

- [ ] **Step 4: Verify independent attachments**

Extend the runnable check to mutate/delete copied attachment data and assert source metadata/blob remains. Assert no `plan_stage_plans` row exists for copied plan.

- [ ] **Step 5: Run checks**

Run:

```bash
node scripts/check-training-years.mjs
npm run typecheck
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/renderer/src/pages/PlansPage.tsx src/renderer/src/pages/PlanFormPage.tsx src/renderer/src/lib/types.ts scripts/check-training-years.mjs
 git commit -m "feat(plans): copy lessons across years"
```

---

### Task 6: Add year-bounded ammo UI

**Files:**
- Modify: `src/renderer/src/pages/PlansPage.tsx` or extracted `AmmoPlanTab`
- Modify: `src/shared/handlers.ts` only if handler validation needs final adjustment
- Modify: `src/renderer/src/lib/types.ts` only if filter response is typed

**Interfaces:**
- `AmmoPlanTab({ yearId }: { yearId: number })` computes selected year date bounds from loaded `TrainingYearRow`.
- IPC filter is `{ teamId, from, to, year }`.

- [ ] **Step 1: Load selected year metadata**

Use `trainingYears:get(yearId)` and derive:

```ts
const yearStart = `${year.year}-01-01`;
const yearEnd = `${year.year}-12-31`;
```

Initialize `from` and `to` to those values only after metadata loads; avoid sending a request with empty or wrong bounds.

- [ ] **Step 2: Constrain date controls**

Set input `min={yearStart}` and `max={yearEnd}`. On change, clamp/reject values outside bounds. `Xóa lọc` resets to full selected year and team `0`.

- [ ] **Step 3: Add year to query key and IPC**

Include `{ year, teamId, from, to }` in query key and call. Preserve training/competition sections and table.

- [ ] **Step 4: Run checks**

Run:

```bash
npm run typecheck
node scripts/check-training-years.mjs
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/src/pages/PlansPage.tsx src/shared/handlers.ts src/renderer/src/lib/types.ts
git commit -m "feat(plans): bound ammo reports by year"
```

---

### Task 7: Browser/Electron smoke verification

**Files:**
- Modify: `scripts/check-training-years.mjs` if assertions need tightening
- Create: `scripts/check-plans-year-ui.mjs` only if existing browser harness cannot cover route interactions
- No production code changes unless smoke test exposes a defect

**Interfaces:**
- Verifies route and persistence behavior through existing app launch/test harness.

- [ ] **Step 1: Start desktop app**

Run:

```bash
npm run dev:desktop
```

Confirm renderer title `Gun LMS` and app window opens. Stop prior dev server if port collision hides the target renderer.

- [ ] **Step 2: Exercise year flow**

Open `Giáo án & Kế hoạch`, create/open year `2027`, return to list, and confirm `2026` remains visible. Open each year and confirm library/board rows are isolated.

- [ ] **Step 3: Exercise copy flow**

In 2026 create a lesson with an allowed attachment, copy to 2027 from card and edit page, open copy, inspect attachment, delete copy attachment, and confirm source still has file and original board assignment.

- [ ] **Step 4: Exercise delete and ammo rules**

Confirm non-empty year delete is blocked. Empty year delete succeeds. In ammo tab confirm defaults `YYYY-01-01` to `YYYY-12-31`, date inputs reject outside values, and narrower range works.

- [ ] **Step 5: Run final verification**

Run:

```bash
node scripts/check-training-years.mjs
npm run typecheck
npm run build
```

Expected: all commands PASS; fix any defect before handoff.

- [ ] **Step 6: Commit only test adjustments**

```bash
git add scripts/check-training-years.mjs scripts/check-plans-year-ui.mjs
 git commit -m "test(plans): verify year-scoped flows"
```

Skip this commit if no test file changed.

---

## Completion Checklist

- [ ] `/plans` shows year cards and `Thêm năm`.
- [ ] `/plans/year/:yearId` shows existing three tabs in selected year.
- [ ] Existing data appears under 2026 after migration.
- [ ] Library, board, and period plans filter by year.
- [ ] Board rejects cross-year plan assignment.
- [ ] Copy copies content and independent attachments, not board links.
- [ ] Year delete guard blocks non-empty years.
- [ ] Ammo report defaults to selected year and stays inside bounds.
- [ ] Electron and browser mock share migration/handler behavior.
- [ ] `node scripts/check-training-years.mjs`, `npm run typecheck`, and `npm run build` pass.
