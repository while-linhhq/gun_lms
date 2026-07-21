# Plan Board Implementation Plan

> **For agentic workers:** implement task-by-task. Steps use checkbox syntax.

**Goal:** Replace Plans tab with skill-group board: Competition → Stage → multi-link training plans.

**Architecture:** Three SQLite tables + `planBoard:tree` aggregate; rewrite `PeriodTab` as `PlanBoardTab` in `PlansPage.tsx`.

**Tech Stack:** Electron/React/TS, better-sqlite3 + sql.js browser-mock, TanStack Query, existing UI kit.

## Global Constraints

- skill_group values: `group_1|group_2|group_3|unclassified` only
- Labels VI: Nhóm 1/2/3, Chưa phân cấp
- No new dependencies
- Keep `training_plans` / library tab / `plans_period` table

---

### Task 1: Schema + migration

**Files:** `src/shared/ddl.ts`, `src/main/db/index.ts`, `src/renderer/src/browser-mock.ts`

- [ ] Add CREATE TABLE for plan_competitions, plan_stages, plan_stage_plans + indexes
- [ ] Ensure tables in electron + browser-mock bootstrap (SCHEMA_DDL covers IF NOT EXISTS)

### Task 2: Handlers + seed

**Files:** `src/shared/handlers.ts`, `src/shared/seed.ts`

- [ ] CRUD competitions/stages; setPlans; planBoard:tree
- [ ] Optional light seed if empty

### Task 3: Types

**Files:** `src/renderer/src/lib/types.ts`

- [ ] PlanCompetitionRow, PlanStageRow, PlanBoardTree types

### Task 4: UI board

**Files:** `src/renderer/src/pages/PlansPage.tsx`

- [ ] Replace PeriodTab with PlanBoardTab (4 columns)
- [ ] Modals: create/rename competition, stage; assign plans multi-select

### Task 5: Verify

- [ ] Scoped tsc on touched files; ad-hoc script for tree shape / presence
