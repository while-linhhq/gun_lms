---
name: frontend-performance
description: >
  Frontend performance optimization: Core Web Vitals (LCP, INP, CLS), bundle size, code splitting,
  image optimization, and performance budgets. Use when diagnosing slow pages, optimizing load time,
  or setting up performance monitoring.
  Trigger phrases: "performance optimization", "LCP", "Core Web Vitals", "bundle size",
  "load time", "performance budget", "tối ưu tốc độ".
---

# Frontend Performance

## Purpose

Optimizing Core Web Vitals, reducing JS cost, and enforcing performance budgets.

## Workflow

### 1. Measure First (No Blind Optimization)

- **Field data** (real users): Web Vitals API / CrUX
- **Lab data** (debug): Lighthouse, PageSpeed Insights, Chrome DevTools Performance

Fix field regressions first. Use lab to reproduce and validate.

### 2. Core Web Vitals Targets

| Metric | Good | Tool |
|--------|------|------|
| LCP (loading) | ≤ 2.5s | Lighthouse |
| INP (interactivity) | ≤ 200ms | DevTools Performance |
| CLS (visual stability) | ≤ 0.1 | Lighthouse |

### 3. Optimization Playbook

#### Reduce JS Cost
- Code-split by route and heavy feature blocks
- Lazy-load non-critical UI (below-fold, modals, charts)
- Avoid large libraries for small tasks
- Virtualize large lists

#### Images (often #1 LCP lever)
- Modern formats: AVIF / WebP
- Responsive `srcset/sizes`
- Lazy-load below-fold images
- LCP image: appropriately sized, not blocked by JS, preloaded when needed

#### Improve INP
- Keep interaction handlers minimal
- Batch state updates
- Avoid effect-driven "sync loops"
- Virtualize large lists/tables

#### Improve CLS
- Reserve space for images/media (width/height/aspect-ratio)
- Don't insert content above existing content without reserved space
- Careful with late-loading fonts

### 4. Performance Budgets

Define and enforce:
- Bundle budgets (per route / entry)
- Image weight budgets (hero/LCP asset)
- Lighthouse budgets (score + key audits)

Use Lighthouse CI with `budgetsFile` configuration.

## Anti-pattern

### ❌ Optimizing Without Measuring
**Fix**: Always check Lighthouse or field data before investing time in optimization.

### ❌ Premature Code Splitting
**Fix**: Split at route boundaries first. Don't lazy-load above-fold critical UI.

### ❌ Ignoring CLS
**Fix**: CLS is often fixable with simple CSS (width/height on images, min-height on dynamic sections).

## Checklist

[ ] Baseline metrics collected (Lab + field if available)
[ ] LCP target ≤ 2.5s
[ ] INP target ≤ 200ms
[ ] CLS target ≤ 0.1
[ ] Images use modern formats + responsive sizes
[ ] Code splitting at route boundaries
[ ] Performance budgets configured
[ ] CI enforces budgets (Lighthouse CI)
