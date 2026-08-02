// Shared types + IPC channel contract between main and renderer.

import type { AthleteTagColor } from './athlete-tags';

export interface EvaluationTag {
  id: number;
  name: string;
  color: AthleteTagColor;
  is_active: boolean;
}

export interface AthleteTag extends EvaluationTag {
  athlete_id: number;
  usage_count: number;
  last_used_at: string | null;
}

export interface AthleteTagSummary {
  id: number;
  name: string;
  color: AthleteTagColor;
  usage_count: number;
  selection_usage_count: number;
  training_usage_count: number;
  last_used_at: string | null;
}

export interface TaggedSelectionHistoryItem {
  participant_id: number;
  exam_id: number;
  exam_date: string;
  exam_name: string;
  content_name: string;
  score_computed_json: string | null;
  note: string | null;
  tags: EvaluationTag[];
}

export interface TaggedTrainingHistoryItem {
  session_record_id: number;
  session_id: number;
  session_date: string;
  discipline_name: string;
  performance_score: number | null;
  coach_comment: string | null;
  tags: EvaluationTag[];
}

export interface SelectionParticipantRow {
  id: number;
  exam_id: number;
  athlete_id: number;
  attendance_status: string;
  rank: number | null;
  pass_override: number | null;
  pass_override_reason: string | null;
  score_payload_json: string;
  score_computed_json: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
  tags: EvaluationTag[];
}

export interface SelectionExamDetailRow extends SelectionParticipantRow {}

export interface SessionRecordDetailRow extends SessionRecordRow {
  tags: EvaluationTag[];
}

export type { AthleteTagColor } from './athlete-tags';

export interface AthleteTagsListInput {
  athlete_id: number;
  include_inactive?: boolean;
}
export interface AthleteTagCreateInput { athlete_id: number; name: string; color: AthleteTagColor; }
export interface AthleteTagUpdateInput { tag_id: number; name: string; color: AthleteTagColor; }
export interface AthleteTagArchiveInput { tag_id: number; }
export interface AthleteTagSummaryInput { athlete_id: number; tag_id?: number; }
export interface AthleteEvaluationHistoryInput { athlete_id: number; tag_id?: number; }
export interface AthleteEvaluationHistory {
  selection: TaggedSelectionHistoryItem[];
  training: TaggedTrainingHistoryItem[];
}
export interface SelectionParticipantUpdateInput {
  attendance_status?: 'pending' | 'present' | 'absent' | 'excused' | 'incomplete' | 'disqualified';
  note?: string | null;
  score_payload?: unknown;
  score_payload_json?: string;
  pass_override?: boolean | null;
  pass_override_reason?: string | null;
  tag_ids?: number[];
}
export interface SessionRecordSaveInput {
  id?: number;
  session_id: number;
  athlete_id: number;
  attendance_status?: string;
  late_minutes?: number;
  performance_score?: number | null;
  score_detail_json?: string | null;
  live_ammo?: number;
  dry_fire?: number;
  confirm_photo_path?: string | null;
  coach_comment?: string | null;
  errors?: Array<{ error_id: number; severity?: string; note?: string | null }>;
  tag_ids?: number[];
}
export type SessionRecordSaveBatchInput = SessionRecordSaveInput[];
export type SessionRecordSaveOutput = SessionRecordDetailRow;
export type SessionRecordSaveBatchOutput = SessionRecordDetailRow[];

export interface TeamRow {
  id: number;
  name: string;
  description: string | null;
  status: string;
  season_goals: string | null;
  coach_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface TeamMemberRow {
  id: number;
  team_id: number;
  athlete_id: number;
  role: string;
  joined_at: string;
}

export interface AthleteRow {
  id: number;
  full_name: string;
  dob: string | null;
  gender: string | null;
  phone: string | null;
  avatar_path: string | null;
  join_date: string | null;
  status: string;
  notes: string | null;
  skill_group: string | null;
  created_at: string;
  updated_at: string;
}

export interface DisciplineRow {
  id: number;
  name: string;
  distance_m: number | null;
  series_count: number | null;
  shots_per_series: number | null;
  max_score: number | null;
  scoring_type: string;
  is_active: number;
  created_at: string;
}

export interface SessionRow {
  id: number;
  team_id: number | null;
  discipline_id: number | null;
  plan_id: number | null;
  session_date: string;
  location: string | null;
  title: string | null;
  note: string | null;
  created_at: string;
}

export interface SessionRecordRow {
  id: number;
  session_id: number;
  athlete_id: number;
  attendance_status: string;
  late_minutes: number | null;
  performance_score: number | null;
  score_detail_json: string | null;
  live_ammo: number | null;
  dry_fire: number | null;
  confirm_photo_path: string | null;
  coach_comment: string | null;
  created_at: string;
  tags: EvaluationTag[];
}

export interface TrainingPlanRow {
  id: number;
  team_id: number | null;
  title: string;
  content: string | null;
  discipline_id: number | null;
  tags: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlanFileRow {
  id: number;
  plan_id: number;
  file_name: string;
  ext: string;
  mime: string | null;
  size_bytes: number;
  storage_key: string;
  sort_order: number;
  created_at?: string;
}

export interface PlanPeriodRow {
  id: number;
  team_id: number | null;
  period_type: string;
  period_start: string;
  period_end: string | null;
  title: string;
  content: string | null;
  created_at: string;
}

export interface ScheduleEventRow {
  id: number;
  team_id: number | null;
  event_type: string;
  title: string;
  start_datetime: string;
  end_datetime: string | null;
  location: string | null;
  plan_id: number | null;
  discipline_id: number | null;
  session_id: number | null;
  color: string | null;
  note: string | null;
}

export interface ResourceRow {
  id: number;
  team_id: number | null;
  name: string;
  resource_type: string;
  unit: string | null;
  current_qty: number;
  min_qty: number | null;
  note: string | null;
}

export interface ResourceTxnRow {
  id: number;
  resource_id: number;
  txn_type: string;
  quantity: number;
  session_id: number | null;
  txn_date: string;
  note: string | null;
}

export interface TechnicalErrorRow {
  id: number;
  name: string;
  category: string | null;
  description: string | null;
  is_active: number;
}

export interface CoachJournalRow {
  id: number;
  session_id: number | null;
  journal_date: string;
  content: string;
  mood: string | null;
  tags: string | null;
  created_at: string;
}

export interface ProgressPoint {
  session_id: number;
  session_date: string;
  score: number;
}

export interface AthleteTrend {
  athlete_id: number;
  full_name: string;
  discipline_id: number;
  discipline_name: string;
  first_score: number;
  last_score: number;
  delta: number;
  avg_last10: number;
  points: ProgressPoint[];
  declining3: boolean;
}

export interface DashboardStats {
  athleteCount: number;
  sessionCount: number;
  attendanceRate: number;
  ammoThisMonth: number;
  topImproved: AthleteTrend[];
  topDeclined: AthleteTrend[];
  lowStock: ResourceRow[];
}
