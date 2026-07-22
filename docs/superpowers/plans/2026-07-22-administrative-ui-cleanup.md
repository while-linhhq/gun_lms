# Administrative UI Cleanup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Gun LMS visually restrained and remove instructional display copy without changing behavior.

**Architecture:** Apply most visual changes through shared UI primitives, then perform targeted copy edits at renderer call sites. Preserve component APIs, data flow, routes, validation, and domain messages.

**Tech Stack:** React, TypeScript, Tailwind CSS v4, Electron Vite, Playwright MCP.

## Global Constraints

- Keep navy/gold institutional identity.
- Use flat surfaces, 6–8px radii, thin borders, and no normal-layer shadows/glows.
- Keep floating-layer shadow for modals and popovers.
- Remove obvious interaction tutorials, but retain validation, destructive warnings, prerequisites, errors, and domain rules.
- Do not change behavior, schemas, routing, or persistence.

---

### Task 1: Flatten shared primitives

**Files:**
- Modify: `src/renderer/src/components/ui.tsx`

**Interfaces:**
- Consumes: existing `Card`, `HeroCard`, `Button`, `Input`, `Textarea`, `Select`, `Badge`, `Modal`, and `EmptyState` props.
- Produces: the same public component signatures with restrained styling.

- [x] Replace large radii, normal shadows, gradients, glow hover states, emoji empty-state art, and excessive empty-state spacing.
- [x] Preserve focus-visible rings, disabled states, overlay behavior, and semantic elements.
- [x] Run `pnpm run typecheck`; expect exit code 0.

### Task 2: Remove instructional display copy

**Files:**
- Modify targeted files under `src/renderer/src/pages/` and `src/renderer/src/components/` identified by source search.

**Interfaces:**
- Consumes: existing `PageHeader` and `EmptyState` APIs.
- Produces: concise factual titles/subtitles/hints without tutorial prose.

- [x] Remove hover/click/navigation instructions from page subtitles.
- [x] Remove “Bấm/Click/Chọn bên trái/để bắt đầu/để xem” hints where nearby controls make the action obvious.
- [x] Keep validation errors, prerequisites, destructive consequences, unsupported states, and scoring/inventory rules.
- [x] Search source for remaining instructional phrases and justify or remove each visible occurrence.
- [x] Run `pnpm run typecheck`; expect exit code 0.

### Task 3: Verify all major UI surfaces

**Files:**
- No production files unless verification finds a defect.

**Interfaces:**
- Consumes: Vite web mock at `http://127.0.0.1:5173/`.
- Produces: browser evidence for every primary sidebar route.

- [x] Run `pnpm run build`; expect exit code 0.
- [x] Visit dashboard, athletes, teams, disciplines, calendar, plans, resources, selection, scores, analytics, and journal with browser MCP.
- [x] Confirm each route has visible page content and no JavaScript console errors.
- [x] Spot-check an empty state, modal, form controls, athlete detail, selection tree/detail, and button hierarchy.
- [ ] Commit implementation with project emoji Conventional Commit format.
- [ ] Push the current feature branch to its tracked GitHub remote.
