import type { ApmComputed } from './types';

const SHOTS_PER_SERIES = 10;

function asApmComputed(raw: Record<string, unknown>): ApmComputed {
  return raw as unknown as ApmComputed;
}

/**
 * ISSF AP60 tie-break after equal total score (higher return = ranks above).
 * 1. Inner 10s (10x) · 2. Series count-back C6→C1 · 3. Shot count-back #60→#1
 *    (trên từng viên: 10x xếp trên 10 thường — GTR 6.15.1.c)
 */
export function compareApmIssfTieBreak(
  aRaw: Record<string, unknown>,
  bRaw: Record<string, unknown>,
): number {
  const a = asApmComputed(aRaw);
  const b = asApmComputed(bRaw);

  const innerDiff = (b.total_inner_tens ?? 0) - (a.total_inner_tens ?? 0);
  if (innerDiff !== 0) return innerDiff;

  const seriesA = a.series_scores ?? [];
  const seriesB = b.series_scores ?? [];
  const seriesLen = Math.max(seriesA.length, seriesB.length);
  for (let i = seriesLen - 1; i >= 0; i--) {
    const diff = (seriesB[i] ?? 0) - (seriesA[i] ?? 0);
    if (diff !== 0) return diff;
  }

  const shotsA = a.shot_scores ?? [];
  const shotsB = b.shot_scores ?? [];
  const shotLen = Math.max(shotsA.length, shotsB.length);
  for (let i = shotLen - 1; i >= 0; i--) {
    const diff = (shotsB[i] ?? 0) - (shotsA[i] ?? 0);
    if (diff !== 0) return diff;
  }

  return 0;
}

/** Encode shot for count-back: 10x > 10 (ISSF 6.15.1.c). */
export function apmShotRankValue(score: number, innerTen?: boolean): number {
  if (innerTen && score >= 10) return 10.5;
  return score;
}

/** Flatten sim_shots into 60 rank-values (series 1→6, shot 1→10). */
export function buildApmShotScores(
  series: { sim_shots?: { score: number; innerTen?: boolean }[] | null }[],
  seriesCount: number,
): number[] {
  const out: number[] = [];
  for (let si = 0; si < seriesCount; si++) {
    const marks = series[si]?.sim_shots ?? [];
    for (let shot = 0; shot < SHOTS_PER_SERIES; shot++) {
      const m = marks[shot];
      out.push(m ? apmShotRankValue(m.score, m.innerTen) : 0);
    }
  }
  return out;
}
