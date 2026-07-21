import type { StpComputed, StpEventConfig, StpScorePayload, StpSeriesInput } from '../types';

export const STP_SERIES_PER_PHASE = 4;
export const STP_MAX_SERIES_SCORE = 50;
export const STP_MAX_TOTAL = 600;

export const DEFAULT_STP_CONFIG: StpEventConfig = {
  pass_threshold: 560,
  max_total: STP_MAX_TOTAL,
  series_per_phase: STP_SERIES_PER_PHASE,
  max_series_score: STP_MAX_SERIES_SCORE,
  display_name: '25m Standard Pistol',
};

export function parseStpConfig(raw: string | null | undefined): StpEventConfig {
  if (!raw?.trim()) return { ...DEFAULT_STP_CONFIG };
  try {
    const p = JSON.parse(raw) as Partial<StpEventConfig>;
    return {
      pass_threshold: Number(p.pass_threshold) || DEFAULT_STP_CONFIG.pass_threshold,
      max_total: Number(p.max_total) || STP_MAX_TOTAL,
      series_per_phase: Number(p.series_per_phase) || STP_SERIES_PER_PHASE,
      max_series_score: Number(p.max_series_score) || STP_MAX_SERIES_SCORE,
      display_name: p.display_name ?? DEFAULT_STP_CONFIG.display_name,
    };
  } catch {
    return { ...DEFAULT_STP_CONFIG };
  }
}

function emptyPhase(n: number): StpSeriesInput[] {
  return Array.from({ length: n }, () => ({ score: null, inner_tens: null }));
}

export function emptyStpPayload(n = STP_SERIES_PER_PHASE): StpScorePayload {
  return {
    trial: { score: null },
    phase1: emptyPhase(n),
    phase2: emptyPhase(n),
    phase3: emptyPhase(n),
    note: null,
  };
}

function normPhase(src: unknown, n: number): StpSeriesInput[] {
  const base = emptyPhase(n);
  if (!Array.isArray(src)) return base;
  return base.map((b, i) => {
    const row = src[i];
    if (!row || typeof row !== 'object') return b;
    const r = row as Partial<StpSeriesInput>;
    return {
      score: r.score != null && !Number.isNaN(Number(r.score)) ? Number(r.score) : null,
      inner_tens: r.inner_tens != null && !Number.isNaN(Number(r.inner_tens))
        ? Number(r.inner_tens)
        : null,
    };
  });
}

export function normalizeStpPayload(raw: unknown, n = STP_SERIES_PER_PHASE): StpScorePayload {
  const base = emptyStpPayload(n);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<StpScorePayload>;
  const trial = obj.trial && typeof obj.trial === 'object'
    ? { score: obj.trial.score != null ? Number(obj.trial.score) : null }
    : base.trial;
  return {
    trial,
    phase1: normPhase(obj.phase1, n),
    phase2: normPhase(obj.phase2, n),
    phase3: normPhase(obj.phase3, n),
    note: typeof obj.note === 'string' ? obj.note : null,
  };
}

function sumPhase(phase: StpSeriesInput[]): { score: number; tens: number } {
  return phase.reduce(
    (acc, s) => ({ score: acc.score + (s.score ?? 0), tens: acc.tens + (s.inner_tens ?? 0) }),
    { score: 0, tens: 0 },
  );
}

export function computeStp(payload: StpScorePayload, config: StpEventConfig): StpComputed {
  const p1 = sumPhase(payload.phase1);
  const p2 = sumPhase(payload.phase2);
  const p3 = sumPhase(payload.phase3);
  const total_score = p1.score + p2.score + p3.score;
  const total_inner_tens = p1.tens + p2.tens + p3.tens;
  return {
    total_score,
    total_inner_tens,
    passed: total_score >= config.pass_threshold,
  };
}
