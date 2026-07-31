# Athlete-Specific Stage Plans Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace shared stage lesson assignments with independent lesson lists for each active athlete in the stage’s skill group.

**Architecture:** Add `plan_stage_athlete_plans` as a direct stage-athlete-plan link and migrate shared links transactionally. Extend board tree to derive active members dynamically by competition skill group and attach each athlete’s plans. Replace shared stage UI with athlete rows and a per-athlete assignment modal.

**Tech Stack:** SQLite DDL, better-sqlite3, sql.js browser mock, shared TypeScript handlers, React 18, TanStack Query, existing modal and plan-detail UI.

## Global Constraints

- Active athletes come from all system athletes whose current `skill_group` matches the board column.
- Membership is dynamic; no stage membership snapshot table.
- Hidden links survive athlete group/status changes.
- Each athlete can have multiple unique plans per stage.
- Different athletes can use the same plan.
- Plans must share the competition’s `year_id`.
- Existing shared links migrate to every active athlete in the matching group, then shared rows are deleted.
- No bulk assignment, shared fallback, progress tracking, or per-link notes.
- No new dependency.

---

### Task 1: Add athlete-plan schema and migration

**Files:**
- Modify: `src/shared/ddl.ts`
- Modify: `src/main/db/index.ts`
- Modify: `src/renderer/src/browser-mock.ts`
- Modify: `scripts/check-training-years.mjs`

**Interfaces:**
- Produces `plan_stage_athlete_plans(stage_id, athlete_id, plan_id, sort_order, created_at)`.
- Produces idempotent migration from `plan_stage_plans`.

- [ ] Add table and indexes exactly as approved spec.
- [ ] Add shared migration SQL that joins old links through stage/competition, inserts for `athletes.status = 'active' AND athletes.skill_group = competition.skill_group`, then deletes old rows inside transaction.
- [ ] Run migration from Electron after DDL and from browser mock in backfill block.
- [ ] Extend runnable check with shared-link migration assertions.
- [ ] Run `node scripts/check-training-years.mjs && npm run typecheck`.

---

### Task 2: Add athlete-specific board handlers and types

**Files:**
- Modify: `src/shared/handlers.ts`
- Modify: `src/renderer/src/lib/types.ts`
- Modify: `scripts/check-training-years.mjs`

**Interfaces:**
- Produces `planStageAthletes:setPlans(stageId: number, athleteId: number, planIds: number[])`.
- Changes each `PlanBoardStage` from `plans` to `athletes: PlanBoardAthlete[]`.

- [ ] Define `PlanBoardAthlete` with `id`, `full_name`, `athlete_code`, `avatar_path`, `plans`.
- [ ] Implement handler validation before mutation: stage, active athlete, matching skill group, every plan exists, every plan has matching year.
- [ ] Deduplicate plan IDs, then transactionally replace only selected athlete/stage links.
- [ ] Rewrite `planBoard:tree(yearId)` to load active athletes by skill group and athlete-plan links for stages in selected year.
- [ ] Preserve hidden DB links for athletes no longer returned by tree.
- [ ] Extend data check for same-plan/different-athlete, multi-plan, duplicate payload, wrong group, inactive, wrong year, and hidden-link behavior.
- [ ] Run check and typecheck.

---

### Task 3: Replace shared assignment UI with athlete rows

**Files:**
- Modify: `src/renderer/src/pages/PlansPage.tsx`

**Interfaces:**
- Consumes `PlanBoardStage.athletes` and `planStageAthletes:setPlans`.
- Reuses library filtering, plan detail modal, tag parsing, and search.

- [ ] Replace `assignStage` state with `{ stage, athlete }` assignment context.
- [ ] Initialize selected IDs from `athlete.plans`.
- [ ] Render stage body heading `Vận động viên (N)`.
- [ ] Render one nested row per athlete with name, optional code, plan chips, remove action, and `Gán giáo án` button.
- [ ] Render empty messages for no active athletes and no assigned plans.
- [ ] Change modal title to include athlete and stage; keep tag/search/multi-select UI.
- [ ] Submit and remove through `planStageAthletes:setPlans(stageId, athleteId, planIds)`.
- [ ] Update stage/column plan counters to sum athlete assignments.
- [ ] Run typecheck and build.

---

### Task 4: Final verification

**Files:**
- Modify only files required by defects found during checks.

- [ ] Run `node scripts/check-training-years.mjs`.
- [ ] Run `npm run typecheck`.
- [ ] Run `npm run build`.
- [ ] Launch `npm run dev:desktop`; verify migration and renderer start.
- [ ] Request focused code review and fix all Important/Critical findings.
- [ ] Leave working tree uncommitted for user inspection, except approved spec/plan docs.

## Completion Checklist

- [ ] Shared links migrate to matching active athletes.
- [ ] Every stage dynamically lists active athletes in its skill group.
- [ ] Athlete lesson lists are independent and permit overlap.
- [ ] Group/status changes hide rows without deleting links.
- [ ] Cross-group and cross-year assignments are rejected without data loss.
- [ ] Electron and browser mock migration stay aligned.
- [ ] Data check, typecheck, build, and Electron smoke pass.
