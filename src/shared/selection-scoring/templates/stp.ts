import type { StpComputed, StpEventConfig, StpScorePayload, StpSeriesInput } from '../types';
import { seriesElapsedSecondsFromNotation, sumSeriesElapsedSeconds } from '../format-time';
import {
  clampInnerTensInput,
  countSimInnerTens,
  normalizeSimShots,
  sumSimShotScores,
  scoreDecimalFromNorm,
  type SimulatedTargetDef,
} from '../simulated-targets';

export const STP_SERIES_PER_PHASE = 4;
export const STP_MAX_SERIES_SCORE = 50;
export const STP_MAX_TOTAL = 600;
export const STP_SHOTS_PER_SERIES = 5;

export const DEFAULT_STP_CONFIG: StpEventConfig = {
  pass_threshold: 560,
  max_total: STP_MAX_TOTAL,
  series_per_phase: STP_SERIES_PER_PHASE,
  max_series_score: STP_MAX_SERIES_SCORE,
  display_name: '25m Standard Pistol',
  phase_limits_seconds: [150, 20, 10],
  load_seconds: 60,
  attention_countdown_seconds: 7,
  attention_countdown_jitter_seconds: 0.5,
  shots_per_series: STP_SHOTS_PER_SERIES,
};

export function parseStpConfig(raw: string | null | undefined): StpEventConfig {
  if (!raw?.trim()) return { ...DEFAULT_STP_CONFIG };
  try {
    const p = JSON.parse(raw) as Partial<StpEventConfig>;
    const limits = p.phase_limits_seconds ?? DEFAULT_STP_CONFIG.phase_limits_seconds!;
    return {
      pass_threshold: Number(p.pass_threshold) || DEFAULT_STP_CONFIG.pass_threshold,
      max_total: Number(p.max_total) || STP_MAX_TOTAL,
      series_per_phase: Number(p.series_per_phase) || STP_SERIES_PER_PHASE,
      max_series_score: Number(p.max_series_score) || STP_MAX_SERIES_SCORE,
      display_name: p.display_name ?? DEFAULT_STP_CONFIG.display_name,
      phase_limits_seconds: [
        Number(limits[0]) || 150,
        Number(limits[1]) || 20,
        Number(limits[2]) || 10,
      ],
      load_seconds: Number(p.load_seconds) || DEFAULT_STP_CONFIG.load_seconds,
      attention_countdown_seconds:
        Number(p.attention_countdown_seconds) || DEFAULT_STP_CONFIG.attention_countdown_seconds,
      attention_countdown_jitter_seconds:
        Number(p.attention_countdown_jitter_seconds)
        || DEFAULT_STP_CONFIG.attention_countdown_jitter_seconds,
      shots_per_series: Number(p.shots_per_series) || STP_SHOTS_PER_SERIES,
    };
  } catch {
    return { ...DEFAULT_STP_CONFIG };
  }
}

function emptyPhase(n: number): StpSeriesInput[] {
  return Array.from({ length: n }, () => ({
    score: null,
    inner_tens: null,
    sim_shots: null,
    shot_times: null,
    elapsed_seconds: null,
    decimal_total: null,
  }));
}

export function emptyStpPayload(n = STP_SERIES_PER_PHASE): StpScorePayload {
  return {
    trial: { score: null, sim_shots: null, decimal_total: null },
    phase1: emptyPhase(n),
    phase2: emptyPhase(n),
    phase3: emptyPhase(n),
    note: null,
  };
}

function decimalTotalFromShots(raw: unknown, target?: SimulatedTargetDef): number | null {
  const shots = normalizeSimShots(raw, target);
  if (!shots?.length) return null;
  const sum = target
    ? shots.reduce((acc, s) => acc + scoreDecimalFromNorm(target, s.nx, s.ny), 0)
    : shots.reduce((acc, s) => acc + (s.score ?? 0), 0);
  return Math.round(sum * 10) / 10;
}

