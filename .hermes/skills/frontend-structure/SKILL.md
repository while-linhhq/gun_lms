---
name: frontend-structure
description: >
  Define the canonical React + Vite frontend architecture: feature-based module structure,
  shared components, i18n, and routing conventions. Use when setting up a new frontend project,
  adding features, or reorganizing the frontend codebase.
  Trigger phrases: "frontend structure", "react project layout", "feature module",
  "cấu trúc React", "Vite project".
---

# Frontend Structure (React + Vite)

## Purpose

Canonical folder structure and module organization for the React + Vite frontend.

## Workflow

### 1. Folder Structure

```
client/
├── src/
│   ├── features/           # Feature modules
│   │   ├── auth/
│   │   ├── users/
│   │   └── ...
│   ├── shared/             # Shared components, hooks, utils
│   │   ├── components/     # Reusable UI components
│   │   ├── hooks/          # Shared custom hooks
│   │   └── utils/          # Utility functions
│   ├── i18n/               # i18n bootstrap + locale files
│   │   ├── index.ts
│   │   └── locales/
│   │       ├── en/
│   │       └── vi/
│   ├── layouts/            # Page layouts
│   ├── router/             # React Router config
│   └── App.tsx
├── public/                 # Static assets
├── index.html
├── vite.config.ts
└── tailwind.config.ts
```

### 2. Feature Module Structure

```
features/<name>/
├── components/          # Feature-specific UI components
├── hooks/               # Feature-specific hooks
├── services/            # API calls
├── store/               # Zustand store slices
├── types/               # Feature-specific types
├── i18n/                # Feature-specific translations
│   ├── en.json
│   └── vi.json
└── pages/               # Page-level components (routes)
```

### 3. Conventions

- **1 component = 1 file** (except small components < 30 lines in same module)
- **Data access**: services/ → TanStack Query hooks → components
- **Loading/Error/Empty/Success states** required for every data view
- **Container/Presentational** not mandatory, but separate logic from render

### 4. Route Setup

```ts
// router/index.ts — flat or nested routes per feature
const routes = [
  { path: '/', element: <HomePage /> },
  { path: '/users', element: <UsersPage /> },
  { path: '/users/:id', element: <UserDetailPage /> },
];
```

## Anti-pattern

### ❌ Mixing Feature Code in `shared/`
**Fix**: `shared/` is for reusable, not feature-specific, code.

### ❌ Deep Folder Nesting (> 4 levels)
**Fix**: Extract to separate module when hierarchy exceeds 4 levels.

### ❌ Barrel Exports Everywhere
**Fix**: Use `index.ts` only when 3+ exports are imported together.

## Checklist

[ ] Feature modules in `features/<name>/`
[ ] Components in `components/`, hooks in `hooks/`, services in `services/`
[ ] No barrel exports without justification
[ ] States: loading, empty, error, success for data views
[ ] Route config in `router/`
