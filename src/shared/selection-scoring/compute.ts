import { getTemplate } from './registry';
import type { PassOverride } from './types';

export function computeScoreSheet(
  templateId: string,
  payloadRaw: unknown,
  configJson: string | null | undefined,
): Record<string, unknown> {
  const tpl = getTemplate(templateId);
  if (!tpl) return { passed: false };
  const normalized = tpl.normalizePayload(payloadRaw, configJson);
  return tpl.compute(normalized, configJson);
}

export function effectivePass(
  computed: Record<string, unknown>,
  override: PassOverride,
): boolean {
  if (override.pass_override === true) return true;
  if (override.pass_override === false) return false;
  return Boolean(computed.passed);
}

export interface RankCandidate {
  participantId: number;
  attendance_status: string;
  computed: Record<string, unknown>;
}

function compareTieBreaks(
  tieBreaks: ((computed: Record<string, unknown>) => number)[],
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): number {
  for (const fn of tieBreaks) {
    const diff = fn(b) - fn(a);
    if (diff !== 0) return diff;
  }
  return 0;
}

function tieBreakFns(tpl: {
  rankTieBreaks?: ((c: Record<string, unknown>) => number)[];
  rankTieBreak: (c: Record<string, unknown>) => number;
}) {
  return tpl.rankTieBreaks?.length ? tpl.rankTieBreaks : [tpl.rankTieBreak];
}

/** Positive → b ranks above a. */
export function compareRankComputed(
  tpl: {
    rankValue: (c: Record<string, unknown>) => number;
    rankTieBreak: (c: Record<string, unknown>) => number;
    rankTieBreaks?: ((c: Record<string, unknown>) => number)[];
    rankCompare?: (a: Record<string, unknown>, b: Record<string, unknown>) => number;
  },
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): number {
  const scoreDiff = tpl.rankValue(b) - tpl.rankValue(a);
  if (scoreDiff !== 0) return scoreDiff;
  if (tpl.rankCompare) return tpl.rankCompare(a, b);
  return compareTieBreaks(tieBreakFns(tpl), a, b);
}

export function computeRanks(
  templateId: string,
  candidates: RankCandidate[],
): Map<number, number | null> {
  const tpl = getTemplate(templateId);
  const ranks = new Map<number, number | null>();
  if (!tpl) {
    for (const c of candidates) ranks.set(c.participantId, null);
    return ranks;
  }

  const eligible = candidates
    .filter((c) => c.attendance_status === 'present')
    .sort((a, b) => compareRankComputed(tpl, a.computed, b.computed));

  let rank = 1;
  for (let i = 0; i < eligible.length; i++) {
    if (i > 0) {
      const prev = eligible[i - 1];
      const cur = eligible[i];
      const tied = compareRankComputed(tpl, prev.computed, cur.computed) === 0;
      if (!tied) rank = i + 1;
    }
    ranks.set(eligible[i].participantId, rank);
  }

  for (const c of candidates) {
    if (!ranks.has(c.participantId)) ranks.set(c.participantId, null);
  }
  return ranks;
}