function normSeriesRow(row: Partial<StpSeriesInput>, target?: SimulatedTargetDef): StpSeriesInput {
  const sim_shots = normalizeSimShots(row.sim_shots, target);
  const fromSimScore = sumSimShotScores(sim_shots);
  const fromSimTens = countSimInnerTens(sim_shots);
  const manualInner = clampInnerTensInput(row.inner_tens, STP_SHOTS_PER_SERIES);
  const shot_times = typeof row.shot_times === 'string' && row.shot_times.trim()
    ? row.shot_times.trim()
    : null;
  const decimal_total = decimalTotalFromShots(sim_shots, target)
    ?? (row.decimal_total != null && !Number.isNaN(Number(row.decimal_total))
      ? Number(row.decimal_total)
      : null);

  return {
    score: fromSimScore ?? (row.score != null && !Number.isNaN(Number(row.score)) ? Number(row.score) : null),
    // 10x: HLV nhập tay ưu tiên; chỉ lấy từ bia khi chưa nhập.
    inner_tens: manualInner ?? fromSimTens,
    sim_shots,
    shot_times,
    elapsed_seconds: shot_times ? seriesElapsedSecondsFromNotation(shot_times) : null,
    decimal_total,
  };
}

function normPhase(src: unknown, n: number, target?: SimulatedTargetDef): StpSeriesInput[] {
  const base = emptyPhase(n);
  if (!Array.isArray(src)) return base;
  return base.map((b, i) => {
    const row = src[i];
    if (!row || typeof row !== 'object') return b;
    return normSeriesRow(row as Partial<StpSeriesInput>, target);
  });
}

export function normalizeStpPayload(
  raw: unknown,
  n = STP_SERIES_PER_PHASE,
  target?: SimulatedTargetDef,
): StpScorePayload {
  const base = emptyStpPayload(n);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<StpScorePayload>;
  const trialRaw = obj.trial && typeof obj.trial === 'object' ? obj.trial : null;
  const trialShots = trialRaw ? normalizeSimShots(trialRaw.sim_shots, target) : null;
  const trialScore = trialShots
    ? sumSimShotScores(trialShots)
    : (trialRaw?.score != null ? Number(trialRaw.score) : null);
  const trial = {
    score: trialScore != null && !Number.isNaN(trialScore) ? trialScore : null,
    sim_shots: trialShots,
    decimal_total: decimalTotalFromShots(trialShots, target)
      ?? (trialRaw?.decimal_total != null ? Number(trialRaw.decimal_total) : null),
  };
  return {
    trial,
    phase1: normPhase(obj.phase1, n, target),
    phase2: normPhase(obj.phase2, n, target),
    phase3: normPhase(obj.phase3, n, target),
    note: typeof obj.note === 'string' ? obj.note : null,
  };
}

function effectiveStpInnerTens(s: StpSeriesInput): number {
  if (s.inner_tens != null && !Number.isNaN(s.inner_tens)) {
    return clampInnerTensInput(s.inner_tens, STP_SHOTS_PER_SERIES) ?? 0;
  }
  return 0;
}

function sumPhase(phase: StpSeriesInput[]): { score: number; tens: number; decimal: number } {
  return phase.reduce(
    (acc, s) => ({
      score: acc.score + (s.score ?? 0),
      tens: acc.tens + effectiveStpInnerTens(s),
      decimal: acc.decimal + (s.decimal_total ?? 0),
    }),
    { score: 0, tens: 0, decimal: 0 },
  );
}

export function computeStp(payload: StpScorePayload, config: StpEventConfig): StpComputed {
  const p1 = sumPhase(payload.phase1);
  const p2 = sumPhase(payload.phase2);
  const p3 = sumPhase(payload.phase3);
  const total_score = p1.score + p2.score + p3.score;
  const total_inner_tens = p1.tens + p2.tens + p3.tens;
  const allSeries = [...payload.phase1, ...payload.phase2, ...payload.phase3];
  const total_elapsed_seconds = sumSeriesElapsedSeconds(allSeries.map((s) => s.shot_times));
  return {
    total_score,
    total_inner_tens,
    total_elapsed_seconds,
    passed: total_score >= config.pass_threshold,
  };
}

export function withScoresFromSimShots(row: StpSeriesInput, target?: SimulatedTargetDef): StpSeriesInput {
  return normSeriesRow(row, target);
}
