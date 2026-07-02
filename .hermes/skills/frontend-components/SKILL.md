---
name: frontend-components
description: >
  Guide for React component conventions: composition patterns, hooks discipline, props typing,
  rendering optimization, and state management. Use when building or refactoring React components.
  Trigger phrases: "react component", "component pattern", "react hooks", "component design",
  "react component structure".
---

# Frontend Components (React)

## Purpose

Standard patterns for writing React components that are maintainable, performant, and predictable.

## Workflow

### 1. Component Structure

```tsx
// Good: small focused component
interface UserCardProps {
  user: { id: number; name: string; avatarUrl: string };
  onSelect: (id: number) => void;
}

export function UserCard({ user, onSelect }: UserCardProps) {
  return (
    <div onClick={() => onSelect(user.id)}>
      <img src={user.avatarUrl} alt={user.name} />
      <span>{user.name}</span>
    </div>
  );
}
```

### 2. Hook Discipline

| Pattern | When to Use |
|---------|-------------|
| `useState` | Simple local UI state |
| `useReducer` | Complex state with multiple sub-values |
| `useEffect` | Side effects only (sync external state, analytics, subscriptions) |
| `useMemo`/`useCallback` | Only when profiling shows a problem |
| Custom hooks | Extract reusable stateful logic |
| TanStack Query | Server data (fetch, cache, invalidate) |

**Rules:**
- Prefer derived values during render over `useEffect` to sync state
- Extract complex state interactions into custom hooks
- Keep `useEffect` dependencies exhaustive

### 3. Props Interface Naming

- `ComponentNameProps` pattern: `UserCardProps`, `DataTableProps`
- Use `interface` over `type` for object props (better error messages)
- Mark optional props with `?`

### 4. Conditional Rendering

```tsx
// Prefer early returns for guard clauses
if (!user) return <LoadingSkeleton />;

// Ternary for small conditional blocks
{isLoading ? <Spinner /> : <DataTable data={data} />}

// Logical AND for optional elements
{hasError && <ErrorMessage error={error} />}
```

### 5. Rendering Lists

```tsx
// Always use stable keys
{items.map((item) => (
  <ItemCard key={item.id} item={item} />
))}
```

### 6. Performance Basics

- Lazy-load routes and heavy components
- Virtualize large lists (TanStack Virtual)
- Memoize expensive computations, not trivial ones
- Avoid creating new objects/arrays inline in render if passed as props to memo'd children

## Anti-pattern

### ❌ Giant Components (> 300 lines)
**Fix**: Extract sections into sub-components or custom hooks.

### ❌ Over-Using useEffect for Derived State
**Fix**: Compute values during render instead. Effect is for synchronization, not computation.

### ❌ Inline Props Destructuring Without Interface
**Fix**: Always define a named interface for component props.

## Checklist

[ ] Props have a named interface (`ComponentNameProps`)
[ ] No `any` type in props
[ ] Side effects only in `useEffect` or custom hooks
[ ] No `useEffect` for derived state
[ ] Keys are stable (not index, not random)
[ ] Loading, empty, error states covered
