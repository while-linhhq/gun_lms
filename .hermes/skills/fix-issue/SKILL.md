---
name: fix-issue
description: >
  Follow a structured workflow to diagnose and fix bugs or issues: reproduce, isolate root cause,
  write a failing test, implement fix, verify. Use when the user reports a bug, unexpected
  behavior, error message, or test failure.
  Trigger phrases: "fix this bug", "something is broken", "error occurs when",
  "this doesn't work", "sửa lỗi", "bug", "crashes".
---

# Fix Issue

## Purpose

Systematic debug-and-fix workflow: reproduce → isolate → test → fix → verify.
Prevents rushing to solutions before understanding the root cause.

## Workflow

### Step 1 — Reproduce
- Ask for exact steps to reproduce, including input, environment, and expected vs actual output.
- If possible, reproduce locally or from logs.
- Collect: error message, stack trace, relevant logs, HTTP request/response.

### Step 2 — Isolate Root Cause
- Check error logs (server: Pino logs, FE: browser console/network).
- Check recent changes (`git log --oneline -10`, `git diff HEAD~1`).
- Binary search approach: comment out blocks / test hypotheses.
- For BE: check request params, controller logic, service, DB query.
- For FE: check component, hook, API call, store.

### Step 3 — Write a Failing Test
- Create a minimal test that reproduces the bug (unit or integration).
- Verify the test fails before fixing.

### Step 4 — Implement Fix
- Make the minimal change to fix the root cause.
- Do NOT fix unrelated issues in the same change.
- Run existing tests to ensure no regression.

### Step 5 — Verify
- Confirm the failing test now passes.
- Run the full project test suite.
- Manually test the scenario that was broken.
- Check for regressions in adjacent features.

### Step 6 — Commit
- Use project commit convention.
- Include: `type`, scope, description.
- Reference issue number in footer if applicable.

## Anti-pattern

### ❌ Changing Without Reproducing
**Fix**: Never guess. If you can't reproduce, ask for more details or add logging.

### ❌ Fixing Symptoms, Not Root Cause
**Fix**: Always trace back to the root cause (wrong type, missing null check, wrong query, etc.).

### ❌ Fixing Multiple Things in One PR
**Fix**: One bug = one fix = one commit/PR.

## Stop Conditions

1. **Cannot reproduce** — ask for exact steps, screenshots, or logs; add debug logging to help reproduction.
2. **Root cause outside scope** — bug is in a dependency or third-party service — document workaround and escalate.
3. **Fix introduces regression** — revert, document conflicting constraints, ask for design input.

## Success Criteria

- Failing test created and passes after fix
- No regressions in existing tests
- Root cause documented
- User scenario verified working

## Checklist

[ ] Steps to reproduce documented
[ ] Root cause identified and stated
[ ] Failing test written (when practical)
[ ] Minimal fix applied
[ ] Existing tests still pass
[ ] Fix committed with correct message format
