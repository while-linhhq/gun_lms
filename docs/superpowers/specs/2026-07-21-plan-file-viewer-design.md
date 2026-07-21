# Training Plan File Attachments + In-App Viewer

**Date:** 2026-07-21  
**Status:** draft for user review  
**Scope:** Giáo án (training plans) — multi-file attachments + offline viewers  
**Related:** plan board (`plan_stage_plans` links library plans); does not change board hierarchy.

## 1. Goal

Coach can attach **multiple** teaching documents to a training plan and **view them inside Gun LMS** without leaving the app.

Supported formats (MVP):

| Ext | Viewer approach | Fidelity target |
|-----|-----------------|-----------------|
| `.pdf` | PDF.js (`pdfjs-dist`) | High (page render, zoom, scroll) |
| `.docx` | `docx-preview` | Medium–high layout preview (not full Word edit) |
| `.xlsx` | existing `xlsx` (SheetJS) + read-only sheet tabs + HTML table | Medium (data + basic structure; not Excel UI) |

**Out of MVP:** `.doc` / `.xls` legacy, in-app Office editing, server conversion, OCR, cloud storage.

## 2. Product decisions (locked)

1. **Attachment-first:** files are the primary teaching material; Quill `content` remains optional (notes), not required.
2. **Many files per plan:** list + open one at a time in a large viewer panel/modal.
3. **Offline-first Electron:** store binaries on disk under `userData`; DB holds metadata only.
4. **Web/dev mock:** same API surface; store file bytes in a local mock store (e.g. IndexedDB / sql.js blob table) so browser mode still demos.

## 3. Data model

### 3.1 Table `training_plan_files`

```sql
CREATE TABLE IF NOT EXISTS training_plan_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id INTEGER NOT NULL REFERENCES training_plans(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,          -- original display name (e.g. "Bai_tap_co.docx")
  ext TEXT NOT NULL,                -- lower: pdf | docx | xlsx
  mime TEXT,                        -- optional best-effort
  size_bytes INTEGER NOT NULL DEFAULT 0,
  storage_key TEXT NOT NULL,       -- relative path or mock key (unique)
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_plan_files_plan ON training_plan_files(plan_id);
```

### 3.2 Existing `training_plans`

- Keep columns as today (`title`, `content`, `team_id`, `discipline_id`, `tags`).
- No schema break: empty `content` is valid when files exist.
- Delete plan → cascade files rows; **also** delete storage blobs (handler responsibility).

### 3.3 Limits (MVP constants)

- Allowed extensions: `pdf`, `docx`, `xlsx` only (validate by extension + magic sniff light if cheap).
- Max size per file: **25 MB**.
- Max files per plan: **20** (soft guard).
- No virus scan (offline coach tool).

## 4. Storage layout

### 4.1 Desktop (Electron main)

```
{userData}/plan-files/{planId}/{uuid}.{ext}
```

- `storage_key` example: `plan-files/12/a1b2c3d4.docx`
- Write via main process only (never trust renderer paths).
- On `planFiles:delete` / plan delete: `fs.unlink` best-effort + DB delete.

### 4.2 Web mock (`browser-mock`)

- Table `training_plan_file_blobs (storage_key PRIMARY KEY, data BLOB)` **or** IndexedDB key = `storage_key`.
- Prefer one approach: **sql.js BLOB table** if already convenient; else IndexedDB map.
- Same IPC method names as desktop.

## 5. API (handlers / IPC)

All under shared handlers pattern used by the app:

| Channel | Input | Output |
|---------|--------|--------|
| `planFiles:list` | `planId` | `PlanFileRow[]` ordered by `sort_order, id` |
| `planFiles:add` | `{ planId, fileName, ext, mime?, bytes: ArrayBuffer \| Uint8Array }` | `PlanFileRow` |
| `planFiles:delete` | `fileId` | `{ ok: true }` |
| `planFiles:read` | `fileId` | `{ row, bytes: Uint8Array }` for viewer |
| `planFiles:openExternal` (optional later) | `fileId` | opens OS default app — **not required MVP** |

Validation:

- `ext ∈ {pdf,docx,xlsx}` after normalize (lower, strip leading `.`).
- `size_bytes ≤ 25 * 1024 * 1024`.
- `planId` exists.
- Reject path separators in `fileName` (sanitize to basename).

