---
name: frontend-workflow
description: >
  UI-outcome-first workflow across client → Node.js backend → database. Align what the screen
  should do with APIs and schema. Use when debugging broken/missing UI behavior end-to-end
  from the graphical interface down to the database.
  Trigger phrases: "FE to BE workflow", "end to end fix", "UI not showing data",
  "UI broken", "sửa UI", "frontend to backend".
---

# Frontend Workflow (FE → BE → DB)

## Purpose

End-to-end debugging sequence anchored in the graphical interface.
Always start from what the UI should show and work backward.

## Workflow

### Step 1 — Identify the UI Problem

Describe what is wrong:
- Which page/screen?
- What element is missing, broken, or showing wrong data?
- What is the expected behavior?

### Step 2 — Frontend (client/)

Start from the UI and trace backward:
- Check component rendering and state
- Verify API call: correct endpoint, params, headers
- Check TanStack Query: isLoading, error, data shape
- Browser DevTools: console errors, network tab (failed requests, 4xx/5xx)

### Step 3 — Backend (server/app-server/)

If the FE call looks correct but data is wrong:
- Trace route → controller → service → repository
- Check request params validation
- Check business logic in service
- Check DB query correctness
- Server logs: errors, warnings, slow queries

### Step 4 — Database

If the query is correct but data is missing/wrong:
- Check migration state (did the schema change run?)
- Check seed data existence
- Run the actual query against the database
- Check for missing indexes, wrong joins, incorrect filters

### Step 5 — Verify

After changes, confirm on the same screen:
- Reload the page
- Check browser DevTools Console + Network
- Verify data shows correctly
- Check no new console errors

## Anti-pattern

### ❌ Starting at the Database for UI Bugs
**Fix**: Start at the UI. The user sees the screen, not the DB.

### ❌ Changing Code Without Reproducing
**Fix**: Reproduce the issue first, then trace the data flow from the screen backward.

### ❌ Only Checking One Layer
**Fix**: A silent 500 from the BE looks like a missing FE feature. Always correlate.

## Checklist

[ ] UI problem described (page, element, expected vs actual)
[ ] FE: component, API call, DevTools checked
[ ] BE: route, service, logs checked
[ ] DB: schema, query, data checked
[ ] Fix verified on the same screen
[ ] No new errors introduced
