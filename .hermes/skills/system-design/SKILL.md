---
name: system-design
description: >
  Guide system architecture and design decisions following SOLID, clean architecture, and
  domain-driven design principles. Use when designing new systems, refactoring existing
  architectures, evaluating trade-offs between design patterns, or planning cross-cutting
  concerns like caching, event-driven design, and fault tolerance.
  Trigger phrases: "system design", "architecture decision", "design pattern", "caching strategy",
  "microservices", "event-driven", "thiết kế hệ thống".
---

# System Design

## Purpose

Guide architecture and design decisions. This skill teaches principles and decision-making — not fixed templates to copy.

## Workflow

### 1. Understand the Problem
- Functional requirements: what must the system do?
- Non-functional requirements: scale, latency, consistency, availability, durability
- Constraints: time, budget, team expertise, existing infra

### 2. Identify Key Trade-offs
- **Monolith vs microservices**: monolith first; extract when bounded context + team boundaries are clear.
- **Sync vs async**: prefer async for decoupling (events/queues); use sync when immediate response required.
- **Stateful vs stateless**: stateless services scale horizontally; stateful when sessions/cache must be local.
- **Consistency vs availability**: choose based on business needs (CP vs AP in CAP theorem).

### 3. Choose Core Patterns

| Pattern | Use When |
|---------|----------|
| Layered (Controller → Service → Repository) | Standard CRUD APIs |
| CQRS | Read and write have different shapes/speed requirements |
| Event Sourcing | Full audit trail needed, complex state rebuilds |
| Saga / Process Manager | Distributed transaction across services |
| Outbox | Reliable event publishing from DB |
| Repository | Abstracting data access (Drizzle ORM, SQLAlchemy) |
| Strategy | Multiple algorithms for same interface (payment, auth) |
| Observer / Pub-Sub | Decoupled notifications, real-time updates |

### 4. Design Data Flow
- Request lifecycle: client → gateway → service → DB → response
- Event flow: producer → (outbox) → message broker → consumer
- Cache flow: client → (CDN) → load balancer → (cache) → service → (cache) → DB

### 5. Address Cross-Cutting Concerns
- **Caching**: Redis for hot data, CDN for static assets, in-memory for compute-heavy results
  - Cache invalidation: TTL + event-based invalidation
  - Cache-aside pattern (read: check → miss → load → store; write: invalidate → write DB)
- **Error handling**: circuit breaker for external calls, retry with backoff, fallback
- **Observability**: structured logging, metrics (request rate, latency, error rate), distributed tracing
- **Security**: authentication, authorization, input validation, rate limiting at API gateway

## Examples

### Example: Design a Notification Service

**Problem:** Microservices need to send email, SMS, and push notifications.

**Decision:**
- Use **pub-sub** pattern: each service publishes `notification.created` event
- Notification service subscribes, applies user preferences (opt-in, channel), dispatches to appropriate provider
- Store notification status in DB: `pending → sent | failed | bounced`
- **CQRS**: use separate read model for notification history queries
- **Outbox**: publish events atomically with DB transaction

## Anti-pattern

### ❌ Over-Engineering
**Fix**: Start simple, extract when proven needed. YAGNI + KISS.

### ❌ Pattern First, Problem Second
**Fix**: Always state the problem first, then pick the pattern that solves it.

### ❌ Ignoring Operational Complexity
**Fix**: Patterns that work in theory may add deployment, monitoring, and debugging cost. Consider the ops burden.

## Stop Conditions

1. **Requirements unclear** — ask clarifying questions (scale, latency, team size, budget).
2. **Pattern disagreement** — if proposed pattern conflicts with existing architecture, prefer extension over rewrite.
3. **Performance assumptions untested** — do not optimize for bottlenecks not yet measured.

## Success Criteria

- Architectural decision has a clear "why" (trade-offs documented)
- Data flow diagram or sequence is described
- Cross-cutting concerns addressed (caching, error handling, observability)
- System can evolve without major rewrite

## Checklist

[ ] Functional + non-functional requirements documented
[ ] Key trade-offs explicitly discussed
[ ] Core patterns chosen and justified
[ ] Data flow described
[ ] Cross-cutting concerns addressed (cache, errors, logging, security)
[ ] "Why not X?" documented for rejected alternatives
