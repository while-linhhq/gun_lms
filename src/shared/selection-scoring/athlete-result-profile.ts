import {
  aggregateContentResults,
  type ContentLeaderboardRow,
  type RawParticipantResultRow,
} from './aggregate-results';
import { compareRankComputed, computeScoreSheet, effectivePass } from './compute';
import { getTemplate } from './registry';
import { extractChartDataFromPayload, type TemplateChartData } from './result-charts';

export interface AthleteAttemptDetail {
  participant_id: number;
  exam_id: number;
  exam_name: string;
  exam_date: string;
  score: number;
  rank: number | null;
  passed: boolean;
  attendance_status: string;
  computed: Record<string, unknown>;
  chart: TemplateChartData;
}

export interface AthleteResultProfile {
  athlete: {
    athlete_id: number;
    full_name: string;
    gender: string | null;
    athlete_code: string | null;
    avatar_path: string | null;
  };
  content: {
    id: number;
    name: string;
    scoring_template: string;
    pass_threshold: number;
    max_score_hint: string;
  };
  aggregate_rank: number | null;
  best_score: number;
  best_passed: boolean;
  best_attempt: AthleteAttemptDetail | null;
  attempts: AthleteAttemptDetail[];
  progress: { date: string; score: number; exam_name: string; passed: boolean }[];
}

function buildAttemptDetail(
  templateId: string,
  configJson: string | null | undefined,
  row: RawParticipantResultRow,
): AthleteAttemptDetail {
  let payloadRaw: unknown = {};
  if (row.score_payload_json) {
    try { payloadRaw = JSON.parse(row.score_payload_json); } catch { /* ignore */ }
  }
  const computed = computeScoreSheet(templateId, payloadRaw, configJson);
  const tpl = getTemplate(templateId);
  const score = tpl ? tpl.rankValue(computed) : 0;

  return {
    participant_id: row.participant_id,
    exam_id: row.exam_id,
    exam_name: row.exam_name,
    exam_date: row.exam_date,
    score,
    rank: row.rank,
    passed: effectivePass(computed, {
      pass_override: row.pass_override === null ? null : row.pass_override === 1,
      pass_override_reason: row.pass_override_reason,
    }),
    attendance_status: row.attendance_status,
    computed,
    chart: extractChartDataFromPayload(templateId, payloadRaw, configJson),
  };
}

export function buildAthleteResultProfile(
  templateId: string,
  configJson: string | null | undefined,
  content: { id: number; name: string; pass_threshold: number; max_score_hint: string },
  athleteRows: RawParticipantResultRow[],
  leaderboardRow?: ContentLeaderboardRow,
): AthleteResultProfile | null {
  if (!athleteRows.length) return null;

  const first = athleteRows[0];
  const attempts = athleteRows
    .map((r) => buildAttemptDetail(templateId, configJson, r))
    .sort((a, b) => b.exam_date.localeCompare(a.exam_date));

  const tpl = getTemplate(templateId);
  let best = attempts.find((a) => a.score > 0) ?? null;
  for (const a of attempts) {
    if (a.score <= 0) continue;
    if (!best || a.score > best.score) best = a;
    else if (
      best && a.score === best.score && tpl
      && compareRankComputed(tpl, a.computed, best.computed) > 0
    ) {
      best = a;
    }
  }

  const progress = [...attempts]
    .filter((a) => a.score > 0)
    .sort((a, b) => a.exam_date.localeCompare(b.exam_date))
    .map((a) => ({
      date: a.exam_date,
      score: a.score,
      exam_name: a.exam_name,
      passed: a.passed,
    }));

  return {
    athlete: {
      athlete_id: first.athlete_id,
      full_name: first.full_name,
      gender: first.gender,
      athlete_code: first.athlete_code,
      avatar_path: first.avatar_path,
    },
    content: {
      id: content.id,
      name: content.name,
      scoring_template: templateId,
      pass_threshold: content.pass_threshold,
      max_score_hint: content.max_score_hint,
    },
    aggregate_rank: leaderboardRow?.aggregate_rank ?? null,
    best_score: leaderboardRow?.best_score ?? best?.score ?? 0,
    best_passed: leaderboardRow?.best_passed ?? best?.passed ?? false,
    best_attempt: best,
    attempts,
    progress,
  };
}

export function getLeaderboardRowForAthlete(
  contentId: number,
  templateId: string,
  configJson: string | null | undefined,
  contentName: string,
  examCount: number,
  allRows: RawParticipantResultRow[],
  athleteId: number,
): ContentLeaderboardRow | undefined {
  const agg = aggregateContentResults(
    templateId,
    configJson,
    { id: contentId, name: contentName },
    examCount,
    allRows,
  );
  return agg.leaderboard.find((r) => r.athlete_id === athleteId);
}
