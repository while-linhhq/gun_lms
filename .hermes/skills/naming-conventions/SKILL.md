---
name: naming-conventions
description: >
  Enforce consistent naming across frontend (React/TypeScript), backend (Node.js, Python),
  database (PostgreSQL), files, and directories. Use when creating new files, components,
  API endpoints, DB migrations, or reviewing naming consistency.
  Trigger phrases: "naming convention", "how to name", "tên file", "đặt tên",
  "file naming", "component naming".
---

# Naming Conventions

## Purpose

Consistent naming across the entire stack so developers and agents can locate anything by name alone.

## Workflow

### Frontend (TypeScript/React)

| What | Convention | Example |
|------|-----------|---------|
| Files/Dirs | kebab-case | `user-profile.tsx`, `auth-store.ts` |
| Components | PascalCase | `UserProfile`, `DataTable` |
| Hooks | camelCase, prefix `use` | `useUser`, `useDebounce` |
| Stores/Slices | camelCase, suffix `.store`/`.slice` | `auth.store.ts` |
| Queries | camelCase, prefix `use` | `useUsers` |
| CSS classes | Tailwind utility classes | (no custom classes unless necessary) |
| Props types | `ComponentNameProps` | `interface UserProfileProps` |
| Test files | `*.test.ts(x)` alongside source | `user-profile.test.tsx` |
| Enums/Consts | PascalCase key, UPPER_CASE value | `export const Role = { ADMIN: 'admin' }` |

### Backend (Node.js / TypeScript)

| What | Convention | Example |
|------|-----------|---------|
| Files | kebab-case | `user-service.ts`, `auth-routes.ts` |
| Classes/Functions | camelCase | `getUserById`, `createOrder` |
| Types/Interfaces | PascalCase | `UserResponse`, `ICreateOrder` |
| Routes | RESTful plural | `GET /api/v1/users/:id` |
| Query params | camelCase | `?page=1&pageSize=20` |

### Backend (Python)

| What | Convention | Example |
|------|-----------|---------|
| Files/Dirs | snake_case | `user_service.py`, `auth_routes.py` |
| Functions/Vars | snake_case | `get_user_by_id()` |
| Classes | PascalCase | `class UserService:` |
| FastAPI routes | suffix `_router` or `_routes` | `user_router` |
| Pydantic schemas | PascalCase | `class UserCreate:` |

### Database (PostgreSQL)

| What | Convention | Example |
|------|-----------|---------|
| Tables | snake_case, plural | `users`, `order_items` |
| Columns | snake_case | `created_at`, `full_name` |
| Indexes | `idx_<table>_<column>` | `idx_users_email` |
| Foreign Keys | `<column>_id` | `user_id`, `order_id` |

### Git

| What | Convention | Example |
|------|-----------|---------|
| Branches | `type/scope-description` | `feat/user-auth`, `fix/login-redirect` |
| Commits | `<emoji> <type>(<scope>): <desc>` | `✨ feat(auth): add JWT refresh` |

## Anti-pattern

### ❌ Mixed Naming in Same File
**Fix**: Pick one convention per language/file type and stick to it.

### ❌ Abbreviations That Aren't Obvious
**Fix**: Prefer full words: `usrSvc` → `userService`.

### ❌ `index.ts` for Every Folder
**Fix**: Use barrel exports only when folder has 3+ public exports used together.

## Checklist

[ ] FE files: kebab-case; components: PascalCase; hooks: `use` prefix
[ ] BE files: kebab-case (Node) / snake_case (Python)
[ ] Routes: RESTful plural
[ ] DB tables: snake_case plural
[ ] Branches: `type/scope-description`
