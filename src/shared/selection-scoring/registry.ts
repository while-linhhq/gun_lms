import type { ScoringTemplateId } from './types';
import type { SimulatedTargetDef } from './simulated-targets';
import {
  computeApm,
  emptyApmPayload,
  normalizeApmPayload,
  parseApmConfig,
  APM_SERIES_COUNT,
} from './templates/apm';
import { compareApmIssfTieBreak } from './apm-ranking';
import {
  computeSpp,
  emptySppPayload,
  normalizeSppPayload,
  parseSppConfig,
  SPP_SERIES_PER_STAGE,
} from './templates/spp';
import {
  computeStp,
  emptyStpPayload,
  normalizeStpPayload,
  parseStpConfig,
  STP_SERIES_PER_PHASE,
} from './templates/stp';
import {
  computeRfp,
  emptyRfpPayload,
  normalizeRfpPayload,
  parseRfpConfig,
} from './templates/rfp';
import {
  emptyPairMember,
  normalizePairPayload,
  pairMemberTotal,
  parsePairConfig,
} from './templates/pair';

export interface TemplateDefinition {
  id: ScoringTemplateId;
  label: string;
  implemented: boolean;
  emptyPayload: (configJson: string | null | undefined) => unknown;
  normalizePayload: (raw: unknown, configJson: string | null | undefined, target?: SimulatedTargetDef | readonly [SimulatedTargetDef, SimulatedTargetDef]) => unknown;
  compute: (payload: unknown, configJson: string | null | undefined) => Record<string, unknown>;
  rankValue: (computed: Record<string, unknown>) => number;
  rankTieBreak: (computed: Record<string, unknown>) => number;
  /** Optional multi-level tie-breaks (higher = better). Checked in order after rankValue. */
  rankTieBreaks?: ((computed: Record<string, unknown>) => number)[];
  /** Custom ISSF-style tie-break; overrides rankTieBreak(s) when total score is equal. */
  rankCompare?: (a: Record<string, unknown>, b: Record<string, unknown>) => number;
}

function singleTarget(
  target?: SimulatedTargetDef | readonly [SimulatedTargetDef, SimulatedTargetDef],
): SimulatedTargetDef | undefined {
  if (!target) return undefined;
  if (Array.isArray(target)) return target[0];
  return target as SimulatedTargetDef;
}

export const SCORING_TEMPLATES: Record<ScoringTemplateId, TemplateDefinition> = {
  APM: {
    id: 'APM',
    label: '10m Air Pistol (AP60)',
    implemented: true,
    emptyPayload: (configJson) => {
      const cfg = parseApmConfig(configJson);
      return emptyApmPayload(cfg.series_count ?? APM_SERIES_COUNT);
    },
    normalizePayload: (raw, configJson, target) => {
      const cfg = parseApmConfig(configJson);
      return normalizeApmPayload(raw, cfg.series_count, singleTarget(target));
    },
    compute: (payload, configJson) => {
      const cfg = parseApmConfig(configJson);
      return computeApm(normalizeApmPayload(payload, cfg.series_count), cfg) as unknown as Record<string, unknown>;
    },
    rankValue: (c) => Number(c.total_score ?? 0),
    rankTieBreak: (c) => Number(c.total_inner_tens ?? 0),
    rankCompare: compareApmIssfTieBreak,
  },
  SPP: {
    id: 'SPP',
    label: '25m Sport Pistol',
    implemented: true,
    emptyPayload: (configJson) => {
      const cfg = parseSppConfig(configJson);
      return emptySppPayload(cfg.series_per_stage ?? SPP_SERIES_PER_STAGE);
    },
    normalizePayload: (raw, configJson, target) => {
      const cfg = parseSppConfig(configJson);
      return normalizeSppPayload(raw, cfg.series_per_stage, target);
    },
    compute: (payload, configJson) => {
      const cfg = parseSppConfig(configJson);
      return computeSpp(normalizeSppPayload(payload, cfg.series_per_stage), cfg) as unknown as Record<string, unknown>;
    },
    rankValue: (c) => Number(c.total_score ?? 0),
    rankTieBreak: (c) => {
      const stages = c.stage_totals as number[] | undefined;
      return Number(stages?.[1] ?? 0);
    },
  },
  STP: {
    id: 'STP',
    label: '25m Standard Pistol',
    implemented: true,
    emptyPayload: (configJson) => {
      const cfg = parseStpConfig(configJson);
      return emptyStpPayload(cfg.series_per_phase ?? STP_SERIES_PER_PHASE);
    },
    normalizePayload: (raw, configJson, target) => {
      const cfg = parseStpConfig(configJson);
      return normalizeStpPayload(raw, cfg.series_per_phase, singleTarget(target));
    },
    compute: (payload, configJson) => {
      const cfg = parseStpConfig(configJson);
      return computeStp(normalizeStpPayload(payload, cfg.series_per_phase), cfg) as unknown as Record<string, unknown>;
    },
    rankValue: (c) => Number(c.total_score ?? 0),
    rankTieBreak: (c) => Number(c.total_inner_tens ?? 0),
  },
  RFP: {
    id: 'RFP',
    label: '25m Rapid Fire Pistol (Men)',
    implemented: true,
    emptyPayload: () => emptyRfpPayload(),
    normalizePayload: (raw, configJson, target) => normalizeRfpPayload(raw, singleTarget(target)),
    compute: (payload, configJson) => {
      const cfg = parseRfpConfig(configJson);
      return computeRfp(normalizeRfpPayload(payload), cfg) as unknown as Record<string, unknown>;
    },
    rankValue: (c) => Number(c.grand_total ?? 0),
    rankTieBreak: () => 0,
  },
  PAIR: {
    id: 'PAIR',
    label: 'Bắn cặp song song 25m (PAIR)',
    implemented: true,
    emptyPayload: () => emptyPairMember(),
    normalizePayload: (raw, configJson, target) => normalizePairPayload(raw, singleTarget(target)),
    compute: (payload, configJson) => {
      const cfg = parsePairConfig(configJson);
      const member_total = pairMemberTotal(payload as Parameters<typeof pairMemberTotal>[0]);
      return {
        member_total,
        grand_total: member_total,
        passed: member_total >= cfg.pass_threshold,
      };
    },
    rankValue: (c) => Number(c.member_total ?? 0),
    rankTieBreak: () => 0,
  },
};

export function getTemplate(id: string): TemplateDefinition | null {
  return SCORING_TEMPLATES[id as ScoringTemplateId] ?? null;
}

export const TEMPLATE_IDS = Object.keys(SCORING_TEMPLATES) as ScoringTemplateId[];
