import type {
  RfpComputed,
  RfpEventConfig,
  RfpRoundInput,
  RfpScorePayload,
  RfpStringSlot,
} from '../types';
import { normalizeSimShots, defaultTargetForTemplate, sumSimShotScores } from '../simulated-targets';

const RFP_SIM_TARGET = defaultTargetForTemplate('RFP');

export const RFP_MAX_GRAND_TOTAL = 600;

export const DEFAULT_RFP_CONFIG: RfpEventConfig = {
  pass_threshold: 560,
  max_grand_total: RFP_MAX_GRAND_TOTAL,
  display_name: '25m Rapid Fire Pistol Men',
};

export function parseRfpConfig(raw: string | null | undefined): RfpEventConfig {
  if (!raw?.trim()) return { ...DEFAULT_RFP_CONFIG };
  try {
    const p = JSON.parse(raw) as Partial<RfpEventConfig>;
    return {
      pass_threshold: Number(p.pass_threshold) || DEFAULT_RFP_CONFIG.pass_threshold,
      max_grand_total: Number(p.max_grand_total) || RFP_MAX_GRAND_TOTAL,
      display_name: p.display_name ?? DEFAULT_RFP_CONFIG.display_name,
    };
  } catch {
    return { ...DEFAULT_RFP_CONFIG };
  }
}

function emptySlot(): RfpStringSlot {
  return { score: null, sim_shots: null };
}

function emptyPhaseSlots() {
  return { l1: emptySlot(), l2: emptySlot() };
}

function emptyRound(): RfpRoundInput {
  return {
    trial: emptySlot(),
    s8: emptyPhaseSlots(),
    s6: emptyPhaseSlots(),
    s4: emptyPhaseSlots(),
  };
}

export function emptyRfpPayload(): RfpScorePayload {
  return { rounds: [emptyRound(), emptyRound()], note: null };
}

function isStringSlot(v: unknown): v is RfpStringSlot {
  return !!v && typeof v === 'object' && 'score' in (v as object);
}

function normSlotFromLegacy(score: unknown, sim?: unknown): RfpStringSlot {
  const s = score != null && !Number.isNaN(Number(score)) ? Number(score) : null;
  const sim_shots = normalizeSimShots(sim, RFP_SIM_TARGET);
  if (sim_shots?.length) {
    return { score: sumSimShotScores(sim_shots), sim_shots };
  }
  return { score: s, sim_shots: null };
}

function normSlot(src: unknown): RfpStringSlot {
  if (!isStringSlot(src)) {
    return normSlotFromLegacy(src, undefined);
  }
  const sim_shots = normalizeSimShots(src.sim_shots, RFP_SIM_TARGET);
  const score = src.score != null && !Number.isNaN(Number(src.score)) ? Number(src.score) : null;
  if (sim_shots?.length) {
    return { score: sumSimShotScores(sim_shots), sim_shots };
  }
  return { score, sim_shots: null };
}

function normPhaseSlots(src: unknown): RfpRoundInput['s8'] {
  const base = emptyPhaseSlots();
  if (!src || typeof src !== 'object') return base;
  const p = src as { l1?: unknown; l2?: unknown };
  if (isStringSlot(p.l1) || isStringSlot(p.l2)) {
    return { l1: normSlot(p.l1), l2: normSlot(p.l2) };
  }
  const legacy = p as { l1?: number | null; l2?: number | null };
  return {
    l1: normSlotFromLegacy(legacy.l1),
    l2: normSlotFromLegacy(legacy.l2),
  };
}

function normRound(src: unknown): RfpRoundInput {
  const base = emptyRound();
  if (!src || typeof src !== 'object') return base;
  const r = src as Partial<RfpRoundInput> & {
    trial?: { score?: number | null } | RfpStringSlot;
    s8?: unknown;
    s6?: unknown;
    s4?: unknown;
  };

  const legacyRoundSim = normalizeSimShots(r.sim_shots, RFP_SIM_TARGET);

  let trial: RfpStringSlot;
  if (isStringSlot(r.trial)) {
    trial = normSlot(r.trial);
  } else {
    const trialScore = r.trial && typeof r.trial === 'object' && 'score' in r.trial
      ? (r.trial as { score?: number | null }).score
      : null;
    trial = normSlotFromLegacy(trialScore, legacyRoundSim);
  }

  return {
    trial,
    s8: normPhaseSlots(r.s8),
    s6: normPhaseSlots(r.s6),
    s4: normPhaseSlots(r.s4),
  };
}

export function normalizeRfpPayload(raw: unknown): RfpScorePayload {
  const base = emptyRfpPayload();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<RfpScorePayload>;
  return {
    rounds: [normRound(obj.rounds?.[0]), normRound(obj.rounds?.[1])],
    note: typeof obj.note === 'string' ? obj.note : null,
  };
}

export function rfpSlotScore(slot: RfpStringSlot): number {
  const fromSim = sumSimShotScores(slot.sim_shots);
  if (fromSim != null) return fromSim;
  return slot.score ?? 0;
}

function roundTotal(round: RfpRoundInput): number {
  return (
    rfpSlotScore(round.s8.l1)
    + rfpSlotScore(round.s8.l2)
    + rfpSlotScore(round.s6.l1)
    + rfpSlotScore(round.s6.l2)
    + rfpSlotScore(round.s4.l1)
    + rfpSlotScore(round.s4.l2)
  );
}

export function computeRfp(payload: RfpScorePayload, config: RfpEventConfig): RfpComputed {
  const round_totals: [number, number] = [
    roundTotal(payload.rounds[0]),
    roundTotal(payload.rounds[1]),
  ];
  const grand_total = round_totals[0] + round_totals[1];
  return {
    round_totals,
    grand_total,
    passed: grand_total >= config.pass_threshold,
  };
}
