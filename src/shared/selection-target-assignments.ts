// Global per-template / per-SPP-stage simulated-target assignment (tab "bia giả lập").
import type { ScoringTemplateId } from './selection-scoring/types';
import {
  getSimulatedTarget,
  defaultTargetForTemplate,
  TARGET_AP10,
  SIMULATED_TARGETS,
  type SimulatedTargetDef,
} from './selection-scoring/simulated-targets';

/** DB / API keys for assignment rows. SPP has one row per stage. */
export type TargetAssignmentKey = 'APM' | 'SPP_S1' | 'SPP_S2' | 'STP' | 'RFP' | 'PAIR';

export const TARGET_ASSIGNMENT_KEYS: TargetAssignmentKey[] = [
  'APM',
  'SPP_S1',
  'SPP_S2',
  'STP',
  'RFP',
  'PAIR',
];

/** @deprecated Prefer TARGET_ASSIGNMENT_KEYS — kept for callers that list scoring templates. */
export const TEMPLATE_TARGET_IDS: ScoringTemplateId[] = ['APM', 'SPP', 'STP', 'RFP'];

export const DEFAULT_TARGET_ASSIGNMENTS: Record<TargetAssignmentKey, string> = {
  APM: 'issf-ap10',
  SPP_S1: 'issf-pp25',
  SPP_S2: 'issf-pp25',
  STP: 'issf-pp25',
  RFP: 'issf-rfp25',
  PAIR: 'issf-rfp25',
};

export type TargetAssignmentMap = Partial<Record<TargetAssignmentKey, string>>;

export type TargetDisplayNameMap = Partial<Record<string, string>>;

/** Key inside a content's config_json holding per-content target overrides. */
export const SIM_TARGETS_CONFIG_KEY = 'sim_targets';

/** Parse per-content target overrides out of a content's config_json. Never throws. */
export function parseContentTargetOverrides(
  configJson: string | null | undefined,
): TargetAssignmentMap {
  let cfg: unknown = {};
  try {
    cfg = JSON.parse(configJson ?? '{}');
  } catch {
    return {};
  }
  const raw = (cfg as Record<string, unknown>)?.[SIM_TARGETS_CONFIG_KEY];
  if (!raw || typeof raw !== 'object') return {};
  const out: TargetAssignmentMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (isTargetAssignmentKey(k) && typeof v === 'string') out[k] = v;
  }
  return out;
}

export function sppStageAssignmentKey(stage: 0 | 1): 'SPP_S1' | 'SPP_S2' {
  return stage === 0 ? 'SPP_S1' : 'SPP_S2';
}

export function isTargetAssignmentKey(raw: unknown): raw is TargetAssignmentKey {
  return typeof raw === 'string' && (TARGET_ASSIGNMENT_KEYS as string[]).includes(raw);
}

export function assignmentKeyForTemplate(
  templateId: ScoringTemplateId,
  stage: 0 | 1 = 0,
): TargetAssignmentKey {
  if (templateId === 'SPP') return sppStageAssignmentKey(stage);
  return templateId;
}

export function resolveAssignmentKey(
  key: TargetAssignmentKey,
  overrides?: TargetAssignmentMap | null,
): SimulatedTargetDef {
  const id = overrides?.[key] ?? DEFAULT_TARGET_ASSIGNMENTS[key];
  if (key === 'SPP_S1' || key === 'SPP_S2') {
    return getSimulatedTarget(id) ?? defaultTargetForTemplate('SPP') ?? TARGET_AP10;
  }
  return getSimulatedTarget(id) ?? defaultTargetForTemplate(key) ?? TARGET_AP10;
}

export function resolveTemplateTarget(
  templateId: ScoringTemplateId,
  overrides?: TargetAssignmentMap | null,
  stage: 0 | 1 = 0,
): SimulatedTargetDef {
  return resolveAssignmentKey(assignmentKeyForTemplate(templateId, stage), overrides);
}

export function resolveSppStageTargets(
  overrides?: TargetAssignmentMap | null,
): [SimulatedTargetDef, SimulatedTargetDef] {
  return [
    resolveTemplateTarget('SPP', overrides, 0),
    resolveTemplateTarget('SPP', overrides, 1),
  ];
}

export function displayNameForTarget(
  target: SimulatedTargetDef,
  names?: TargetDisplayNameMap | null,
): string {
  const custom = names?.[target.id]?.trim();
  return custom || target.nameVi;
}

/** Targets available in pickers; keepId stays listed even when soft-hidden (đang chọn / lịch sử). */
export function targetsForPicker(
  hiddenIds?: ReadonlyArray<string> | ReadonlySet<string> | null,
  keepId?: string | null,
): SimulatedTargetDef[] {
  if (!hiddenIds) return SIMULATED_TARGETS;
  const hidden = hiddenIds instanceof Set ? hiddenIds : new Set(hiddenIds);
  if (hidden.size === 0) return SIMULATED_TARGETS;
  return SIMULATED_TARGETS.filter((t) => !hidden.has(t.id) || t.id === keepId);
}
