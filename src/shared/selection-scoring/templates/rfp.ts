import type { RfpComputed, RfpEventConfig, RfpPhasePair, RfpRoundInput, RfpScorePayload } from '../types';
import { normalizeSimShots } from '../simulated-targets';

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

function emptyPair(): RfpPhasePair {
  return { l1: null, l2: null };
}

function emptyRound(): RfpRoundInput {
  return {
    trial: { score: null },
    s8: emptyPair(),
    s6: emptyPair(),
    s4: emptyPair(),
    target_image: null,
  };
}

export function emptyRfpPayload(): RfpScorePayload {
  return { rounds: [emptyRound(), emptyRound()], note: null };
}

function normPair(src: unknown): RfpPhasePair {
  const base = emptyPair();
  if (!src || typeof src !== 'object') return base;
  const r = src as Partial<RfpPhasePair>;
  return {
    l1: r.l1 != null && !Number.isNaN(Number(r.l1)) ? Number(r.l1) : null,
    l2: r.l2 != null && !Number.isNaN(Number(r.l2)) ? Number(r.l2) : null,
  };
}

function normRound(src: unknown): RfpRoundInput {
  const base = emptyRound();
  if (!src || typeof src !== 'object') return base;
  const r = src as Partial<RfpRoundInput>;
  return {
    trial: r.trial && typeof r.trial === 'object'
      ? { score: r.trial.score != null ? Number(r.trial.score) : null }
      : base.trial,
    s8: normPair(r.s8),
    s6: normPair(r.s6),
    s4: normPair(r.s4),
    target_image: typeof r.target_image === 'string' ? r.target_image : null,
    target_image_crop: typeof r.target_image_crop === 'string' ? r.target_image_crop : null,
    sim_shots: normalizeSimShots(r.sim_shots),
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

function roundTotal(round: RfpRoundInput): number {
  const pairs = [round.s8, round.s6, round.s4];
  return pairs.reduce((sum, p) => sum + (p.l1 ?? 0) + (p.l2 ?? 0), 0);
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
