import type { SppComputed, SppEventConfig, SppScorePayload, SppSeriesInput, SppStageInput, SppTrialInput } from '../types';
import { seriesElapsedSecondsFromNotation, sumSeriesElapsedSeconds } from '../format-time';
import { normalizeSimShots, sumSimShotScores, type SimulatedTargetDef } from '../simulated-targets';

export const SPP_SERIES_PER_STAGE = 6;
export const SPP_SHOTS_PER_SERIES = 5;
export const SPP_MAX_SERIES_SCORE = 50;

export const DEFAULT_SPP_CONFIG: SppEventConfig = {
  pass_threshold: 560,
  series_per_stage: SPP_SERIES_PER_STAGE,
  max_series_score: SPP_MAX_SERIES_SCORE,
  display_name: '25m Sport Pistol',
};

export function parseSppConfig(raw: string | null | undefined): SppEventConfig {
  if (!raw?.trim()) return { ...DEFAULT_SPP_CONFIG };
  try {
    const p = JSON.parse(raw) as Partial<SppEventConfig>;
    return {
      pass_threshold: Number(p.pass_threshold) || DEFAULT_SPP_CONFIG.pass_threshold,
      series_per_stage: Number(p.series_per_stage) || SPP_SERIES_PER_STAGE,
      max_series_score: Number(p.max_series_score) || SPP_MAX_SERIES_SCORE,
      display_name: p.display_name ?? DEFAULT_SPP_CONFIG.display_name,
    };
  } catch {
    return { ...DEFAULT_SPP_CONFIG };
  }
}

export function sppTrialMaxShots(seriesPerStage = SPP_SERIES_PER_STAGE): number {
  return seriesPerStage * SPP_SHOTS_PER_SERIES;
}

export function sppTrialMaxScore(
  seriesPerStage = SPP_SERIES_PER_STAGE,
  maxSeriesScore = SPP_MAX_SERIES_SCORE,
): number {
  return seriesPerStage * maxSeriesScore;
}

function emptySeries(n: number): SppSeriesInput[] {
  return Array.from({ length: n }, () => ({
    score: null,
    target_image: null,
    shot_times: null,
    elapsed_seconds: null,
  }));
}

function emptyTrial(): SppTrialInput {
  return { score: null, sim_shots: null };
}

function emptyStage(n: number): SppStageInput {
  return { trial: emptyTrial(), series: emptySeries(n) };
}

export function emptySppPayload(seriesPerStage = SPP_SERIES_PER_STAGE): SppScorePayload {
  return {
    stages: [emptyStage(seriesPerStage), emptyStage(seriesPerStage)],
    note: null,
  };
}

function normShotTimes(row: Partial<SppSeriesInput>): string | null {
  if (typeof row.shot_times === 'string' && row.shot_times.trim()) {
    return row.shot_times.trim();
  }
  return null;
}

function normTrial(src: unknown, target?: SimulatedTargetDef): SppTrialInput {
  if (!src || typeof src !== 'object') return emptyTrial();
  const r = src as Partial<SppTrialInput>;
  const sim_shots = normalizeSimShots(r.sim_shots, target);
  const fromSim = sumSimShotScores(sim_shots);
  return {
    score: fromSim ?? (r.score != null && !Number.isNaN(Number(r.score)) ? Number(r.score) : null),
    sim_shots,
  };
}

function normSeries(src: unknown, n: number, target?: SimulatedTargetDef): SppSeriesInput[] {
  const base = emptySeries(n);
  if (!Array.isArray(src)) return base;
  return base.map((b, i) => {
    const row = src[i];
    if (!row || typeof row !== 'object') return b;
    const r = row as Partial<SppSeriesInput>;
    const shot_times = normShotTimes(r);
    const sim_shots = normalizeSimShots(r.sim_shots, target);
    const fromSimScore = sumSimShotScores(sim_shots);
    return {
      score: fromSimScore ?? (r.score != null && !Number.isNaN(Number(r.score)) ? Number(r.score) : null),
      target_image: typeof r.target_image === 'string' ? r.target_image : null,
      target_image_crop: typeof r.target_image_crop === 'string' ? r.target_image_crop : null,
      sim_shots,
      shot_times,
      elapsed_seconds: shot_times ? seriesElapsedSecondsFromNotation(shot_times) : null,
    };
  });
}

function stageTarget(
  target: SimulatedTargetDef | readonly [SimulatedTargetDef?, SimulatedTargetDef?] | undefined,
  stageIdx: 0 | 1,
): SimulatedTargetDef | undefined {
  if (!target) return undefined;
  if (Array.isArray(target)) return target[stageIdx];
  return target as SimulatedTargetDef;
}

export function normalizeSppPayload(
  raw: unknown,
  seriesPerStage = SPP_SERIES_PER_STAGE,
  target?: SimulatedTargetDef | readonly [SimulatedTargetDef?, SimulatedTargetDef?],
): SppScorePayload {
  const base = emptySppPayload(seriesPerStage);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<SppScorePayload>;
  const stages = obj.stages;
  const t0 = stageTarget(target, 0);
  const t1 = stageTarget(target, 1);
  return {
    stages: [
      {
        trial: normTrial(stages?.[0] && typeof stages[0] === 'object' ? (stages[0] as SppStageInput).trial : null, t0),
        series: normSeries(stages?.[0]?.series, seriesPerStage, t0),
      },
      {
        trial: normTrial(stages?.[1] && typeof stages[1] === 'object' ? (stages[1] as SppStageInput).trial : null, t1),
        series: normSeries(stages?.[1]?.series, seriesPerStage, t1),
      },
    ],
    note: typeof obj.note === 'string' ? obj.note : null,
  };
}

export function computeSpp(payload: SppScorePayload, config: SppEventConfig): SppComputed {
  const stage_totals: [number, number] = [
    payload.stages[0].series.reduce((s, r) => s + (r.score ?? 0), 0),
    payload.stages[1].series.reduce((s, r) => s + (r.score ?? 0), 0),
  ];
  const total_score = stage_totals[0] + stage_totals[1];

  const stage_elapsed_seconds: [number | null, number | null] = [
    sumSeriesElapsedSeconds(payload.stages[0].series.map((s) => s.shot_times)),
    sumSeriesElapsedSeconds(payload.stages[1].series.map((s) => s.shot_times)),
  ];
  const total_elapsed_seconds = sumSeriesElapsedSeconds(
    payload.stages.flatMap((st) => st.series.map((s) => s.shot_times)),
  );

  return {
    stage_totals,
    total_score,
    stage_elapsed_seconds,
    total_elapsed_seconds,
    passed: total_score >= config.pass_threshold,
  };
}
