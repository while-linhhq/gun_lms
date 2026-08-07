// Assigned simulated target per scoring template (tab "bia bắn").
import { useQuery } from '@tanstack/react-query';
import { ipc } from '@/lib/ipc';
import {
  resolveTemplateTarget,
  type TargetAssignmentMap,
} from '@shared/selection-target-assignments';
import type { ScoringTemplateId } from '@shared/selection-scoring/types';
import type { SimulatedTargetDef } from '@shared/selection-scoring/simulated-targets';

const QUERY_KEY = ['selectionTargets', 'get'] as const;

function useAssignments() {
  return useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => ipc<{ assignments: TargetAssignmentMap }>('selectionTargets:get'),
    staleTime: 30_000,
  });
}

export { QUERY_KEY as SIM_TARGET_ASSIGNMENT_KEY };

export function useSimTargetAssignment(templateId: ScoringTemplateId): SimulatedTargetDef {
  const { data } = useAssignments();
  return resolveTemplateTarget(templateId, data?.assignments);
}
