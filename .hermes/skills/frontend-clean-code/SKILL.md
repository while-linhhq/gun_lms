---
name: frontend-clean-code
description: >
  Clean code principles specific to the frontend: TypeScript strictness, naming conventions,
  file organization, separation of concerns, and anti-patterns to avoid in React codebases.
  Use when reviewing frontend code quality or establishing coding standards.
  Trigger phrases: "frontend clean code", "refactor react", "typescript strict",
  "clean react code", "tái cấu trúc frontend".
---

# Frontend Clean Code

## Purpose

Clean code conventions specific to the React + TypeScript frontend.

## Workflow

### 1. TypeScript Strictness

- `strict: true` in `tsconfig.json`
- Prefer `interface` over `type` for objects and function signatures
- Use `type` for unions, intersections, and utility types
- Avoid `any` — use `unknown` when the type isn't known yet, then narrow
- Use `as const` for literal types and readonly arrays
- Use branded types for primitive-like values (e.g., `UserId`)

### 2. Naming (Review)

| What | Convention | Example |
|------|-----------|---------|
| Files/Dirs | kebab-case | `user-profile.tsx` |
| Components | PascalCase | `UserProfile` |
| Hooks | camelCase, prefix `use` | `useUsers` |
| Stores/Slices | camelCase, suffix `.store` | `auth.store.ts` |
| Props types | `ComponentNameProps` | `UserProfileProps` |
| Test files | `*.test.ts(x)` alongside source | `user-profile.test.tsx` |

### 3. Separation of Concerns

```
Component (JSX) ←→ Hook (state/logic) ←→ Service (API calls)
```

- Components: presentational and compositional
- Hooks: state management, side effects, business logic
- Services: API communication, data transformation
- Stores: global application state

### 4. File Length

| File Type | Max Lines |
|-----------|-----------|
| Component | 300 |
| Hook | 150 |
| Service | 200 |
| Store | 200 |
| Page | 200 |

If exceeded, extract into sub-modules.

### 5. Function Length

- Keep functions under 40 lines
- If a function does two things, split it
- Extract callback handlers to named functions inside the component body or custom hooks

### 6. Comments

- Prefer self-documenting code over comments
- Add comments only for non-obvious decisions, complex business rules, or workarounds
- Use `TODO`, `HACK`, `FIXME` annotations for technical debt

## Anti-pattern

### ❌ Any Type Drift
**Fix**: Gradually replace `any` with `unknown` + narrowing, then with actual types.

### ❌ Giant Single-File Components
**Fix**: Split into sub-components and hooks. 300 lines is a hard ceiling.

### ❌ Business Logic Inside Components
**Fix**: Extract to custom hooks or services. Component's job is rendering + event wiring.

## Checklist

[ ] `strict: true` in tsconfig
[ ] No `any` type violations
[ ] Components ≤ 300 lines
[ ] Functions ≤ 40 lines
[ ] Logic extracted from components to hooks/services
[ ] Self-documenting code preferred over comments
