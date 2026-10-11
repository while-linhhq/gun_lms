import type { ApmComputed, ApmEventConfig, ApmScorePayload, ApmSeriesInput } from '../types';
import {
  seriesElapsedSecondsFromNotation,
  sumSeriesElapsedSeconds,
  elapsedSecondsToShotTimes,
} from '../format-time';
import { buildApmShotScores } from '../apm-ranking';
import {
  normalizeSimShots,
  sumSimShotScores,
  countSimInnerTens,
  clampInnerTensInput,
  type SimulatedTargetDef,
} from '../simulated-targets';

export const APM_SERIES_COUNT = 6;
export const APM_MAX_SERIES_SCORE = 100;
export const APM_DEFAULT_TIME_LIMIT_SECONDS = 75 * 60;

export const DEFAULT_APM_CONFIG: ApmEventConfig = {
  time_limit_seconds: APM_DEFAULT_TIME_LIMIT_SECONDS,
  pass_threshold: 540,
  series_count: APM_SERIES_COUNT,
  max_series_score: APM_MAX_SERIES_SCORE,
  display_name: '10m Air Pistol',
};

export function parseApmConfig(raw: string | null | undefined): ApmEventConfig {
  if (!raw?.trim()) return { ...DEFAULT_APM_CONFIG };
  try {
    const parsed = JSON.parse(raw) as Partial<ApmEventConfig>;
    return {
      time_limit_seconds: Number(parsed.time_limit_seconds) || DEFAULT_APM_CONFIG.time_limit_seconds,
      pass_threshold: Number(parsed.pass_threshold) || DEFAULT_APM_CONFIG.pass_threshold,
      series_count: Number(parsed.series_count) || APM_SERIES_COUNT,
      max_series_score: Number(parsed.max_series_score) || APM_MAX_SERIES_SCORE,
      display_name: parsed.display_name ?? DEFAULT_APM_CONFIG.display_name,
    };
  } catch {
    return { ...DEFAULT_APM_CONFIG };
  }
}

function emptySeriesRow(): ApmSeriesInput {
  return {
    score: null,
    inner_tens: null,
    target_image: null,
    shot_times: null,
    elapsed_seconds: null,
  };
}

export function emptyApmPayload(seriesCount = APM_SERIES_COUNT): ApmScorePayload {
  const series: ApmSeriesInput[] = Array.from({ length: seriesCount }, () => emptySeriesRow());
  return { trial: { target_image: null }, series, note: null };
}

function normShotTimes(row: Partial<ApmSeriesInput>): string | null {
  if (typeof row.shot_times === 'string' && row.shot_times.trim()) {
    return row.shot_times.trim();
  }
  if (row.elapsed_seconds != null && !Number.isNaN(Number(row.elapsed_seconds))) {
    return elapsedSecondsToShotTimes(Number(row.elapsed_seconds));
  }
  return null;
}

export function normalizeApmPayload(
  raw: unknown,
  seriesCount = APM_SERIES_COUNT,
  target?: SimulatedTargetDef,
): ApmScorePayload {
  const base = emptyApmPayload(seriesCount);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<ApmScorePayload>;
  const trial = obj.trial && typeof obj.trial === 'object'
    ? {
        target_image: typeof obj.trial.target_image === 'string' ? obj.trial.target_image : null,
        target_image_crop: typeof obj.trial.target_image_crop === 'string' ? obj.trial.target_image_crop : null,
        sim_shots: normalizeSimShots((obj.trial as { sim_shots?: unknown }).sim_shots, target),
        note: typeof obj.trial.note === 'string' ? obj.trial.note : null,
      }
    : base.trial;

  const series = Array.from({ length: seriesCount }, (_, i) => {
    const src = Array.isArray(obj.series) ? obj.series[i] : undefined;
    if (!src || typeof src !== 'object') return base.series[i];
    const row = src as Partial<ApmSeriesInput>;
    const shot_times = normShotTimes(row);
    const sim_shots = normalizeSimShots(row.sim_shots, target);
    const fromSimScore = sumSimShotScores(sim_shots);
    const fromSimInner = countSimInnerTens(sim_shots);
    const manualInner = clampInnerTensInput(row.inner_tens, 10);
    return {
      score: fromSimScore ?? (row.score != null && !Number.isNaN(Number(row.score)) ? Number(row.score) : null),
      // 10x: HLV nhập tay ưu tiên; chỉ lấy từ bia khi chưa nhập.
      inner_tens: manualInner ?? fromSimInner,
      target_image: typeof row.target_image === 'string' ? row.target_image : null,
      target_image_crop: typeof row.target_image_crop === 'string' ? row.target_image_crop : null,
      sim_shots,
      shot_times,
      elapsed_seconds: shot_times ? seriesElapsedSecondsFromNotation(shot_times) : null,
    };
  });

  return {
    trial,
    series,
    note: typeof obj.note === 'string' ? obj.note : null,
  };
}

/** Inner 10s (10x): giá trị nhập / từ bia; để trống = 0 (không suy diễn). */
export function effectiveApmInnerTens(s: ApmSeriesInput): number {
  if (s.inner_tens != null && !Number.isNaN(s.inner_tens)) {
    return clampInnerTensInput(s.inner_tens, 10) ?? 0;
  }
  return 0;
}

export function seriesElapsedSeconds(s: ApmSeriesInput): number | null {
  if (s.shot_times?.trim()) return seriesElapsedSecondsFromNotation(s.shot_times);
  return s.elapsed_seconds;
}

export function computeApm(payload: ApmScorePayload, config: ApmEventConfig): ApmComputed {
  const seriesCount = config.series_count ?? APM_SERIES_COUNT;
  const total_score = payload.series.reduce((sum, s) => sum + (s.score ?? 0), 0);
  const total_inner_tens = payload.series.reduce((sum, s) => sum + effectiveApmInnerTens(s), 0);
  const series_scores = payload.series.map((s) => s.score ?? 0);
  const shot_scores = buildApmShotScores(payload.series, seriesCount);

  let last_series_score = 0;
  for (let i = payload.series.length - 1; i >= 0; i--) {
    const sc = payload.series[i].score;
    if (sc != null && sc > 0) {
      last_series_score = sc;
      break;
    }
  }

  const last_elapsed_seconds = sumSeriesElapsedSeconds(
    payload.series.map((s) => s.shot_times),
  );
  const remaining_seconds = last_elapsed_seconds != null
    ? config.time_limit_seconds - last_elapsed_seconds
    : null;
  const passed = total_score >= config.pass_threshold;

  return {
    total_score,
    total_inner_tens,
    series_scores,
    shot_scores,
    last_series_score,
    last_elapsed_seconds,
    remaining_seconds,
    passed,
  };
}
