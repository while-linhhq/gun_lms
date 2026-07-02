---
name: testing
description: >
  Guide for testing strategy: unit (Vitest/Jest), integration, and E2E (Playwright). Use when
  writing tests, reviewing test coverage, or setting up test infrastructure.
  Trigger phrases: "write tests", "unit test", "integration test", "test coverage",
  "testing strategy", "e2e test", "kiểm thử".
---

# Testing

## Purpose

Define the testing strategy, tools, and conventions for the project.

## Workflow

### 1. Test Pyramid

| Level | What | Tools | Speed |
|-------|------|-------|-------|
| Unit | Business logic, pure functions, hooks | Vitest (FE), Jest (Node) | Fast |
| Integration | API endpoints, DB interactions, services | Supertest / httpx | Medium |
| E2E | Full user flows, browser, critical paths | Playwright | Slow |

### 2. File Layout

- Test files: `*.test.ts` or `*.test.tsx`
- **Alongside** the file they test — not in a separate `__tests__/` folder

```
features/users/
├── UserList.tsx
├── UserList.test.tsx
└── useUsers.ts
```

### 3. Unit Test Convention

```ts
import { describe, it, expect } from 'vitest';
import { calculateDiscount } from './pricing';

describe('calculateDiscount', () => {
  it('returns full price when quantity < 10', () => {
    expect(calculateDiscount(100, 5)).toBe(100);
  });

  it('applies 10% discount when quantity >= 10', () => {
    expect(calculateDiscount(100, 10)).toBe(90);
  });
});
```

### 4. Integration Test (FastAPI)

```python
import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app

@pytest.mark.asyncio
async def test_create_user():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.post("/api/v1/users", json={"email": "test@test.com"})
        assert res.status_code == 201
```

### 5. What to Test

- **Critical paths**: auth, payment, core business logic, data export
- **Edge cases**: empty states, validation failures, null/undefined inputs, concurrent access
- **Error handling**: 4xx/5xx responses, DB failures, external service timeouts
- **Do NOT test**: third-party library behavior, trivial getters/setters, internal implementation details

### 6. Mocking Strategy

- Mock external services (HTTP, email, file storage)
- Do NOT mock database queries in integration tests (use test DB)
- Use `vi.mock()` (Vitest) or `unittest.mock` (Python)

## Anti-pattern

### ❌ Covering Only Happy Path
**Fix**: Every test suite should include at least one error case.

### ❌ Over-Mocking
**Fix**: If every test has 5+ mocks, the code may be too coupled. Integration tests with a real DB catch more real bugs.

### ❌ No Test for Bug Fixes
**Fix**: Every bug fix must include a test that reproduces the bug and passes after the fix.

## Checklist

[ ] Tests live alongside source files (`*.test.ts`)
[ ] Unit tests cover pure functions and business logic
[ ] Integration tests cover API endpoints with real DB
[ ] E2E tests cover critical user flows
[ ] Bug fixes include a regression test
[ ] CI runs the full test suite on every PR
