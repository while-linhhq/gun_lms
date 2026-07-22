/** Selection-test scoring — shared types for templates, payloads, and computed results. */

export type ScoringTemplateId = 'APM' | 'RFP' | 'STP' | 'SPP';

export type CompetitionGender = 'male' | 'female';

export type SelectionAttendanceStatus =
  | 'pending'
  | 'present'
  | 'absent'
  | 'excused'
  | 'incomplete'
  | 'disqualified';

/** Interactive simulated-target hit (normalized coords on face). */
export interface SimShotMark {
  id: string;
  /** -1..1, 0 = center, +x right, +y down */
  nx: number;
  ny: number;
  score: number;
  innerTen: boolean;
}

// ---- APM ----
export interface ApmSeriesInput {
  score: number | null;
  inner_tens: number | null;
  target_image: string | null;
  target_image_crop?: string | null;
  /** Shots on simulated target; drives score/inner_tens when present. */
  sim_shots?: SimShotMark[] | null;
  elapsed_seconds: number | null;
}

export interface ApmTrialInput {
  target_image: string | null;
  target_image_crop?: string | null;
  sim_shots?: SimShotMark[] | null;
  note?: string | null;
}

export interface ApmScorePayload {
  trial: ApmTrialInput;
  series: ApmSeriesInput[];
  note?: string | null;
}

export interface ApmEventConfig {
  time_limit_seconds: number;
  pass_threshold: number;
  series_count: number;
  max_series_score: number;
  display_name?: string;
}

export interface ApmComputed {
  total_score: number;
  total_inner_tens: number;
  last_elapsed_seconds: number | null;
  remaining_seconds: number | null;
  passed: boolean;
}

// ---- SPP ----
export interface SppSeriesInput {
  score: number | null;
  target_image: string | null;
  target_image_crop?: string | null;
  sim_shots?: SimShotMark[] | null;
  elapsed_seconds: number | null;
}

export interface SppStageInput {
  series: SppSeriesInput[];
}

export interface SppScorePayload {
  stages: [SppStageInput, SppStageInput];
  note?: string | null;
}

export interface SppEventConfig {
  pass_threshold: number;
  series_per_stage: number;
  max_series_score: number;
  display_name?: string;
}

export interface SppComputed {
  stage_totals: [number, number];
  total_score: number;
  passed: boolean;
}

// ---- STP ----
export interface StpSeriesInput {
  score: number | null;
  inner_tens: number | null;
}

export interface StpScorePayload {
  trial: { score: number | null };
  phase1: StpSeriesInput[];
  phase2: StpSeriesInput[];
  phase3: StpSeriesInput[];
  note?: string | null;
}

export interface StpEventConfig {
  pass_threshold: number;
  max_total: number;
  series_per_phase: number;
  max_series_score: number;
  display_name?: string;
}

export interface StpComputed {
  total_score: number;
  total_inner_tens: number;
  passed: boolean;
}

// ---- RFP ----
export interface RfpPhasePair {
  l1: number | null;
  l2: number | null;
}

export interface RfpRoundInput {
  trial: { score: number | null };
  s8: RfpPhasePair;
  s6: RfpPhasePair;
  s4: RfpPhasePair;
  target_image: string | null;
  target_image_crop?: string | null;
  sim_shots?: SimShotMark[] | null;
}

export interface RfpScorePayload {
  rounds: [RfpRoundInput, RfpRoundInput];
  note?: string | null;
}

export interface RfpEventConfig {
  pass_threshold: number;
  max_grand_total: number;
  display_name?: string;
}

export interface RfpComputed {
  round_totals: [number, number];
  grand_total: number;
  passed: boolean;
}

export interface PassOverride {
  pass_override: boolean | null;
  pass_override_reason: string | null;
}

export type AnyScorePayload = ApmScorePayload | SppScorePayload | StpScorePayload | RfpScorePayload;
