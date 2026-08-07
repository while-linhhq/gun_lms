// Global per-template simulated-target assignment (tab "bia bắn").
import type { ScoringTemplateId } from './selection-scoring/types';
import {
  getSimulatedTarget,
  defaultTargetForTemplate,
  TARGET_AP10,
} from './selection-scoring/simulated-targets';

export const TEMPLATE_TARGET_IDS: ScoringTemplateId[] = ['APM', 'SPP', 'STP', 'RFP'];

/** Seed = current built-in mapping. Unassigned → defaultTargetForTemplate. */
export const DEFAULT_TARGET_ASSIGNMENTS: Record<ScoringTemplateId, string> = {
  APM: 'issf-ap10',
  SPP: 'issf-pp25',
  STP: 'issf-pp25',
  RFP: 'issf-rfp25',
};

export type TargetAssignmentMap = Partial<Record<ScoringTemplateId, string>>;

export function resolveTemplateTarget(
  templateId: ScoringTemplateId,
  overrides?: TargetAssignmentMap | null,
) {
  const id = overrides?.[templateId] ?? DEFAULT_TARGET_ASSIGNMENTS[templateId];
  return getSimulatedTarget(id) ?? defaultTargetForTemplate(templateId) ?? TARGET_AP10;
}
