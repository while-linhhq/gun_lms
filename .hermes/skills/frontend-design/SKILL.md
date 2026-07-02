---
name: frontend-design
description: >
  Creative director for initial webapp visual direction. Invoke when shaping a new UI or major
  redesign to decide style, palette, typography (Vietnamese + English safe), and motion, then
  translate them into consistent design tokens. Provides reference catalogs for style directions
  and color palettes.
  Trigger phrases: "design system", "UI design", "visual direction", "theme tokens",
  "color palette", "typography", "thiết kế giao diện", "phong cách UI".
---

# Frontend Design

## Purpose

Act as creative director for new UI surfaces or major redesigns. Decide aesthetic direction, produce design tokens, and ensure bilingual (VN + EN) support.

## Applicability

- **Strongly apply**: new webapp, new major UI surface, redesign, theme/tokens setup
- **Lightly apply**: feature work in an established design system (preserve existing direction)
- **Do not apply**: bugfix-only, refactors, backend-only, performance/hotfix tasks

## Workflow

### Step 1 — Understand Context

Before coding, determine:
- **Purpose**: what problem does this interface solve?
- **Tone**: choose one extreme direction (minimal, chaotic, retro, luxury, etc.)
- **Constraints**: technical, accessibility, brand
- **Differentiation**: what makes it unforgettable?

### Step 2 — Choose Direction

Pick from reference catalog (see Output section) or justify a custom choice:

- **Style**: 1 primary style
- **Palette**: 1 primary palette direction
- **Motion profile**: MO-UTILITY / MO-SUBTLE / MO-THEATRICAL
- **Typography pack**: Display + Body with Vietnamese + English support

### Step 3 — Produce Design Tokens

```css
:root {
  /* Colors */
  --bg: #ffffff;
  --surface: #f5f5f5;
  --text: #111111;
  --muted: #666666;
  --primary: #3b82f6;
  --accent: #f59e0b;
  --border: #e5e5e5;
  --shadow: rgba(0, 0, 0, 0.1);

  /* Typography */
  --font-display: 'Inter', 'Be Vietnam Pro', sans-serif;
  --font-body: 'Inter', 'Be Vietnam Pro', sans-serif;
  --font-mono: 'JetBrains Mono', monospace;

  /* Spacing */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-6: 24px;
  --space-8: 32px;
  --space-12: 48px;
  --space-16: 64px;

  /* Motion */
  --duration-fast: 150ms;
  --duration-normal: 300ms;
  --easing-default: ease-in-out;
}
```

### Step 4 — Define Interaction States

- Buttons: hover, active, focus, disabled
- Forms: input focus, error, help text, disabled
- Feedback: loading (skeleton/spinner), empty state, toast/alert

### Step 5 — Implement

Build production-grade code that is visually striking, cohesive, and meticulously refined.

## Reference Catalog (Quick Reference)

### Style Directions

| # | Style | Primary Feel |
|---|-------|-------------|
| 1 | Flat design | Simple, modern, friendly |
| 2 | Minimalism | Premium, clean, professional |
| 3 | Brutalism | Bold, rebellious, distinctive |
| 4 | Glassmorphism | High-tech, premium, OS-like |
| 5 | Bento grid | Modern, modular, scannable |
| 6 | Editorial / Magazine | Artistic, storytelling |

### Palette Directions

| # | Palette | Primary Mood |
|---|---------|-------------|
| 1 | Neutral + accent | Clean, professional, safe |
| 2 | Cool tones (blues/greens) | Calm, trustworthy, professional |
| 3 | Warm tones (reds/oranges) | Energy, urgency, action-oriented |
| 4 | Monochrome | Clean, minimal, focused |
| 5 | High-contrast | Crisp, readable, accessible |

## Anti-pattern

### ❌ Generic AI Aesthetics (Inter + purple + white)
**Fix**: Make bold, context-specific choices. Every design should feel unique.

### ❌ Skipping Tokens
**Fix**: Never hardcode colors/spacing/typography. Always use CSS variables.

### ❌ Ignoring Vietnamese Diacritics
**Fix**: Verify chosen fonts render Vietnamese cleanly. Add fallback chain.

## Checklist

[ ] Style direction chosen and documented
[ ] Color palette chosen and tokenized
[ ] Motion profile selected
[ ] Typography verified for VN + EN
[ ] Design tokens defined (colors, spacing, radius, shadows, motion)
[ ] Interaction states covered (hover, focus, disabled, error, loading)
[ ] Responsive plan documented
[ ] prefers-reduced-motion respected
