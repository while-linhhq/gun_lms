---
name: monitoring
description: >
  Configure and operate monitoring, logging, alerting, and health checks for the project.
  Use when setting up observability, debugging production issues, or configuring Grafana dashboards.
  Trigger phrases: "monitoring setup", "health check", "logging", "grafana", "alerting",
  "giám sát", "theo dõi hệ thống".
---

# Monitoring

## Purpose

Set up and maintain observability: health checks, structured logging, metrics, and alerting.

## Workflow

### 1. Health Endpoint

Every backend service must expose:
```text
GET /api/v1/health
```

Response:
```json
{
  "status": "healthy",
  "uptime": 123456,
  "version": "1.0.0",
  "checks": {
    "database": { "status": "healthy", "latencyMs": 3 },
    "redis": { "status": "healthy", "latencyMs": 1 }
  }
}
```

### 2. Structured Logging (Node.js — Pino)

```ts
import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  transport: process.env.NODE_ENV === 'development'
    ? { target: 'pino-pretty' }
    : undefined,
});
```

- Each log entry: `{ level, time, msg, reqId?, userId?, err?, ...context }`
- Log levels: `trace`, `debug`, `info`, `warn`, `error`, `fatal`
- Include correlation ID (`reqId`) in every request-scoped log

### 3. Metrics (OpenTelemetry → Grafana LGTM)

| Metric | Description |
|--------|-------------|
| `http_requests_total` | Count of requests by method, path, status |
| `http_request_duration_ms` | Histogram of request latency |
| `db_query_duration_ms` | Database query latency |
| `db_connections_active` | Active DB connections |
| `error_total` | Error count by type |

Export: OpenTelemetry collector → Grafana (Loki for logs, Tempo for traces, Mimir for metrics).

### 4. Health Check Types

| Check | Description |
|-------|-------------|
| Database connectivity | `SELECT 1` via Drizzle |
| Redis ping | `PING` command |
| Disk space | Check available space (if file upload service) |
| Memory usage | RSS memory of the process |

### 5. Alerting Rules

| Alert | Condition |
|-------|-----------|
| Service Down | Health check fails for 30s |
| High Error Rate | Error rate > 5% in 5m |
| High Latency | P95 latency > 1s in 5m |
| DB Connection Pool Exhausted | Active connections > 80% of max |

## Anti-pattern

### ❌ Logging Sensitive Data
**Fix**: Never log passwords, tokens, PII. Use Pino's `redact` option.

### ❌ No Correlation IDs
**Fix**: Always attach `reqId` to every request log so traces across services can be joined.

### ❌ Alert Fatigue
**Fix**: Only alert on actionable conditions. If an alert fires but nobody acts, tune or remove it.

## Checklist

[ ] Health endpoint returns status + DB/Redis check
[ ] Structured logging with correlation ID
[ ] Error rate + latency metrics exported
[ ] Alerts configured for service down, high error rate, high latency
[ ] No sensitive data in logs
