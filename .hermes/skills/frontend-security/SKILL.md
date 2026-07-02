---
name: frontend-security
description: >
  Browser-layer security: XSS prevention, CSRF-safe patterns, safe links, and secure UX patterns.
  Use when touching forms, HTML rendering, auth flows, or fetch wrappers in the frontend.
  Trigger phrases: "frontend security", "XSS", "CSRF", "secure form", "dangerouslySetInnerHTML",
  "bảo mật frontend".
---

# Frontend Security

## Purpose

Security at the frontend layer: XSS prevention, CSRF cooperation, and safe UX patterns.

## Workflow

### 1. XSS Prevention (Non-Negotiable)

**Hard Rules:**
- **Do not** use `innerHTML` / `dangerouslySetInnerHTML` with untrusted data
- Treat HTML from user input, CMS, query params, and third-party APIs as **untrusted** by default
- Prefer plain text rendering (React JSX escaping is safe)

**If You Must Render Rich HTML:**
- Only when the source is trusted **or** sanitized with DOMPurify
```tsx
import DOMPurify from 'dompurify';
const safeHtml = DOMPurify.sanitize(dirtyHtml);
return <div dangerouslySetInnerHTML={{ __html: safeHtml }} />;
```

**Additional Rules:**
- Never interpolate untrusted data into script-like contexts, `style` strings, or `href="javascript:..."`
- Validate protocol for user-provided URLs (allowlist `https:`, `mailto:`)

### 2. CSRF Cooperation

- Assume backend uses cookie-based auth unless stated otherwise
- For state-changing calls (POST/PUT/PATCH/DELETE), backend requires CSRF defense:
  - Synchronizer token, or
  - Cookie-to-header (double-submit)
- FE sends CSRF tokens in header when required (`X-CSRF-Token`)
- Don't build "silent" state-changing requests triggered automatically

### 3. Safe UX Patterns

- Confirm destructive actions; avoid one-click irreversible operations
- Auto-submitting forms from query params without user intent? No.
- External links: use `rel="noopener noreferrer"` for `target="_blank"`
- Never display raw error objects or stack traces to end users

## Anti-pattern

### ❌ Trusting All Input as Safe
**Fix**: Treat all external data as untrusted. Sanitize or escape at the boundary.

### ❌ One-Click Destructive Actions
**Fix**: Require confirmation for delete, irreversible state changes, payment.

### ❌ Exposing Stack Traces in Production
**Fix**: Log errors server-side; show user-friendly messages in UI.

## Checklist

[ ] No `dangerouslySetInnerHTML` with untrusted data
[ ] If rich HTML rendered, sanitized with DOMPurify
[ ] User-provided URLs validated (allowlisted protocols)
[ ] State-changing calls use CSRF token/header
[ ] Destructive actions require confirmation
[ ] `rel="noopener noreferrer"` on external links
[ ] No stack traces exposed to users
