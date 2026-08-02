import { computeRanks, compareRankComputed, computeScoreSheet } from './compute';
import { getTemplate } from './registry';
import { parseApmConfig } from './templates/apm';
import { parseSppConfig } from './templates/spp';
import { parseStpConfig } from './templates/stp';
import { parseRfpConfig } from './templates/rfp';

export interface ResultAttemptRow {
  participant_id: number;
  exam_id: number;
  exam_name: string;
  exam_date: string;
  score: number;
  rank: number | null;
  passed: boolean;
  attendance_status: string;
}

export interface ContentLeaderboardRow {
  athlete_id: number;
  full_name: string;
  gender: string | null;
  athlete_code: string | null;
  avatar_path: string | null;
  best_score: number;
  best_passed: boolean;
  aggregate_rank: number | null;
  attempt_count: number;
  last_exam_date: string | null;
  last_exam_name: string | null;
  attempts: ResultAttemptRow[];
}

export interface ContentResultsSummary {
  exam_count: number;
  athlete_count: number;
  scored_count: number;
  passed_count: number;
  pass_rate: number | null;
  avg_score: number | null;
  max_score: number | null;
  min_score: number | null;
}

export interface ContentResultsAggregate {
  content: {
    id: number;
    name: string;
    scoring_template: string;
    pass_threshold: number;
    max_score_hint: string;
  };
  summary: ContentResultsSummary;
  leaderboard: ContentLeaderboardRow[];
}

export interface RawParticipantResultRow {
  participant_id: number;
  exam_id: number;
  exam_name: string;
  exam_date: string;
  athlete_id: number;
  full_name: string;
  gender: string | null;
  athlete_code: string | null;
  avatar_path: string | null;
  rank: number | null;
  attendance_status: string;
  score_payload_json: string | null;
  score_computed_json: string | null;
  pass_override: number | null;
  pass_override_reason: string | null;
}

export function passThresholdForTemplate(
  templateId: string,
  configJson: string | null | undefined,
): number {
  switch (templateId) {
    case 'APM':
      return parseApmConfig(configJson).pass_threshold;
    case 'SPP':
      return parseSppConfig(configJson).pass_threshold;
    case 'STP':
      return parseStpConfig(configJson).pass_threshold;
    case 'RFP':
      return parseRfpConfig(configJson).pass_threshold;
    default:
      return 0;
  }
}

export function maxScoreHintForTemplate(templateId: string, configJson: string | null | undefined): string {
  switch (templateId) {
    case 'APM':
      return `${parseApmConfig(configJson).pass_threshold}+ đ`;
    case 'SPP':
      return `${parseSppConfig(configJson).max_series_score * 12} đ`;
    case 'STP':
      return `${parseStpConfig(configJson).max_total} đ`;
    case 'RFP':
      return `${parseRfpConfig(configJson).max_grand_total} đ`;
    default:
      return '—';
  }
}

function resolveComputed(
  templateId: string,
  configJson: string | null | undefined,
  row: RawParticipantResultRow,
): Record<string, unknown> {
  if (row.score_payload_json) {
    try {
      const raw = JSON.parse(row.score_payload_json);
      return computeScoreSheet(templateId, raw, configJson);
    } catch { /* fall through */ }
  }
  if (row.score_computed_json) {
    try {
      return JSON.parse(row.score_computed_json) as Record<string, unknown>;
    } catch { /* ignore */ }
  }
  return {};
}

function effectivePassed(computed: Record<string, unknown>, row: RawParticipantResultRow): boolean {
  if (row.pass_override !== null) return row.pass_override === 1;
  if (typeof computed.pass_effective === 'boolean') return computed.pass_effective;
  return computed.passed === true;
}

function isScoredAttempt(computed: Record<string, unknown>, templateId: string): boolean {
  const tpl = getTemplate(templateId);
  if (!tpl) return false;
  return tpl.rankValue(computed) > 0;
}