## 6. UI / UX

### 6.1 Plan form / detail (library)

- Section **Tài liệu đính kèm** (primary):
  - List: file name, ext badge, size, delete, **Xem**.
  - **Thêm file** → native file picker (Electron `dialog.showOpenDialog` multi-select; web `<input type=file multiple accept=".pdf,.docx,.xlsx">`).
- Quill block collapsed or secondary: label **Ghi chú (tuỳ chọn)** so attachment-first is clear.
- Tags / team / discipline unchanged.

### 6.2 Viewer shell

Large modal (`xl` or full-height drawer) title = file name:

- Toolbar: close, file name, type badge; PDF: zoom +/− (and fit width if easy).
- Body switches by `ext`:
  - **PDF:** canvas/pages via PDF.js worker; scrollable.
  - **DOCX:** container div rendered by `docx-preview`.
  - **XLSX:** sheet tab strip; active sheet as scrollable table (readonly). Empty sheet → empty state.
- Loading / error states required (corrupt file, unsupported, missing blob).

### 6.3 Plan board integration

`PlanDetailModal` (already on board) lists attachments under content notes; **Xem** opens same viewer. Does not embed heavy viewers for every chip.

### 6.4 Library cards

Optional small indicator: “N tài liệu” if `count > 0` (list query can join count later; MVP may N+1 once per page if small).

## 7. Dependencies (new)

| Package | Role |
|---------|------|
| `pdfjs-dist` | PDF render |
| `docx-preview` | DOCX render |
| `xlsx` | already present — Excel parse |

Avoid commercial SDKs (Nutrient/Apryse) for MVP.

Worker/asset notes:

- Configure Vite/electron-vite so PDF.js worker is loadable offline (local worker URL, not CDN).
- Bundle fonts if docx-preview needs them (defaults first).

## 8. Architecture sketch

```
Renderer PlanForm / PlanDetail
  → planFiles:list / add / delete
  → planFiles:read → bytes
  → <PlanFileViewer ext bytes />

Main (or browser-mock)
  → validate + write storage + insert row
  → read file bytes for viewer
```

Viewer components (suggested files):

- `src/renderer/src/components/plan-files/PlanFileList.tsx`
- `src/renderer/src/components/plan-files/PlanFileViewer.tsx`
- `src/renderer/src/components/plan-files/viewers/PdfViewer.tsx`
- `src/renderer/src/components/plan-files/viewers/DocxViewer.tsx`
- `src/renderer/src/components/plan-files/viewers/XlsxViewer.tsx`

Keep `PlansPage` board logic free of viewer internals.

## 9. Security / trust

- Files are coach-authored local content (offline LMS). Still:
  - Do not execute macros; viewers are render-only.
  - Sanitize `fileName` display; no HTML injection from names.
  - PDF.js / docx-preview run in renderer; no node integration in viewer.
  - Cap size to reduce memory spikes.

## 10. Migration & seed

- DDL append + `CREATE TABLE IF NOT EXISTS`.
- Seed: optional 0–1 sample file skipped unless fixture bytes committed (prefer no binary in repo); empty list OK.
- Existing plans: zero files until user uploads.

## 11. Testing / verification

- Scoped: handlers validate ext/size; list/add/delete roundtrip with temp bytes.
- Manual: upload one of each type; open viewer; delete; delete plan cleans storage.
- Scoped tsc on new files; full project typecheck may still be red for pre-existing unrelated errors.

## 12. Implementation phases

1. DDL + types + handlers + storage (desktop + mock).
2. Plan form: list + upload + delete.
3. Viewers: PDF → DOCX → XLSX.
4. Wire PlanDetailModal on board + polish limits/errors.
5. Docs + light seed note.

## 13. Non-goals (explicit)

- Collaborative editing, versioning, cloud sync.
- Perfect Word/Excel pixel parity.
- Converting DOCX/XLSX into Quill HTML as primary path.
- Opening OS app as primary UX (optional fallback later).

## 14. Success criteria

- User attaches multiple PDF/DOCX/XLSX to a plan and opens each in-app offline.
- Board plan detail can open the same files.
- Quill notes optional; plans with only files are valid.
- No paid SDK; packable into Windows `.exe` offline.
