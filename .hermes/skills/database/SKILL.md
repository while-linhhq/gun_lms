---
name: database
description: >
  Guide for PostgreSQL and Drizzle ORM: migrations, indexing, connection pooling, transactions,
  and query optimization. Use when designing schemas, writing migrations, optimizing queries,
  or troubleshooting database issues.
  Trigger phrases: "database design", "migration", "drizzle", "SQL query", "schema change",
  "cơ sở dữ liệu", "DB performance".
---

# Database (PostgreSQL + Drizzle ORM)

## Purpose

Consistent database design patterns for PostgreSQL 17 with Drizzle ORM on Node.js backend.

## Workflow

### 1. Schema Design

- Tables: snake_case, plural (`users`, `order_items`)
- Primary key: `id` column with `serial` or `uuid` (prefer `uuid` for distributed systems)
- Timestamps: `created_at`, `updated_at` (nullable for some)
- Foreign keys: `<referenced_table_singular>_id` (`user_id`, `order_id`)
- Soft delete: `deleted_at` timestamp (nullable)
- Index common query columns: `WHERE`, `JOIN`, `ORDER BY`, foreign keys

### 2. Drizzle Schema Example

```ts
import { pgTable, serial, text, timestamp, integer } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull(),
  role: text('role').$type<'admin' | 'user'>().default('user'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});
```

### 3. Migrations

```bash
# Generate migration after schema change
pnpm drizzle-kit generate

# Apply migrations (dev – auto, prod – manual)
pnpm drizzle-kit migrate
```

- Always review generated SQL before applying in production.
- Migration naming: `<timestamp>_<description>.sql`

### 4. Connection Pooling

```ts
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 20, // adjust based on workload
});
const db = drizzle(pool);
```

### 5. Query Patterns

| Pattern | Description |
|---------|-------------|
| `db.select().from(users)` | Basic query |
| `db.select().from(users).where(eq(users.id, id))` | Filter |
| `db.insert(users).values({...}).returning()` | Insert + return |
| `db.update(users).set({...}).where(eq(users.id, id)).returning()` | Update + return |
| `db.delete(users).where(eq(users.id, id))` | Delete |
| `db.select().from(users).innerJoin(posts, eq(users.id, posts.userId))` | Join |

### 6. N+1 Prevention

- Use `.leftJoin()` / `.innerJoin()` for eager loading.
- Batch-load related data when join is impractical.
- Use Drizzle's relation queries (`relations`) for nested eager loading.

### 7. Transactions

```ts
await db.transaction(async (tx) => {
  const [user] = await tx.insert(users).values({...}).returning();
  await tx.insert(profiles).values({ userId: user.id, ... });
});
```

### 8. Indexing

```ts
import { index } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  // ...
  email: text('email').notNull().unique(),
}, (table) => ({
  emailIdx: index('idx_users_email').on(table.email),
  roleIdx: index('idx_users_role').on(table.role),
}));
```

## Anti-pattern

### ❌ Missing Indexes on FK Columns
**Fix**: Always index foreign keys used in JOINs.

### ❌ N+1 Queries in Loops
**Fix**: Use JOIN or batch-load. Never query inside a loop.

### ❌ No Transaction for Multi-Step Writes
**Fix**: Group related writes (e.g., user + profile) in a transaction.

## Checklist

[ ] Tables use snake_case, plural names
[ ] Every table has `created_at` + `updated_at`
[ ] Foreign keys are indexed
[ ] Common query columns are indexed
[ ] Migrations reviewed before production apply
[ ] Connection pooling configured
[ ] N+1 pattern not present in queries
[ ] Multi-step writes use transactions
