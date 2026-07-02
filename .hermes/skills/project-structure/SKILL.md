---
name: project-structure
description: >
  Define and enforce the repository structure for full-stack projects: frontend (React/Vite),
  backend (Node.js + Python), database migrations, and shared configurations. Use when setting
  up new projects, adding new features, or reorganizing directories.
  Trigger phrases: "project structure", "folder layout", "how to organize", "add feature",
  "cấu trúc dự án", "thêm module".
---

# Project Structure

## Purpose

Enforce the canonical repository structure so developers and agents can navigate without guessing.

## Workflow

### 1. Repository Root

```
/
├── client/              # React + Vite frontend
├── server/
│   ├── app-server/      # Node.js Express/Fastify BE
│   └── ai-server/       # Python FastAPI AI server
├── docker/              # Docker configs
├── .hermes.md           # Project rules
├── .hermes/             # Hermes skills
```

### 2. Frontend (client/)

```
client/
├── src/
│   ├── features/        # Feature modules
│   │   ├── auth/
│   │   ├── users/
│   │   └── ...
│   ├── shared/          # Shared components, hooks, utils
│   ├── i18n/            # Translation resources
│   │   └── locales/
│   │       ├── en/
│   │       └── vi/
│   ├── layouts/         # Page layouts
│   ├── router/          # Route config
│   └── App.tsx
├── public/              # Static assets
├── index.html
├── vite.config.ts
├── tailwind.config.ts
└── tsconfig.json
```

### 3. Feature Module Pattern

```
features/users/
├── components/          # UI components (UserList, UserCard, UserForm)
├── hooks/               # Custom hooks (useUsers, useUserMutations)
├── services/            # API calls (user-service.ts)
├── store/               # Zustand store slices
├── types/               # Feature-specific types
├── i18n/                # Feature translations
│   ├── en.json
│   └── vi.json
└── pages/               # Page-level components
```

### 4. Backend (Node.js — app-server/)

```
server/app-server/
├── src/
│   ├── index.ts         # Entry point
│   ├── config/          # Env, constants
│   ├── routes/          # Route definitions
│   ├── controllers/     # Request handlers
│   ├── services/        # Business logic
│   ├── repositories/    # DB access
│   ├── middlewares/      # Auth, error, validation, logging
│   ├── validators/      # Zod schemas
│   ├── types/           # Shared TS types
│   ├── utils/           # Helpers
│   └── db/
│       ├── schema/      # Drizzle schema
│       └── migrations/  # Drizzle migrations
```

### 5. Backend (Python — ai-server/)

```
server/ai-server/
├── app/
│   ├── __init__.py
│   ├── main.py          # FastAPI app entry
│   ├── api/             # Route definitions
│   ├── core/            # Config, deps
│   ├── models/          # SQLAlchemy models
│   ├── schemas/         # Pydantic schemas
│   ├── services/        # Business logic
│   └── tasks/           # Celery/ARQ tasks
├── tests/
├── pyproject.toml
└── requirements/
```

## Adding a New Feature

1. If it touches both FE and BE: add feature folder in both `client/src/features/<feature>/` and `server/`.
2. Shared code (types, utils) that span features: place in `client/src/shared/` or `server/src/shared/`.
3. Tests: `*.test.ts` / `*.test.tsx` alongside the file being tested.

## Anti-pattern

### ❌ Deep Nesting (> 4 levels)
**Fix**: Keep max depth at 4. Extract to separate module if deeper.

### ❌ Mixing Concerns in One Folder
**Fix**: Components go in `components/`, hooks in `hooks/`, services in `services/`.

### ❌ Barrel Exports (`index.ts`) for Every Folder
**Fix**: Use barrel exports only when the folder has 3+ public exports that are imported together.

## Checklist

[ ] New feature follows `features/<name>/` pattern
[ ] FE components in `components/`, hooks in `hooks/`, services in `services/`
[ ] BE follows `routes → controllers → services → repositories` chain
[ ] Tests live alongside the file they test
[ ] No unnecessarily deep nesting
