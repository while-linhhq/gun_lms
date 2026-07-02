---
name: api-conventions
description: >
  Enforce REST API design conventions: versioning, naming, status codes, error format,
  pagination, authentication. Use when designing new endpoints, reviewing API contracts,
  or building API clients.
  Trigger phrases: "API design", "REST endpoint", "api endpoint", "thiết kế API",
  "API convention", "new route".
---

# API Conventions

## Purpose

Consistent REST API design across all backend services. These conventions apply to both Node.js (app-server) and Python FastAPI (ai-server).

## Workflow

### 1. URL Structure

```
/api/v1/<resource>[/<id>][/<sub-resource>]
```

Examples:
- `GET /api/v1/users` — list users
- `GET /api/v1/users/:id` — get one user
- `POST /api/v1/users` — create user
- `PATCH /api/v1/users/:id` — update user (partial)
- `DELETE /api/v1/users/:id` — delete user
- `GET /api/v1/users/:id/orders` — sub-resource

### 2. HTTP Methods & Semantics

| Method | Action | Idempotent | Body |
|--------|--------|-----------|------|
| GET | Read | ✅ | No |
| POST | Create | ❌ | Yes |
| PUT | Replace | ✅ | Yes |
| PATCH | Partial update | ✅ | Yes |
| DELETE | Delete | ✅ | No (or optional) |

### 3. Status Codes

| Code | Meaning |
|------|---------|
| 200 OK | Success (GET, PATCH) |
| 201 Created | Success (POST) |
| 204 No Content | Success (DELETE) |
| 400 Bad Request | Invalid input |
| 401 Unauthorized | Missing/invalid auth |
| 403 Forbidden | Authenticated but not allowed |
| 404 Not Found | Resource doesn't exist |
| 409 Conflict | Duplicate / state conflict |
| 422 Unprocessable | Validation error |
| 429 Too Many Requests | Rate limit |
| 500 Internal | Server error |

### 4. Response Format

**Success (single):**
```json
{
  "data": { ... }
}
```

**Success (list):**
```json
{
  "data": [ ... ],
  "pagination": {
    "page": 1,
    "pageSize": 20,
    "total": 100,
    "totalPages": 5
  }
}
```

**Error:**
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable message",
    "details": { "field": "email", "issue": "invalid format" }
  }
}
```

### 5. Pagination (GET list endpoints)

Query params: `?page=1&pageSize=20&sortBy=name&sortOrder=asc`
- `page`: 1-indexed
- `pageSize`: default 20, max 100
- `sortBy`: camelCase field name
- `sortOrder`: `asc` or `desc` (default `asc`)

Response pagination metadata in `pagination` field.

### 6. Filtering

- Use query params: `?status=active&role=admin`
- For ranges: `?createdAt[gte]=2024-01-01&createdAt[lte]=2024-12-31`
- For search: `?q=searchterm`

### 7. Authentication

- JWT Bearer token in `Authorization` header: `Authorization: Bearer <token>`
- Token includes: `sub` (userId), `role`, `iat`, `exp`
- Refresh token: `POST /api/v1/auth/refresh`

### 8. Validation

- Zod (Node.js) / Pydantic (Python) at the route boundary
- Never trust client input — validate schema on every state-changing endpoint

### 9. Versioning

- URL prefix: `/api/v1/`
- When breaking changes are needed: `/api/v2/`
- Deprecate old version for at least one release cycle

## Anti-pattern

### ❌ Verbs in URLs (`/api/v1/getUsers`, `/api/v1/deleteUser`)
**Fix**: Use HTTP methods + resource names: `DELETE /api/v1/users/:id`.

### ❌ Inconsistent Error Format
**Fix**: Always return `{ error: { code, message } }` — never plain text or HTML.

### ❌ Returning 200 for Validation Errors
**Fix**: Use 400 or 422 for input errors, not 200 with `{ success: false }`.

## Checklist

[ ] URL follows `/api/v1/<resource>` pattern
[ ] HTTP method matches action (GET-read, POST-create, PATCH-update, DELETE-delete)
[ ] Error format: `{ error: { code, message } }`
[ ] List endpoints use pagination params
[ ] Auth endpoints have rate limiting
[ ] Input validated at route boundary (Zod/Pydantic)
