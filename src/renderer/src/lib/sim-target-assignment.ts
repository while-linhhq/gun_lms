// Assigned simulated target per scoring template / SPP stage (tab "bia giả lập").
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

export function useSimTargetAssignment(
  templateId: ScoringTemplateId,
  stage: 0 | 1 = 0,
): SimulatedTargetDef {
  const { data } = useAssignments();
  return resolveTemplateTarget(templateId, data?.assignments, stage);
}

export function useTargetDisplayNames(): TargetDisplayNameMap {
  const { data } = useAssignments();
  return data?.displayNames ?? {};
}
