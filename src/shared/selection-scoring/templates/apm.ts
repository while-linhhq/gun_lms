import type { ApmComputed, ApmEventConfig, ApmScorePayload, ApmSeriesInput } from '../types';
import { normalizeSimShots } from '../simulated-targets';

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

export function emptyApmPayload(seriesCount = APM_SERIES_COUNT): ApmScorePayload {
  const series: ApmSeriesInput[] = Array.from({ length: seriesCount }, () => ({
    score: null,
    inner_tens: null,
    target_image: null,
    elapsed_seconds: null,
  }));
  return { trial: { target_image: null }, series, note: null };
}

export function normalizeApmPayload(
  raw: unknown,
  seriesCount = APM_SERIES_COUNT,
): ApmScorePayload {
  const base = emptyApmPayload(seriesCount);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<ApmScorePayload>;
  const trial = obj.trial && typeof obj.trial === 'object'
    ? {
        target_image: typeof obj.trial.target_image === 'string' ? obj.trial.target_image : null,
        target_image_crop: typeof obj.trial.target_image_crop === 'string' ? obj.trial.target_image_crop : null,
        sim_shots: normalizeSimShots((obj.trial as { sim_shots?: unknown }).sim_shots),
        note: typeof obj.trial.note === 'string' ? obj.trial.note : null,
      }
    : base.trial;

  const series = Array.from({ length: seriesCount }, (_, i) => {
    const src = Array.isArray(obj.series) ? obj.series[i] : undefined;
    if (!src || typeof src !== 'object') return base.series[i];
    const row = src as Partial<ApmSeriesInput>;
    return {
      score: row.score != null && !Number.isNaN(Number(row.score)) ? Number(row.score) : null,
      inner_tens: row.inner_tens != null && !Number.isNaN(Number(row.inner_tens))
        ? Number(row.inner_tens)
        : null,
      target_image: typeof row.target_image === 'string' ? row.target_image : null,
      target_image_crop: typeof row.target_image_crop === 'string' ? row.target_image_crop : null,
      sim_shots: normalizeSimShots(row.sim_shots),
      elapsed_seconds: row.elapsed_seconds != null && !Number.isNaN(Number(row.elapsed_seconds))
        ? Number(row.elapsed_seconds)
        : null,
    };
  });

  return {
    trial,
    series,
    note: typeof obj.note === 'string' ? obj.note : null,
  };
}

export function computeApm(payload: ApmScorePayload, config: ApmEventConfig): ApmComputed {
  const total_score = payload.series.reduce((sum, s) => sum + (s.score ?? 0), 0);
  const total_inner_tens = payload.series.reduce((sum, s) => sum + (s.inner_tens ?? 0), 0);
  const elapsedList = payload.series
    .map((s) => s.elapsed_seconds)
    .filter((v): v is number => v != null && !Number.isNaN(v));
  const last_elapsed_seconds = elapsedList.length ? Math.max(...elapsedList) : null;
  const remaining_seconds = last_elapsed_seconds != null
    ? config.time_limit_seconds - last_elapsed_seconds
    : null;
  const passed = total_score >= config.pass_threshold;

  return {
    total_score,
    total_inner_tens,
    last_elapsed_seconds,
    remaining_seconds,
    passed,
  };
}
