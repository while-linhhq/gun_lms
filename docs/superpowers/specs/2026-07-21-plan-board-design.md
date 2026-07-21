# Plan Board Design — Kế hoạch theo đẳng cấp

**Date:** 2026-07-21  
**Status:** approved for implementation  
**Scope:** tab Kế hoạch trên `/plans`

## Goal

Tab **Kế hoạch** hiển thị board **4 cột** theo đẳng cấp VĐV:

- Nhóm 1 (`group_1`)
- Nhóm 2 (`group_2`)
- Nhóm 3 (`group_3`)
- Chưa phân cấp (`unclassified`)

Trong mỗi cột: **Giải → Giai đoạn → gán nhiều giáo án** từ thư viện `training_plans` (multi-select, link only).

## Decisions

| Topic | Choice |
|-------|--------|
| Columns | 4 skill groups (same as athlete `skill_group`) |
| Scope | Global (no team / year filter) |
| Lesson source | Existing library only (`training_plans`) |
| Model | New tables (not reuse `plans_period`) |
| Old period UI | Removed from Plans tab; DB table kept |
| Library tab | Unchanged |

## Data model

```sql
plan_competitions (
  id INTEGER PK,
  skill_group TEXT NOT NULL,  -- group_1|group_2|group_3|unclassified
  name TEXT NOT NULL,
  note TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
)

plan_stages (
  id INTEGER PK,
  competition_id INTEGER NOT NULL → plan_competitions ON DELETE CASCADE,
  name TEXT NOT NULL,
  note TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
)

plan_stage_plans (
  id INTEGER PK,
  stage_id INTEGER NOT NULL → plan_stages ON DELETE CASCADE,
  plan_id INTEGER NOT NULL → training_plans ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(stage_id, plan_id)
)
```

## API

- `planCompetitions:create|update|delete`
- `planStages:create|update|delete`
- `planStages:setPlans(stageId, planIds: number[])` — replace full set
- `planBoard:tree()` → `{ skill_group, competitions: [{ ..., stages: [{ ..., plans: [{id,title}] }] }] }[]` for 4 groups

Validation: `skill_group` must be one of 4 values; names non-empty.

## UI

- PlansPage tabs: `Thư viện giáo án` | `Kế hoạch`
- Kế hoạch: 4 equal columns, horizontal scroll on narrow screens
- Per column: `+ Tạo giải`
- Per competition card: rename/delete, `+ Giai đoạn`
- Per stage: rename/delete, plan chips (remove), `+ Gán giáo án` modal multi-check from library
- Chip click navigates to `/plans/library/:id`

## Out of scope

- Team/year scoping, drag-drop reorder, calendar sync, copy plan content, period plans UI restore

## Success criteria

1. Board shows 4 columns always.
2. Create/edit/delete competition & stage works.
3. Assign/unassign multiple library plans per stage; delete competition cascades stages+links, not library plans.
4. Library tab still works.
