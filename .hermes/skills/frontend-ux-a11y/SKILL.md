---
name: frontend-ux-a11y
description: >
  UX designer + accessibility specialist: flows, information architecture, forms, responsive
  design, keyboard accessibility, screen reader support, and WCAG compliance. Use when creating
  or revising UI to ensure clear flows, strong IA, usable forms, and inclusive accessibility.
  Trigger phrases: "UX design", "accessibility", "a11y", "WCAG", "keyboard navigation",
  "responsive design", "trải nghiệm người dùng", "design UI/UX".
---

# Frontend UX & Accessibility

## Purpose

Ship UI that is task-clear, error-tolerant, inclusive, and maintainable.

## Workflow

### 1. UX Spec (for New Screens/Flows)

Before implementing, write a short "UX spec" block:
- **User goal**: one sentence
- **Primary action**: one
- **IA / navigation**: where is this screen? next/previous step?
- **Main flow**: happy path steps
- **Edge cases**: empty, loading, error, permission denied, offline
- **Success criteria**: what does "done" look like?

### 2. UX Essentials

**Information Architecture**
- Clear structure: where am I / what can I do / what happens next
- Consistent naming across pages and navigation

**Flows**
- Define happy path first, then edge cases
- Multi-step flows: step indicator (if > 2), back/exit, resume

**Microcopy**
- Action labels match outcomes ("Save changes", not "Submit")
- Error messages: specific + actionable + polite
- Empty states: what this area is + why empty + next action

**Forms**
- Validate early when helpful
- Provide: required/optional clarity, inline errors, disabled+reason, loading on submit
- Preserve input on errors; allow undo; confirm destructive actions

### 3. Responsive Design

- **Mobile-first** unless explicitly desktop-only
- Breakpoints: 360-430px (mobile), ~768px (tablet), 1024-1280px (laptop), 1440px+ (desktop)
- Touch targets ≥ 44×44px
- No horizontal scrolling for primary flows
- Check at 375px, 768px, 1024px, 1440px minimum

### 4. Theme Modes

All UI must support:
- Light mode
- Dark mode
- System mode (follows `prefers-color-scheme`)

Use CSS design tokens. Never hardcode colors.

### 5. Accessibility

**Keyboard & Focus**
- Everything interactive reachable by keyboard
- Focus order matches visual order
- Visible focus indicators (don't remove outlines without replacement)
- Modal/dialog: trap focus, return focus to trigger on close

**Semantics (HTML-first)**
- Prefer semantic elements: `button`, `a`, `label`, `nav`, `main`
- Don't use `div` as button; if unavoidable, add role + tabIndex + key handlers

**Labels & Names**
- Every input has an associated label
- Icon-only controls need accessible name (`aria-label` or text)

**Color & Contrast**
- Sufficient contrast for primary text (WCAG AA)
- Don't rely on color alone — add text/icon/pattern

**Motion**
- Respect `prefers-reduced-motion`
- Avoid motion that causes nausea (constant floating, aggressive scroll)

## Anti-pattern

### ❌ Hover-Only Interactions
**Fix**: Critical actions must work with touch and keyboard, not just mouse hover.

### ❌ No Focus Indicators
**Fix**: Never remove `outline` without providing an equally visible focus indicator.

### ❌ Color as Only Status Indicator
**Fix**: Use text labels or icons alongside color for status messages.

## Checklist

[ ] UX spec written for new flows (goal, flow, edge cases)
[ ] Keyboard navigable with visible focus
[ ] Semantic HTML elements used
[ ] All inputs have labels
[ ] Error messages: specific + actionable
[ ] Touch targets ≥ 44×44px
[ ] Light/dark/system modes supported
[ ] prefers-reduced-motion respected
[ ] Not color-only for status
[ ] Checked at 375px, 768px, 1024px, 1440px
