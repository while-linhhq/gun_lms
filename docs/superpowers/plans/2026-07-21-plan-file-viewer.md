# Plan File Attachments + Viewer Implementation Plan

> **For agentic workers:** implement task-by-task. Steps use checkbox syntax.

**Goal:** Multi-file PDF/DOCX/XLSX attachments on training plans with in-app offline viewers.

**Architecture:** Metadata in `training_plan_files`; bytes in `training_plan_file_blobs` (base64 TEXT) so Electron + browser-mock share one handler path (YAGNI vs dual FS/IDB). Viewer components per ext; PlanForm + PlanDetailModal host list/upload/view.

**Tech Stack:** pdfjs-dist, docx-preview, xlsx (existing), React, shared handlers, SQLite.

## Global Constraints

- Ext: `pdf|docx|xlsx` only; max 25MB/file; max 20 files/plan
- Attachment-first; Quill optional notes
- Offline OSS only (no commercial SDK)
- Vietnamese UI labels; code/comments English
- Scoped verify on touched files; full typecheck may stay red pre-existing

---

### Task 1: Schema + types + handlers

**Files:**
- Modify: `src/shared/ddl.ts`
- Modify: `src/shared/handlers.ts`
- Modify: `src/renderer/src/lib/types.ts`
- Modify: `src/shared/api-types.ts` (if Athlete-style rows mirrored)
- Modify: `src/renderer/src/browser-mock.ts` (mutating channels if needed)

- [ ] DDL tables `training_plan_files` + `training_plan_file_blobs`
- [ ] Types `PlanFileRow`
- [ ] Handlers `planFiles:list|add|delete|read` + cascade blob cleanup on plan delete path if custom
- [ ] trainingPlans:delete already cascades FK; also delete blobs for plan files in delete hook or rely ON DELETE + explicit blob cleanup in planFiles:delete and trainingPlans:delete override

### Task 2: Install viewer deps

- [ ] `pnpm add pdfjs-dist docx-preview`
- [ ] Vite worker config if needed for pdfjs

### Task 3: Viewer components + PlanFileList

**Files:**
- Create: `src/renderer/src/components/plan-files/*`
- Modify: `PlanFormPage.tsx`, `PlansPage.tsx` PlanDetailModal

- [ ] PlanFileList (list, add via input, delete, open)
- [ ] PlanFileViewer modal + Pdf/Docx/Xlsx viewers
- [ ] Wire form + board detail

### Task 4: Verify

- [ ] Scoped tsc + ad-hoc presence/handler smoke
- [ ] Manual note: upload each type in browser

---

**Note:** Prefer inline execution in this session (user said OK).
