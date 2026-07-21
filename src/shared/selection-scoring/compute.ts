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
    .sort((a, b) => {
      const diff = tpl.rankValue(b.computed) - tpl.rankValue(a.computed);
      if (diff !== 0) return diff;
      return tpl.rankTieBreak(b.computed) - tpl.rankTieBreak(a.computed);
    });

  let rank = 1;
  for (let i = 0; i < eligible.length; i++) {
    if (i > 0) {
      const prev = eligible[i - 1];
      const cur = eligible[i];
      const tied =
        tpl.rankValue(prev.computed) === tpl.rankValue(cur.computed)
        && tpl.rankTieBreak(prev.computed) === tpl.rankTieBreak(cur.computed);
      if (!tied) rank = i + 1;
    }
    ranks.set(eligible[i].participantId, rank);
  }

  for (const c of candidates) {
    if (!ranks.has(c.participantId)) ranks.set(c.participantId, null);
  }
  return ranks;
}
