---
name: git-commit
description: >
  Draft Git commit messages using Conventional Commits with a fixed emoji per type, optional
  scope, and optional body/footer. Use when the user asks to commit, write a message, push, or
  normalize history. Produces copy-paste-ready commit message strings.
  Trigger phrases: "commit code", "git commit", "conventional commit", "commit message",
  "đặt commit", "commit có emoji", "chuẩn commit".
---

# Git Commit (Conventional Commits + Emoji)

## Purpose

Guide the agent to write a single-line subject plus optional body/footer that follows the project's emoji + Conventional Commits convention, with exactly one emoji per type at the start of the subject for faster scanning in Git history.

Output: A commit message string ready for `git commit -m "..."` or multiple `-m` flags for body/footer.

Do NOT use this skill when: the user only needs a quick amend without caring about format; or the team forbids emoji in the subject.

## Workflow

1. **Read** the change set (`git status`, `git diff --staged`) and identify **one** primary logical change per commit.
2. **Pick `type`** from the Types table; if unclear, prefer `refactor` or `chore` instead of mislabeling `feat` / `fix`.
3. **Pick `scope`** (module, package, area) — lowercase, short, no spaces; omit parentheses when there is no clear scope.
4. **Apply emoji** from the Emoji table; exactly one emoji at the start, then a single space, then the Conventional Commits portion.
5. **Write the short description** after the colon: imperative mood in English (add, fix, update), **no** trailing period, ~72 chars.
6. **Add body** when you must explain why or impact; **footer** for `Closes #123`, `BREAKING CHANGE:`, etc.
7. **Verify** no secrets included; do not stage `.env` / `node_modules`.

### Subject Format

```text
<emoji> <type>(<scope>): <short description>
```

Without scope: `<emoji> <type>: <short description>`

### Types & Emoji (project standard)

| `type` | Emoji | When to use |
|--------|-------|-------------|
| `feat` | ✨ | New feature |
| `fix` | 🐛 | Bug fix |
| `docs` | 📝 | Documentation only |
| `style` | 💄 | Formatting, no logic change |
| `refactor` | ♻️ | Restructure without feat/fix |
| `test` | ✅ | Add or fix tests |
| `chore` | 🔧 | Build, tooling, dependencies |
| `perf` | ⚡️ | Performance improvement |

## Examples

### Complete Example

**Input:** Add JWT refresh token support in the auth module.
**Output:** `✨ feat(auth): add jwt refresh token support`

### Failure / Edge Case

**Input:** Fix a small UI alignment bug, but labeled `feat` because a button moved.
**Wrong:** `✨ feat(ui): fix button alignment` — wrong type.
**Right:** `🐛 fix(ui): correct button alignment on mobile`
**Why:** `fix` + 🐛 reflects a bugfix, not a new feature.

## Anti-pattern

### ❌ Multiple Sentences or Intents in One Subject
**Fix**: Split commits or move secondary detail to the body.

### ❌ Two Emojis or Emoji Inside `type(scope):`
Bad: `feat✨(auth): add token`
**Fix**: One emoji at the **start** only: `✨ feat(auth): add token`

### ❌ Non-English Subject When Team Uses Imperative English
**Fix**: Keep the subject in English per project convention; put localized explanation in the body only if the team allows it.

## Stop Conditions

1. **Primary change unclear** — no diff or too many unrelated topics: ask whether to split commits or which scope to use.
2. **Secrets or forbidden files staged** — stop; do not suggest a message until removed.
3. **Team rules conflict** (e.g. "no emoji") — follow team rules, drop emoji, tell the user.

## Success Criteria

- Subject starts with exactly one emoji from the table
- Text after emoji matches `type(scope): description` or `type: description`
- No trailing period on the subject
- `type` matches the project table; `scope` is short and meaningful
- User gets a copy-paste string

## Checklist

[ ] Reviewed diff / list of staged files
[ ] Picked correct `type` + matching emoji
[ ] Subject is short, imperative English
[ ] No `.env`, secrets, or `node_modules`
[ ] PR/issue: add `Closes #…` footer when applicable
