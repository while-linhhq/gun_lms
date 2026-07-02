---
name: python-pattern
description: >
  Guides Python architecture decisions: framework choice (FastAPI, Django, Flask), async vs sync,
  type hints, project layout, background tasks, error handling, and testing. Teaches decision-making
  rather than copy-paste patterns. Use when designing or refactoring Python backends.
  Trigger phrases: "Python API", "FastAPI vs Django", "async Python", "structure Python project",
  "Python backend", "thiết kế API Python", "chọn framework Python".
---

# Python Patterns

> Python development principles and decision-making for production-style services.
> Learn to THINK, not memorize patterns.

## When to Use

Use this skill when making Python architecture decisions, choosing frameworks, designing async patterns, or structuring Python projects.

## Workflow

### 1. Framework Selection

```
What are you building?
├── API-first / Microservices → FastAPI (async, modern)
├── Full-stack web / CMS / Admin → Django (batteries-included)
├── Simple / Script / Learning → Flask (minimal, flexible)
├── AI/ML API serving → FastAPI (Pydantic, async, uvicorn)
└── Background workers → Celery + any framework
```

### 2. Async vs Sync

| Scenario | Approach |
|----------|----------|
| I/O-bound (DB, HTTP, file) | `async def` |
| CPU-bound | `def` + multiprocessing |
| Simple scripts | `def` |
| Legacy codebase | `def` |
| Team unfamiliar with async | `def` first, migrate later |

Rule: I/O-bound → async; CPU-bound → sync + multiprocessing. Don't mix carelessly.

### 3. Type Hints

- **Always type**: function parameters, return types, class attributes, public APIs
- **Can skip**: local variables (let inference work), one-off scripts
- Use PEP 604 syntax (`str | None` instead of `Optional[str]`) on Python 3.10+
- Use Pydantic v2 for request/response validation and serialization

### 4. Project Structure

```
Small project:
├── main.py
├── utils.py
└── requirements.txt

Medium API (FastAPI):
├── app/
│   ├── __init__.py
│   ├── main.py
│   ├── models/
│   ├── routes/
│   ├── services/
│   └── schemas/
├── tests/
└── pyproject.toml
```

### 5. Error Handling

- Create custom exception classes
- Register exception handlers in FastAPI (`@app.exception_handler`)
- Return consistent error format: `{ error: { code, message, details? } }`
- Log without exposing internals; never send stack traces to client

### 6. Background Tasks

| Solution | Best For |
|----------|----------|
| FastAPI BackgroundTasks | Simple in-process tasks |
| Celery | Distributed, complex workflows |
| ARQ | Async, Redis-based |
| RQ | Simple Redis queue |

### 7. Testing

```python
@pytest.mark.asyncio
async def test_endpoint():
    async with AsyncClient(app=app, base_url="http://test") as client:
        response = await client.get("/api/v1/users")
        assert response.status_code == 200
```

## Anti-pattern

### ❌ Django for Simple APIs
**Fix**: FastAPI is lighter and faster for pure API workloads.

### ❌ Sync Libraries in Async Code
**Fix**: Use `httpx` (not `requests`), `asyncpg` (not `psycopg2`), `aiofiles` (not `open`).

### ❌ Skipping Type Hints for Public APIs
**Fix**: Public functions and API schemas must have explicit type annotations.

### ❌ Mixing Async and Sync Carelessly
**Fix**: Either all async or all sync per service. If mixing, use `run_in_executor` consciously.

## Checklist

[ ] Framework chosen based on context (not just default)
[ ] Async/sync decision justified
[ ] Type hints on public APIs
[ ] Project structured by feature or layer
[ ] Error handling with consistent format
[ ] Background tasks selected based on complexity
[ ] Tests use pytest + httpx (async)
