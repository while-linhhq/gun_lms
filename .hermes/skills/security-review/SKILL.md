---
name: security-review
description: >
  Perform a thorough security audit of the codebase and produce a prioritized report
  (Critical/High/Medium/Low) with file/line pointers. Focus on secrets exposure, authn/authz
  gaps, injection risks (SQL/command/code), unsafe eval/dynamic execution, insecure cookies and
  headers, overly broad CORS, dependency vulnerabilities, and sensitive data leakage in logs.
  Trigger phrases: "security review", "security audit", "check for vulnerabilities",
  "is this code safe", "bảo mật", "kiểm tra bảo mật".
---

# Security Review

## Purpose

Systematically scan the codebase for security vulnerabilities and produce a prioritized report with clear file:line references.

## Workflow

### 🔴 Critical (Check First)
- Hardcoded secrets, API keys, passwords in source files
  ```bash
  grep -r "password\s*=\s*['\"]" src/
  grep -r "api_key\s*=\s*['\"]" src/
  ```
- `.env` files accidentally committed
  ```bash
  git log --all --full-history -- .env
  ```
- SQL injection via string concatenation
- `eval()` or `new Function()` with user input

### 🟡 High Priority
- Missing authentication on protected routes
- Missing authorization (privilege escalation)
- Passwords stored in plain text
- JWT secrets too short or exposed
- No rate limiting on auth endpoints
- Missing input validation

### 🟢 Medium Priority
- Missing security headers — run Helmet scan
- CORS configured too broadly (`origin: *`)
- Dependencies with known vulnerabilities (`npm audit`, `pip audit`)
- Sensitive data in logs
- Missing HTTPS enforcement

### ℹ️ Low / Informational
- Error messages revealing stack traces to client
- Missing CSP headers
- Cookie security flags (HttpOnly, Secure, SameSite)

## Output Format

```
# Security Review Report

## Critical Issues
[file:line references]

## High Priority Issues
[file:line references]

## Recommendations
[Prioritized action items]
```

## Commands

```bash
# Dependency audit
npm audit --audit-level=moderate

# Check for secret patterns
grep -rn --include="*.js" --include="*.ts" \
  -E "(password|secret|api_key|token)\s*=\s*['\"][^'\"]{8,}" src/

# Check committed secrets
git log --all --full-history --diff-filter=A -- .env* 2>/dev/null
```

## Anti-pattern

### ❌ Only Automated Checks
**Fix**: Automated grep/npm audit is necessary but insufficient — also review auth logic, session handling, and business logic flows manually.

### ❌ Ignoring Low-Severity Findings
**Fix**: Low-severity items (missing headers, cookie flags) are easy to batch-fix and prevent future issues. Don't skip them.

### ❌ Secret Check Only at End
**Fix**: Run secret scanning early. If secrets are committed, the review should stop until they're rotated.

## Stop Conditions

1. **No code paths provided** — ask which files, directories, or features to review.
2. **Secrets found in committed code** — stop and urge rotation before continuing.
3. **Third-party dependency known vuln with CVE ≥ 9.0** — warn separately and recommend immediate upgrade.

## Success Criteria

- Coverage: secrets, injection, authn/authz, headers, CORS, dependencies, logging
- Every finding has: severity, file:line, description, impact, remediation
- No false positives without explanation
- Commands to reproduce findings are included

## Checklist

[ ] Secrets scanned (source + git history)
[ ] SQL injection via string concat checked
[ ] XSS sinks reviewed (dangerouslySetInnerHTML, innerHTML)
[ ] Auth routes verified (no missing guards)
[ ] JWT handling reviewed
[ ] CORS config checked
[ ] npm/pip audit run
[ ] Cookie flags verified (HttpOnly, Secure, SameSite)
[ ] Error responses don't leak stack traces
[ ] Report delivered with severity levels
