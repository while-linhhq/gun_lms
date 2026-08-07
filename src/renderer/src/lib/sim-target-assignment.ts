// Assigned simulated target per scoring template / SPP stage (tab "bia giả lập").
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ipc } from '@/lib/ipc';
import {
  resolveTemplateTarget,
  type TargetAssignmentMap,
  type TargetDisplayNameMap,
} from '@shared/selection-target-assignments';
import type { ScoringTemplateId } from '@shared/selection-scoring/types';
import type { SimulatedTargetDef } from '@shared/selection-scoring/simulated-targets';

const QUERY_KEY = ['selectionTargets', 'get'] as const;

export type SelectionTargetsPayload = {
  assignments: TargetAssignmentMap;
  displayNames: TargetDisplayNameMap;
};

function useAssignments() {
  return useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => ipc<SelectionTargetsPayload>('selectionTargets:get'),
    staleTime: 30_000,
  });
}

export { QUERY_KEY as SIM_TARGET_ASSIGNMENT_KEY };

/**
 * Resolve assigned target. Per-content overrides (config_json.sim_targets) win over
 * the global assignment map; global falls back to catalog defaults.
 */
export function useSimTargetAssignment(
  templateId: ScoringTemplateId,
  stage: 0 | 1 = 0,
  contentSimTargets?: TargetAssignmentMap | null,
): SimulatedTargetDef {
  const { data } = useAssignments();
  const merged = useMemo<TargetAssignmentMap | undefined>(
    () => {
      if (!contentSimTargets) return data?.assignments;
      return { ...(data?.assignments ?? {}), ...contentSimTargets };
    },
    [data?.assignments, contentSimTargets],
  );
  return resolveTemplateTarget(templateId, merged, stage);
}

export function useTargetDisplayNames(): TargetDisplayNameMap {
  const { data } = useAssignments();
  return data?.displayNames ?? {};
}
