/** Selection-test scoring — shared types for templates, payloads, and computed results. */

export type ScoringTemplateId = 'APM' | 'RFP' | 'STP' | 'SPP' | 'PAIR';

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
  /** HLV notation: viên đầu / viên cuối — e.g. "211/744" = viên 1 @ 2,11s, viên 10 @ 7,44s. */
  shot_times: string | null;
  /** @deprecated Derived from shot_times; kept for legacy payloads. */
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
  /** Per-series totals C1…Cn — used for ISSF series count-back. */
  series_scores: number[];
  /** Flattened shot rank-values #1…#60 — ISSF shot count-back (10x = 10.5 > 10). */
  shot_scores: number[];
  /** @deprecated Use series_scores count-back instead. */
  last_series_score: number;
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
  /** HLV notation per shot — e.g. "211/744". */
  shot_times: string | null;
  /** @deprecated Derived from shot_times; kept for legacy payloads. */
  elapsed_seconds: number | null;
}

/** Bắn thử mỗi stage — giống STP trial; không cộng vào tổng stage. */
export interface SppTrialInput {
  score: number | null;
  sim_shots?: SimShotMark[] | null;
}

export interface SppStageInput {
  trial: SppTrialInput;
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
  stage_elapsed_seconds: [number | null, number | null];
  total_elapsed_seconds: number | null;
  passed: boolean;
}

// ---- STP ----
export interface StpSeriesInput {
  score: number | null;
  inner_tens: number | null;
  sim_shots?: SimShotMark[] | null;
  /** HLV notation for series elapsed time. */
  shot_times?: string | null;
  elapsed_seconds?: number | null;
  /** Training analysis — sum of decimal scores for sim shots. */
  decimal_total?: number | null;
}

export interface StpTrialInput {
  score: number | null;
  sim_shots?: SimShotMark[] | null;
  decimal_total?: number | null;
}

export interface StpScorePayload {
  trial: StpTrialInput;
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
  /** Seconds per scored series in each phase (precision / 20s / 10s). */
  phase_limits_seconds?: [number, number, number];
  /** Preparation time before rapid series (LOAD). */
  load_seconds?: number;
  /** ATTENTION → target turn delay (± jitter). */
  attention_countdown_seconds?: number;
  attention_countdown_jitter_seconds?: number;
  shots_per_series?: number;
}

export interface StpComputed {
  total_score: number;
  total_inner_tens: number;
  total_elapsed_seconds: number | null;
  passed: boolean;
}

// ---- RFP ----
export interface RfpStringSlot {
  score: number | null;
  sim_shots?: SimShotMark[] | null;
  /** HLV notation per string — e.g. "211/744" = viên 1 @ 2,11s, viên 5 @ 7,44s. */
  shot_times?: string | null;
  /** @deprecated Derived from shot_times; kept for legacy payloads. */
  elapsed_seconds?: number | null;
}

export interface RfpPhasePair {
  l1: number | null;
  l2: number | null;
}

export interface RfpPhaseSlots {
  l1: RfpStringSlot;
  l2: RfpStringSlot;
}

export interface RfpRoundInput {
  /** 8s sighting/practice string — scored, not counted in round total. */
  trial: RfpStringSlot;
  s8: RfpPhaseSlots;
  s6: RfpPhaseSlots;
  s4: RfpPhaseSlots;
  /** @deprecated round-level sim — migrated to trial on load */
  target_image?: string | null;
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
  round_elapsed_seconds: [number | null, number | null];
  total_elapsed_seconds: number | null;
  passed: boolean;
}

export interface PassOverride {
  pass_override: boolean | null;
  pass_override_reason: string | null;
}

export type AnyScorePayload = ApmScorePayload | SppScorePayload | StpScorePayload | RfpScorePayload;
