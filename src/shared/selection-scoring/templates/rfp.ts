import type {
  RfpComputed,
  RfpEventConfig,
  RfpRoundInput,
  RfpScorePayload,
  RfpStringSlot,
} from '../types';
import { seriesElapsedSecondsFromNotation, sumSeriesElapsedSeconds } from '../format-time';
import { normalizeSimShots, sumSimShotScores, type SimulatedTargetDef } from '../simulated-targets';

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
  return { score: null, sim_shots: null, shot_times: null, elapsed_seconds: null };
}

function emptyPhaseSlots() {
  return { l1: emptySlot(), l2: emptySlot() };
}

export function emptyRound(): RfpRoundInput {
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

function normShotTimes(row: { shot_times?: unknown }): string | null {
  if (typeof row.shot_times === 'string' && row.shot_times.trim()) {
    return row.shot_times.trim();
  }
  return null;
}

function withSlotTiming(slot: RfpStringSlot, row: { shot_times?: unknown }): RfpStringSlot {
  const shot_times = normShotTimes(row);
  return {
    ...slot,
    shot_times,
    elapsed_seconds: shot_times ? seriesElapsedSecondsFromNotation(shot_times) : null,
  };
}

function normSlotFromLegacy(score: unknown, sim?: unknown, target?: SimulatedTargetDef): RfpStringSlot {
  const s = score != null && !Number.isNaN(Number(score)) ? Number(score) : null;
  const sim_shots = normalizeSimShots(sim, target);
  if (sim_shots?.length) {
    return { score: sumSimShotScores(sim_shots), sim_shots, shot_times: null, elapsed_seconds: null };
  }
  return { score: s, sim_shots: null, shot_times: null, elapsed_seconds: null };
}

function normSlot(src: unknown, target?: SimulatedTargetDef): RfpStringSlot {
  if (!isStringSlot(src)) {
    return normSlotFromLegacy(src, undefined, target);
  }
  const sim_shots = normalizeSimShots(src.sim_shots, target);
  const score = src.score != null && !Number.isNaN(Number(src.score)) ? Number(src.score) : null;
  const base = sim_shots?.length
    ? { score: sumSimShotScores(sim_shots), sim_shots }
    : { score, sim_shots: null as RfpStringSlot['sim_shots'] };
  return withSlotTiming(base, src);
}

function normPhaseSlots(src: unknown, target?: SimulatedTargetDef): RfpRoundInput['s8'] {
  const base = emptyPhaseSlots();
  if (!src || typeof src !== 'object') return base;
  const p = src as { l1?: unknown; l2?: unknown };
  if (isStringSlot(p.l1) || isStringSlot(p.l2)) {
    return { l1: normSlot(p.l1, target), l2: normSlot(p.l2, target) };
  }
  const legacy = p as { l1?: number | null; l2?: number | null };
  return {
    l1: normSlotFromLegacy(legacy.l1, undefined, target),
    l2: normSlotFromLegacy(legacy.l2, undefined, target),
  };
}

export function normRound(src: unknown, target?: SimulatedTargetDef): RfpRoundInput {
  const base = emptyRound();
  if (!src || typeof src !== 'object') return base;
  const r = src as Partial<RfpRoundInput> & {
    trial?: { score?: number | null } | RfpStringSlot;
    s8?: unknown;
    s6?: unknown;
    s4?: unknown;
  };

  const legacyRoundSim = normalizeSimShots(r.sim_shots, target);

  let trial: RfpStringSlot;
  if (isStringSlot(r.trial)) {
    trial = normSlot(r.trial, target);
  } else {
    const trialScore = r.trial && typeof r.trial === 'object' && 'score' in r.trial
      ? (r.trial as { score?: number | null }).score
      : null;
    trial = normSlotFromLegacy(trialScore, legacyRoundSim, target);
  }

  return {
    trial,
    s8: normPhaseSlots(r.s8, target),
    s6: normPhaseSlots(r.s6, target),
    s4: normPhaseSlots(r.s4, target),
  };
}

export function normalizeRfpPayload(raw: unknown, target?: SimulatedTargetDef): RfpScorePayload {
  const base = emptyRfpPayload();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<RfpScorePayload>;
  return {
    rounds: [normRound(obj.rounds?.[0], target), normRound(obj.rounds?.[1], target)],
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

/** Scored strings only — trial excluded from time totals (same as score totals). */
export function rfpRoundScoredSlots(round: RfpRoundInput): RfpStringSlot[] {
  return [
    round.s8.l1, round.s8.l2,
    round.s6.l1, round.s6.l2,
    round.s4.l1, round.s4.l2,
  ];
}

export function computeRfp(payload: RfpScorePayload, config: RfpEventConfig): RfpComputed {
  const round_totals: [number, number] = [
    roundTotal(payload.rounds[0]),
    roundTotal(payload.rounds[1]),
  ];
  const grand_total = round_totals[0] + round_totals[1];
  const round_elapsed_seconds: [number | null, number | null] = [
    sumSeriesElapsedSeconds(rfpRoundScoredSlots(payload.rounds[0]).map((s) => s.shot_times)),
    sumSeriesElapsedSeconds(rfpRoundScoredSlots(payload.rounds[1]).map((s) => s.shot_times)),
  ];
  const total_elapsed_seconds = sumSeriesElapsedSeconds(
    payload.rounds.flatMap((round) => rfpRoundScoredSlots(round).map((s) => s.shot_times)),
  );
  return {
    round_totals,
    grand_total,
    round_elapsed_seconds,
    total_elapsed_seconds,
    passed: grand_total >= config.pass_threshold,
  };
}
