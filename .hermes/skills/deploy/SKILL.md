---
name: deploy
description: >
  Step-by-step deploy checklist: verify clean git state, run tests, build, deploy to the target
  environment, smoke-test, and document rollback. Use when the user asks to ship, release,
  promote, or run a production deploy from local/CI. Does not assume cloud provider — adapt
  commands to the project's scripts.
  Trigger phrases: "deploy to production", "ship it", "release new version", "run deployment",
  "triển khai", "push to prod".
---

# Deploy

## Purpose

Automate the deployment pipeline: build → test → deploy → verify.
Does NOT assume a specific cloud provider — adapt commands to the project's `package.json` and Docker setup.

## Workflow

### 1. Verify Clean State
```bash
git status
git pull origin main
```

### 2. Run Tests
```bash
pnpm test
# or: npm test
```
If tests fail → STOP. Report failures.

### 3. Build
```bash
pnpm build
# or: npm run build
```

### 4. Deploy by Environment

**Development:**
```bash
docker-compose -f docker/docker-compose.dev.yml up -d --build
```

**Production:**
```bash
docker-compose -f docker/docker-compose.prod.yml pull
docker-compose -f docker/docker-compose.prod.yml up -d
```

### 5. Health Check
```bash
curl -f http://localhost:3000/api/v1/health || echo "Health check failed"
```

### 6. Tail Logs (first 30 seconds)
```bash
docker-compose logs --tail=50 -f app
```

### Rollback
```bash
git revert HEAD --no-edit
git push origin main
# Redeploy previous version
```

## Success Criteria

- Health endpoint returns 200
- No error logs in initial 30 seconds
- All smoke tests pass

## Anti-pattern

### ❌ Deploying Directly to Production
**Fix**: Always deploy to staging/dev first, verify, then promote to production.

### ❌ Skipping Tests
**Fix**: Never run `git push` or `docker-compose up` without running tests first.

### ❌ No Rollback Plan
**Fix**: Always have `git revert` + redeploy documented before starting.

## Checklist

[ ] `git status` clean (no uncommitted changes)
[ ] `git pull` up to date with main
[ ] All tests pass
[ ] Build succeeds
[ ] Deployed to target environment
[ ] Health check passed
[ ] No error logs in first 30s
[ ] Rollback command documented
