---
name: frontend-state
description: >
  Frontend state management decision tree: local (useState) vs global (Zustand) vs server state
  (TanStack Query). Use when deciding where to put state, designing data flow, or reviewing
  state management patterns.
  Trigger phrases: "state management", "zustand", "tanstack query", "react state",
  "global state", "server state", "quản lý state".
---

# Frontend State Management

## Purpose

Choose the right state layer and keep state management predictable.

## Decision Tree

```
1. Is it server data (from API, needs caching/invalidation/refetch)?
   → TanStack Query (not global store)

2. Is it purely local UI state (open/close, input drafts, tabs)?
   → Local state (useState, useReducer)

3. Is it shared client state across routes/components (auth UI state, global filters)?
   → Zustand (preferred) or Redux Toolkit (if project already uses Redux)
```

**Rule**: Default to the smallest scope. Start local, then lift/extract.

## TanStack Query (Server State)

```ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

// Fetch
const { data, isLoading, error } = useQuery({
  queryKey: ['users', userId],
  queryFn: () => userService.getById(userId),
});

// Mutate + invalidate
const queryClient = useQueryClient();
const mutation = useMutation({
  mutationFn: userService.create,
  onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
});
```

- Query keys: stable, serializable arrays (`['users', userId]`)
- Do not manually `refetch` in `useEffect` — rely on `queryKey` changes
- Invalidate after mutations

## Zustand (Global Client State)

```ts
import { create } from 'zustand';

interface AuthStore {
  user: User | null;
  setUser: (user: User | null) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthStore>((set) => ({
  user: null,
  setUser: (user) => set({ user }),
  logout: () => set({ user: null }),
}));
```

- Use selectors: `useAuthStore((s) => s.user)` to avoid re-renders
- Split by feature; use slice pattern for larger domains
- Only persist true user preferences (theme, layout)

## Local State (React)

```ts
const [isOpen, setIsOpen] = useState(false);
const [formData, dispatch] = useReducer(formReducer, initialState);
```

- Prefer derived values during render
- Use `useReducer` when multiple interacting sub-states
- Keep local state minimal

## Anti-pattern

### ❌ Server Data in Global Store
**Fix**: Server data belongs in TanStack Query. Global store is for client-only state.

### ❌ Sync Effect (useEffect to Mirror State)
**Fix**: Compute derived values during render instead.

### ❌ No Selectors with Zustand
**Fix**: Always use selectors to prevent unnecessary re-renders.

## Checklist

[ ] Server data uses TanStack Query
[ ] Client shared state uses Zustand
[ ] Local UI state stays in local hooks
[ ] No sync effects (useEffect for state mirroring)
[ ] Query keys are stable arrays
[ ] Mutations invalidate relevant queries
[ ] Loading/error states present for all async data
