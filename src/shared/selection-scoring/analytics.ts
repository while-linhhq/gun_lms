import { computeScoreSheet } from './compute';
import { getTemplate } from './registry';
import { parseApmConfig } from './templates/apm';
import { parseSppConfig } from './templates/spp';
import { parseStpConfig } from './templates/stp';
import { parseRfpConfig } from './templates/rfp';

export interface SelectionNormalizationRow {
  participant_id: number;
  exam_id: number;
  exam_name: string;
  exam_date: string;
  athlete_id: number;
  content_id: number;
  scoring_template: string;
  config_json: string | null;
  score_payload_json: string | null;
  score_computed_json: string | null;
  pass_override: number | null;
}

export interface NormalizedSelectionAttempt {
  participant_id: number;
  exam_id: number;
  exam_name: string;
  exam_date: string;
  athlete_id: number;
  content_id: number;
  template: 'APM' | 'SPP' | 'STP' | 'RFP' | 'PAIR';
  score: number;
  max_score: number;
  percentage: number;
  passed: boolean;
}

export function maxScoreForTemplate(
  templateId: string,
  configJson: string | null | undefined,
): number | null {
  let maxScore: number;
  switch (templateId) {
    case 'APM': {
      const config = parseApmConfig(configJson);
      maxScore = config.series_count * config.max_series_score;
      break;
    }
    case 'SPP': {
      const config = parseSppConfig(configJson);
      maxScore = config.series_per_stage * 2 * config.max_series_score;
      break;
    }
    case 'STP':
      maxScore = parseStpConfig(configJson).max_total;
      break;
    case 'RFP':
      maxScore = parseRfpConfig(configJson).max_grand_total;
      break;
    default:
      return null;
  }
  return Number.isFinite(maxScore) && maxScore > 0 ? maxScore : null;
}

function parseComputed(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw?.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

function resolveComputed(row: SelectionNormalizationRow): Record<string, unknown> | null {
  const template = getTemplate(row.scoring_template);
  if (!template) return null;

  const payload = parseComputed(row.score_payload_json);
  if (payload) {
    try {
      return computeScoreSheet(row.scoring_template, payload, row.config_json);
    } catch {
      // Fall through to stored computed result.
    }
  }
  return parseComputed(row.score_computed_json);
}

export function normalizeSelectionAttempt(
  row: SelectionNormalizationRow,
): NormalizedSelectionAttempt | null {
  const template = getTemplate(row.scoring_template);
  if (!template) return null;

  const computed = resolveComputed(row);
  if (!computed) return null;
  const score = template.rankValue(computed);
  const maxScore = maxScoreForTemplate(row.scoring_template, row.config_json);
  if (!Number.isFinite(score) || score <= 0 || maxScore === null) return null;

  const passed = row.pass_override !== null
    ? row.pass_override === 1
    : typeof computed.pass_effective === 'boolean'
      ? computed.pass_effective
      : computed.passed === true;

  return {
    participant_id: row.participant_id,
    exam_id: row.exam_id,
    exam_name: row.exam_name,
    exam_date: row.exam_date,
    athlete_id: row.athlete_id,
    content_id: row.content_id,
    template: template.id,
    score,
    max_score: maxScore,
    percentage: score / maxScore * 100,
    passed,
  };
}
