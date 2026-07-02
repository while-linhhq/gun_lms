---
name: fastapi-backend
description: >
  Guide for Python FastAPI backend development: project structure, async routes, Pydantic
  schemas, dependency injection, error handling, and background tasks. Use when building or
  modifying the Python AI server (server/ai-server/).
  Trigger phrases: "fastapi backend", "fastapi route", "python api", "ai server",
  "fastapi service", "Pydantic schema".
---

# Python FastAPI Backend

## Purpose

Conventions for building the Python FastAPI AI server (server/ai-server/).

## Workflow

### 1. Project Structure

```
server/ai-server/
├── app/
│   ├── __init__.py
│   ├── main.py              # FastAPI app creation, lifespan, CORS
│   ├── config.py            # Settings via pydantic-settings
│   ├── api/
│   │   ├── __init__.py
│   │   └── v1/              # Versioned routers
│   │       ├── __init__.py
│   │       ├── users.py
│   │       └── health.py
│   ├── core/
│   │   ├── dependencies.py  # Shared FastAPI dependencies
│   │   ├── exceptions.py    # Custom exception classes
│   │   └── middleware.py    # Custom middleware
│   ├── models/              # SQLAlchemy models
│   ├── schemas/             # Pydantic request/response models
│   ├── services/            # Business logic
│   └── tasks/               # Celery/ARQ background tasks
├── tests/
├── pyproject.toml
└── requirements/
```

### 2. Route Example

```python
from fastapi import APIRouter, Depends
from app.schemas.user import UserCreate, UserResponse
from app.services.user_service import UserService
from app.core.dependencies import get_db

router = APIRouter(prefix="/users", tags=["users"])

@router.post("/", response_model=UserResponse, status_code=201)
async def create_user(
    data: UserCreate,
    service: UserService = Depends(),
):
    return await service.create(data)
```

### 3. Pydantic Schemas

```python
from pydantic import BaseModel, EmailStr

class UserCreate(BaseModel):
    email: EmailStr
    password: str
    full_name: str

class UserResponse(BaseModel):
    id: int
    email: str
    full_name: str
    role: str
    created_at: str
```

### 4. Dependency Injection

```python
from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

# DB session dependency
async def get_db(request: Request) -> AsyncSession:
    async with request.app.state.db_session() as session:
        yield session

# Service dependency
class UserService:
    def __init__(self, db: AsyncSession = Depends(get_db)):
        self.db = db
```

### 5. Error Handling

```python
from fastapi import HTTPException
from app.core.exceptions import AppException

# Custom exception
class NotFoundException(AppException):
    def __init__(self, detail: str = "Resource not found"):
        super().__init__(status_code=404, code="NOT_FOUND", detail=detail)

# Exception handler in main.py
@app.exception_handler(AppException)
async def app_exception_handler(request, exc: AppException):
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": {"code": exc.code, "message": exc.detail}},
    )
```

### 6. Background Tasks

```python
from fastapi import BackgroundTasks

async def send_welcome_email(user_id: int):
    # email logic here
    pass

@router.post("/users")
async def create_user(data: UserCreate, background_tasks: BackgroundTasks):
    user = await service.create(data)
    background_tasks.add_task(send_welcome_email, user.id)
    return user
```

For heavy tasks: use Celery or ARQ instead.

## Anti-pattern

### ❌ Sync Blocking Code in Async Routes
**Fix**: Use async DB drivers (`asyncpg`, `httpx`, `aiofiles`). Blocking code blocks the whole event loop.

### ❌ Business Logic in Route Functions
**Fix**: Routes only handle HTTP concerns. Business logic belongs in `services/`.

### ❌ No Type Annotations
**Fix**: All function signatures must have type annotations. FastAPI uses them for validation and docs.

## Checklist

[ ] Routes in `api/v1/` with proper `prefix` + `tags`
[ ] Pydantic schemas for all request/response models
[ ] Dependencies (DB session, auth) via `Depends()`
[ ] Custom exception classes + global exception handler
[ ] Async I/O throughout (no blocking calls in async routes)
[ ] Background tasks for non-critical work
