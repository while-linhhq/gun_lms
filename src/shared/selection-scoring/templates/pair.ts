// PAIR — bắn cặp song song 25m. Mỗi người = 1 RFP round (trial + 3 cột × 2 lane 5 viên).
import type { RfpEventConfig, RfpRoundInput, RfpStringSlot } from '../types';
import { parseRfpConfig, emptyRound, normRound, rfpSlotScore } from './rfp';

/** Mỗi người tối đa 300 (6 cột × 50). */
export const PAIR_MAX_MEMBER_TOTAL = 300;

export const DEFAULT_PAIR_CONFIG: RfpEventConfig = {
  pass_threshold: 250,
  max_grand_total: PAIR_MAX_MEMBER_TOTAL,
  display_name: 'Bắn cặp song song 25m (PAIR)',
};

export function parsePairConfig(raw: string | null | undefined): RfpEventConfig {
  if (!raw?.trim()) return { ...DEFAULT_PAIR_CONFIG };
  try {
    const p = JSON.parse(raw) as Partial<RfpEventConfig>;
    return {
      pass_threshold: Number(p.pass_threshold) || DEFAULT_PAIR_CONFIG.pass_threshold,
      max_grand_total: Number(p.max_grand_total) || DEFAULT_PAIR_CONFIG.max_grand_total,
      display_name: p.display_name ?? DEFAULT_PAIR_CONFIG.display_name,
    };
  } catch {
    return { ...DEFAULT_PAIR_CONFIG };
  }
}

export function emptyPairMember(): RfpRoundInput {
  return emptyRound();
}

export function normalizePairPayload(raw: unknown, target?: Parameters<typeof normRound>[1]): RfpRoundInput {
  return normRound(raw, target);
}

/** Tổng 1 người = 6 cột điểm (3 cột × 2 lane). Bắn thử không tính. */
export function pairMemberTotal(member: RfpRoundInput): number {
  return (
    rfpSlotScore(member.s8.l1)
    + rfpSlotScore(member.s8.l2)
    + rfpSlotScore(member.s6.l1)
    + rfpSlotScore(member.s6.l2)
    + rfpSlotScore(member.s4.l1)
    + rfpSlotScore(member.s4.l2)
  );
}

export type { RfpEventConfig, RfpStringSlot };