export function aggregateContentResults(
  templateId: string,
  configJson: string | null | undefined,
  content: { id: number; name: string },
  examCount: number,
  rows: RawParticipantResultRow[],
): ContentResultsAggregate {
  const tpl = getTemplate(templateId);

  const byAthlete = new Map<number, {
    meta: Pick<
      ContentLeaderboardRow,
      'athlete_id' | 'full_name' | 'gender' | 'athlete_code' | 'avatar_path'
    >;
    attempts: ResultAttemptRow[];
    bestComputed: Record<string, unknown>;
    bestScore: number;
    bestPassed: boolean;
  }>();

  for (const row of rows) {
    const computed = resolveComputed(templateId, configJson, row);
    const score = tpl ? tpl.rankValue(computed) : 0;
    const passed = effectivePassed(computed, row);
    const attempt: ResultAttemptRow = {
      participant_id: row.participant_id,
      exam_id: row.exam_id,
      exam_name: row.exam_name,
      exam_date: row.exam_date,
      score,
      rank: row.rank,
      passed,
      attendance_status: row.attendance_status,
    };

    let entry = byAthlete.get(row.athlete_id);
    if (!entry) {
      entry = {
        meta: {
          athlete_id: row.athlete_id,
          full_name: row.full_name,
          gender: row.gender,
          athlete_code: row.athlete_code,
          avatar_path: row.avatar_path,
        },
        attempts: [],
        bestComputed: {},
        bestScore: 0,
        bestPassed: false,
      };
      byAthlete.set(row.athlete_id, entry);
    }

    entry.attempts.push(attempt);

    const scored = isScoredAttempt(computed, templateId);
    const better =
      score > entry.bestScore
      || (score === entry.bestScore && tpl && compareRankComputed(tpl, computed, entry.bestComputed) > 0);

    if (scored && (entry.bestScore === 0 || better)) {
      entry.bestScore = score;
      entry.bestPassed = passed;
      entry.bestComputed = computed;
    } else if (!scored && entry.bestScore === 0) {
      entry.bestPassed = entry.bestPassed || passed;
    }
  }

  const leaderboardBase: ContentLeaderboardRow[] = [...byAthlete.values()].map((e) => {
    const sortedAttempts = [...e.attempts].sort((a, b) => b.exam_date.localeCompare(a.exam_date));
    const last = sortedAttempts[0];
    return {
      ...e.meta,
      best_score: e.bestScore,
      best_passed: e.bestPassed,
      aggregate_rank: null,
      attempt_count: e.attempts.length,
      last_exam_date: last?.exam_date ?? null,
      last_exam_name: last?.exam_name ?? null,
      attempts: sortedAttempts,
    };
  });

  const rankCandidates = leaderboardBase
    .filter((r) => r.best_score > 0)
    .map((r) => {
      const entry = byAthlete.get(r.athlete_id)!;
      return {
        participantId: r.athlete_id,
        attendance_status: 'present',
        computed: entry.bestComputed,
      };
    });

  const rankMap = tpl ? computeRanks(templateId, rankCandidates) : new Map<number, number | null>();

  const leaderboard = leaderboardBase
    .map((r) => ({
      ...r,
      aggregate_rank: r.best_score > 0 ? (rankMap.get(r.athlete_id) ?? null) : null,
    }))
    .sort((a, b) => {
      if (a.aggregate_rank != null && b.aggregate_rank != null) {
        return a.aggregate_rank - b.aggregate_rank;
      }
      if (a.aggregate_rank != null) return -1;
      if (b.aggregate_rank != null) return 1;
      return a.full_name.localeCompare(b.full_name, 'vi');
    });

  const scored = leaderboard.filter((r) => r.best_score > 0);
  const passedCount = leaderboard.filter((r) => r.best_passed).length;
  const scores = scored.map((r) => r.best_score);

  return {
    content: {
      id: content.id,
      name: content.name,
      scoring_template: templateId,
      pass_threshold: passThresholdForTemplate(templateId, configJson),
      max_score_hint: maxScoreHintForTemplate(templateId, configJson),
    },
    summary: {
      exam_count: examCount,
      athlete_count: leaderboard.length,
      scored_count: scored.length,
      passed_count: passedCount,
      pass_rate: leaderboard.length ? Math.round((passedCount / leaderboard.length) * 100) : null,
      avg_score: scores.length
        ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
        : null,
      max_score: scores.length ? Math.max(...scores) : null,
      min_score: scores.length ? Math.min(...scores) : null,
    },
    leaderboard,
  };
}
