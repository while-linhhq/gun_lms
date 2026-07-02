---
name: nodejs-backend
description: >
  Guide for Node.js/Express/Fastify backend development: project structure, middleware, routes,
  services, repositories, validation, and error handling. Use when building or modifying the
  Node.js backend (server/app-server/).
  Trigger phrases: "nodejs backend", "express route", "fastify server", "backend service",
  "Node.js API", "server side".
---

# Node.js Backend (Express / Fastify)

## Purpose

Conventions and patterns for building the Node.js backend server (server/app-server/).

## Workflow

### 1. Project Structure

```
server/app-server/src/
├── index.ts              # Entry point: create app, listen
├── config/               # Environment variables, constants
├── routes/               # Route definitions
├── controllers/          # Request handlers (parse input, call services, send response)
├── services/             # Business logic (no HTTP awareness)
├── repositories/         # Database access (Drizzle ORM)
├── middlewares/           # Auth, error handler, validation, request logging
├── validators/           # Zod schemas
├── types/                # Shared TypeScript types
├── utils/                # Helper functions
└── db/
    ├── schema/           # Drizzle table definitions
    └── migrations/       # Drizzle generated SQL migrations
```

### 2. Request → Response Flow

```
Route → Middleware (auth, validation) → Controller → Service → Repository → DB
```

- **Route**: defines HTTP method + path → delegates to controller
- **Middleware**: auth check, input validation (Zod), request logging
- **Controller**: parse request params/body, call service, format response
- **Service**: business logic, orchestration, error handling
- **Repository**: data access via Drizzle ORM

### 3. Route Example

```ts
import { Router } from 'express';
import { UserController } from '@/controllers/user-controller';
import { authenticate } from '@/middlewares/auth-middleware';
import { validate } from '@/middlewares/validate-middleware';
import { createUserSchema } from '@/validators/user-validator';

const router = Router();

router.get('/', authenticate, UserController.list);
router.get('/:id', authenticate, UserController.getById);
router.post('/', authenticate, validate(createUserSchema), UserController.create);
router.patch('/:id', authenticate, validate(updateUserSchema), UserController.update);
router.delete('/:id', authenticate, UserController.delete);

export default router;
```

### 4. Error Handling

- Use a centralized error handler middleware
- Custom error classes: `AppError`, `NotFoundError`, `ValidationError`, `AuthError`

```ts
// Custom error class
export class AppError extends Error {
  constructor(public statusCode: number, public code: string, message: string) {
    super(message);
  }
}

// Error handler middleware
export function errorHandler(err: Error, req: Request, res: Response, next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: { code: err.code, message: err.message }
    });
  }
  // Unexpected error
  logger.error({ err, reqId: req.id }, 'Unhandled error');
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
}
```

### 5. Validation (Zod)

```ts
import { z } from 'zod';

export const createUserSchema = z.object({
  body: z.object({
    email: z.string().email(),
    password: z.string().min(8),
    fullName: z.string().min(1),
  }),
});
```

### 6. Authentication

- JWT middleware extracts user from Bearer token
- Attach user to `req` (extend Express Request type)
- Role-based access in controller or dedicated middleware

## Anti-pattern

### ❌ Business Logic in Controllers
**Fix**: Controllers only parse input and format output. Logic goes in services.

### ❌ Direct DB Calls in Controllers
**Fix**: Data access goes through repositories, not directly from controllers.

### ❌ No TypeScript Strict Mode
**Fix**: Enable `strict: true` in `tsconfig.json`. Avoid `any`.

## Checklist

[ ] Routes follow RESTful conventions
[ ] Controllers are thin (no business logic)
[ ] Services handle business logic
[ ] Repositories handle data access
[ ] Zod validation at route boundary
[ ] Centralized error handler middleware
[ ] Auth middleware on protected routes
