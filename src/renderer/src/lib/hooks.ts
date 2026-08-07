// Generic TanStack Query hooks over the IPC bridge.
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ipc } from './ipc';
import { invalidateEntityDomain, invalidateEntityDomains } from './query-invalidation';

// ---- Generic CRUD hooks bound to an entity prefix (matches main/ipc.ts) ----
export function useList<T>(entity: string, filter?: Record<string, unknown>) {
  return useQuery({
    queryKey: [entity, 'list', filter ?? null],
    queryFn: () => ipc<T[]>(`${entity}:list`, filter),
    staleTime: 30_000,
  });
}

export function useGet<T>(entity: string, id: number | null | undefined) {
  return useQuery({
    queryKey: [entity, 'get', id],
    queryFn: () => ipc<T>(`${entity}:get`, id),
    enabled: id != null,
    staleTime: 30_000,
  });
}

export function useCreate<T>(entity: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) => ipc<T>(`${entity}:create`, payload),
    onSuccess: () => invalidateEntityDomain(qc, entity),
  });
}

export function useUpdate<T>(entity: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: number; payload: Record<string, unknown> }) =>
      ipc<T>(`${entity}:update`, vars.id, vars.payload),
    onSuccess: () => invalidateEntityDomain(qc, entity),
  });
}

export function useRemove(entity: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => ipc<{ id: number }>(`${entity}:delete`, id),
    onSuccess: () => invalidateEntityDomain(qc, entity),
  });
}

/** Invalidate one or more domain roots (each expands related query keys). */
export function useInvalidate() {
  const qc = useQueryClient();
  return (keys: string[]) => invalidateEntityDomains(qc, keys);
}
