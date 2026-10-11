// Renderer-side domain types mirroring DB rows (snake_case as returned by better-sqlite3).

export const ATHLETE_TAG_COLORS = [
  'red', 'orange', 'yellow', 'green',
  'blue', 'purple', 'pink', 'teal',
] as const;

export type AthleteTagColor = (typeof ATHLETE_TAG_COLORS)[number];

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

export interface AthleteEvaluationHistory {
  selection: TaggedSelectionHistoryItem[];
  training: TaggedTrainingHistoryItem[];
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
  // joined fields
  full_name?: string;
  avatar_path?: string | null;
  status?: string | null;
}

export interface TeamDetailed extends TeamRow {
  member_count: number;
  session_count: number;
}

export interface AthleteRow {
  id: number;
  full_name: string;
  dob: string | null;
  gender: string | null;
  phone: string | null;
  avatar_path: string | null;
  join_date: string | null;
  status: string | null;
  notes: string | null;
  athlete_code: string | null;
  ethnic_group: string | null;
  id_card: string | null;
  id_card_issue_date: string | null;
  id_card_issue_place: string | null;
  email: string | null;
  address: string | null;
  temporary_address: string | null;
  dormitory: string | null;
  height_cm: number | null;
  weight_kg: number | null;
  /** group_1 | group_2 | group_3 | unclassified */
  skill_group: string | null;
  gear_uniform_rifle: string | null;
  gear_shoes_shooting: string | null;
  gear_gloves_rifle: string | null;
  gear_belt_competition: string | null;
  gear_glasses_shooting: string | null;
  gear_blinder: string | null;
  gear_ear_protection: string | null;
}

export interface DisciplineRow {
  id: number;
  team_id: number | null;
  name: string;
  distance_m: number | null;
  series_count: number | null;
  shots_per_series: number | null;
  max_score: number | null;
  scoring_type: string | null;
  is_active: number | null;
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
  score_columns_json?: string | null;
  start_datetime?: string | null;
  end_datetime?: string | null;
  inventory_finalized_at?: string | null;
  default_live_ammo_per_athlete?: number | null;
  default_dry_fire_per_athlete?: number | null;
}

export interface SessionRecordRow {
  id: number;
  session_id: number;
  athlete_id: number;
  athlete_name?: string;
  attendance_status: string;
  late_minutes: number | null;
  performance_score: number | null;
  score_detail_json: string | null;
  live_ammo: number | null;
  dry_fire: number | null;
  confirm_photo_path: string | null;
  coach_comment: string | null;
  tags: EvaluationTag[];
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

export interface TrainingYearRow {
  id: number;
  year: number;
  created_at: string;
  updated_at: string;
  plan_count: number;
  competition_count: number;
  period_count: number;
}

export interface TrainingPlanRow {
  id: number;
  year_id: number | null;
  team_id: number | null;
  title: string;
  content: string | null;
  discipline_id: number | null;
  tags: string | null;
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

export interface PlanFilePayload {
  id: number;
  plan_id: number;
  file_name: string;
  ext: string;
  mime: string | null;
  size_bytes: number;
  dataBase64: string;
}

export interface AthleteLessonSchedule {
  id: number;
  plan_id: number;
  title: string;
  start_date: string;
  end_date: string;
  start_time: string | null;
  end_time: string | null;
  weekdays: string | null;
}

export interface AmmoScheduleLine {
  id: number;
  resource_id: number;
  resource_name: string;
  quantity: number;
}

export interface AthleteAmmoSchedule {
  id: number;
  template_id: number | null;
  name: string;
  start_date: string;
  end_date: string;
  start_time: string | null;
  end_time: string | null;
  note: string | null;
  weekdays: string | null;
  lines: AmmoScheduleLine[];
}

export interface AmmoPlanTemplateLine {
  id: number;
  resource_id: number;
  resource_name: string;
  unit: string | null;
  quantity: number;
}

export interface AmmoPlanTemplate {
  id: number;
  year_id: number;
  name: string;
  description: string | null;
  sort_order: number;
  lines: AmmoPlanTemplateLine[];
}

export interface AthleteTargetResult {
  id: number;
  target_date: string;
  target_id: string;
  shots: import('@shared/selection-scoring/types').SimShotMark[];
  total_score: number;
  inner_tens: number;
  notes: string | null;
  /** JSON array or legacy single path — ảnh chụp bia thật (tối đa 3). */
  photo_path: string | null;
}

/** @deprecated Legacy single-resource ammo row */
export interface AthleteAmmoScheduleLegacy { id: number; resource_id: number; resource_name: string; quantity: number; start_date: string; end_date: string; note: string | null }

export interface PlanPeriodRow {
  id: number;
  year_id: number | null;
  team_id: number | null;
  period_type: string;
  period_start: string | null;
  period_end: string | null;
  title: string;
  content: string | null;
}

export interface PlanCompetitionRow {
  id: number;
  year_id: number;
  skill_group: string;
  name: string;
  note: string | null;
  sort_order: number;
  created_at?: string;
}

export interface PlanStageRow {
  id: number;
  competition_id: number;
  name: string;
  note: string | null;
  sort_order: number;
  start_date: string | null;
  end_date: string | null;
  week_count: number | null;
  created_at?: string;
}

export interface PlanBoardPlanRef {
  id: number;
  title: string;
  sort_order: number;
}

export interface PlanBoardAthlete {
  id: number;
  full_name: string;
  athlete_code: string | null;
  avatar_path: string | null;
  plans: PlanBoardPlanRef[];
}

export interface PlanBoardStage extends PlanStageRow {
  athletes: PlanBoardAthlete[];
}

export interface PlanBoardCompetition extends PlanCompetitionRow {
  stages: PlanBoardStage[];
}

export interface PlanBoardColumn {
  skill_group: string;
  competitions: PlanBoardCompetition[];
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
  discipline_name?: string | null;
  plan_title?: string | null;
  member_count?: number;
  record_count?: number;
  scored_count?: number;
  commented_count?: number;
  has_attendance?: number;
  comment_count?: number;
}

export interface TechnicalErrorRow {
  id: number;
  name: string;
  category: string | null;
  description: string | null;
  is_active: number | null;
}

export interface ResourceRow {
  id: number;
  team_id: number | null;
  name: string;
  resource_type: string;
  unit: string | null;
  current_qty: number;
  min_qty: number | null;
  compatible_ammo_ids?: string | null;
  gun_kind: string | null;
  gun_serial: string | null;
  gun_caliber: string | null;
  gun_model: string | null;
  gun_manufacturer: string | null;
  gun_origin: string | null;
  note: string | null;
}

export interface ResourceLedgerRow {
  id: number;
  resource_id: number;
  txn_type: string;
  quantity: number;
  session_id: number | null;
  txn_date: string;
  note: string | null;
  resource_name?: string;
  unit?: string | null;
  resource_type?: string;
  session_date?: string | null;
  session_title?: string | null;
  team_name?: string | null;
  balance_after?: number;
}

export type ResourceMilestoneKind =
  | 'opening'
  | 'session_use'
  | 'session_undo'
  | 'manual_in'
  | 'manual_out'
  | 'gun_borrow'
  | 'gun_return';

export interface ResourceMilestoneRow {
  id: number;
  resource_id: number;
  milestone_kind: ResourceMilestoneKind;
  event_date: string;
  label: string;
  detail: string | null;
  quantity_change: number | null;
  /** stock = ảnh hưởng tồn kho; allocation = sổ mượn buổi tập (súng) */
  quantity_kind?: 'stock' | 'allocation';
  balance_after?: number;
  unit?: string | null;
  resource_type?: string;
  session_id: number | null;
  session_date: string | null;
  session_title: string | null;
  team_name: string | null;
  status: string;
  is_synthetic?: boolean;
}

export interface SessionEquipmentLine {
  id: number;
  session_id: number;
  resource_id: number;
  resource_name?: string;
  line_kind: 'gun' | 'ammo' | 'target';
  ammo_resource_id?: number | null;
  ammo_resource_name?: string | null;
  qty_planned: number;
  qty_actual: number;
  note?: string | null;
}

export interface ResourceTxnRow {
  id: number;
  resource_id: number;
  txn_type: string;
  quantity: number;
  session_id: number | null;
  txn_date: string | null;
  note: string | null;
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

export interface ScoreFormRow {
  id: number;
  team_id: number;
  title: string;
  note: string | null;
  created_at: string;
}

export interface TeamScoreColumnRow {
  id: number;
  form_id: number | null;
  team_id: number;
  name: string;
  max_score: number;
  display_order: number;
  created_at: string;
}

export interface AthleteScoreRow {
  id: number;
  column_id: number;
  athlete_id: number;
  score: number | null;
  coach_note: string | null;
  period_start: string;
  period_end: string | null;
  created_at: string;
}

export interface AddMemberPayload { teamId: number; athleteId: number; role?: string }
export interface RemoveMemberPayload { teamId: number; athleteId: number }

export interface PsychologyRow {
  id: number;
  athlete_id: number;
  assessed_at: string;
  confidence: number | null;
  anxiety: number | null;
  focus: number | null;
  motivation: number | null;
  note: string | null;
}

export interface HealthRow {
  id: number;
  athlete_id: number;
  recorded_at: string;
  height: number | null;
  weight: number | null;
  resting_hr: number | null;
  vision_left: string | null;
  vision_right: string | null;
  injury_status: string | null;
  health_note: string | null;
}

export interface FitnessRow {
  id: number;
  athlete_id: number;
  assessed_at: string;
  endurance: number | null;
  strength: number | null;
  speed: number | null;
  flexibility: number | null;
  balance: number | null;
  note: string | null;
}

export interface ProgressPoint {
  session_id: number;
  session_date: string;
  score: number;
}

export interface TrendRow {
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
  topImproved: TrendRow[];
  topDeclined: TrendRow[];
  lowStock: ResourceRow[];
}

export interface AttendanceWeek {
  week: string;
  present: number;
  absent: number;
  late: number;
}

export interface AmmoMonth {
  month: string;
  live_ammo: number;
}

export interface AmmoPlanAmmoLine {
  ammo_name: string;
  live_ammo: number;
  session_count: number;
  /** Individual plan: which calendar blocks contributed this ammo type. */
  sources?: Array<{
    schedule_id: number;
    schedule_name: string;
    stage_name: string;
    start_date: string;
    end_date: string;
    quantity: number;
  }>;
}

/** One ammo schedule block from the plan-board calendar (individual plan tab). */
export interface AmmoPlanScheduleEntry {
  schedule_id: number;
  schedule_name: string;
  stage_name: string;
  start_date: string;
  end_date: string;
  total_qty: number;
  lines: Array<{ ammo_name: string; quantity: number }>;
}

export interface AmmoPlanAthleteRow {
  athlete_id: number;
  athlete_name: string;
  skill_group: string | null;
  team_id: number | null;
  team_name: string | null;
  live_ammo: number;
  session_count: number;
  ammo_lines: AmmoPlanAmmoLine[];
  plan_schedules?: AmmoPlanScheduleEntry[];
}

export interface AmmoPlanBucket {
  purpose: 'training' | 'competition' | 'individual_plan';
  athlete_count: number;
  total_live_ammo: number;
  athletes: AmmoPlanAthleteRow[];
}

export interface AmmoPlanUsage {
  training: AmmoPlanBucket;
  competition: AmmoPlanBucket;
  individual_plan: AmmoPlanBucket;
  filter: { teamId: number | null; from: string | null; to: string | null };
}

export interface ScoreDiscipline {
  discipline_name: string;
  max_score: number | null;
  avg_score: number;
  athlete_count: number;
}

export interface TeamMemberScoreRow {
  athlete_id: number;
  full_name: string;
  avg_score: number | null;
  best_score: number | null;
  attendance_rate: number;
  session_count: number;
}

export interface TeamSessionsMonth {
  month: string;
  count: number;
}

export interface TeamDashboardStats {
  memberCount: number;
  sessionCount: number;
  disciplineCount: number;
  attendanceRate: number;
  ammoThisMonth: number;
  attendanceByWeek: AttendanceWeek[];
  ammoByMonth: AmmoMonth[];
  scoreByDiscipline: ScoreDiscipline[];
  sessionsByMonth: TeamSessionsMonth[];
  memberScores: TeamMemberScoreRow[];
  topImproved: TrendRow[];
  topDeclined: TrendRow[];
}

export interface AthleteDetailed extends AthleteRow {
  team_names: string | null;
  session_count: number;
  attendance_rate: number;
  avg_score: number | null;
  best_score: number | null;
  last_score: number | null;
  main_discipline: string | null;
  declining: boolean;
}

export interface AthleteDisciplineStat {
  discipline_id: number;
  discipline_name: string;
  max_score: number | null;
  session_count: number;
  avg_score: number | null;
  best_score: number | null;
}

export interface SelectionExamSummary {
  exam_id: number;
  exam_name: string;
  exam_date: string;
  content_name: string | null;
  scoring_template: string | null;
  competition_name: string | null;
  season_year: number | null;
  season_gender: string | null;
  attendance_status: string;
  rank: number | null;
  score_payload_json: string;
  pass_override: number | null;
  participant_note: string | null;
  tags: EvaluationTag[];
}

export interface AthleteGunRow {
  id: number;
  athlete_id: number;
  gun_kind: string | null;
  gun_serial: string | null;
  gun_caliber: string | null;
  gun_model: string | null;
  gun_manufacturer: string | null;
  gun_origin: string | null;
  note: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface AthleteProfile {
  athlete: AthleteRow & { team_names: string | null };
  stats: {
    session_count: number;
    present: number;
    absent: number;
    late: number;
    attendance_rate: number;
    avg_score: number | null;
    best_score: number | null;
    total_ammo: number;
  };
  byDiscipline: AthleteDisciplineStat[];
  latestPsych: PsychologyRow | null;
  latestHealth: HealthRow | null;
  latestFitness: FitnessRow | null;
  selectionExams: SelectionExamSummary[];
  guns: AthleteGunRow[];
}

export interface TeamAlert {
  type: 'injury' | 'inactive' | 'low_attendance' | 'absent_streak';
  athlete_id: number;
  athlete_name: string;
  message: string;
  severity: 'warning' | 'danger';
}

export interface TeamActivityLogRow {
  id: number;
  team_id: number;
  action: string;
  detail: string | null;
  meta_json: string | null;
  created_at: string;
}

export interface TeamCompareAthlete {
  athlete_id: number;
  full_name: string;
  role: string;
  status: string | null;
  avg_score: number | null;
  best_score: number | null;
  session_count: number;
  attendance_rate: number;
  last_session_date: string | null;
  injury_status: string | null;
  main_discipline: string | null;
}

export type AnalyticsSkillGroup = 'group_1' | 'group_2' | 'group_3' | 'unclassified';

export interface SelectionDashboardStats {
  scored_exam_count: number;
  scored_attempt_count: number;
  pass_rate: number | null;
  average_percentage: number | null;
}

export interface AnalyticsAthleteOption {
  id: number;
  full_name: string;
  gender: string | null;
  skill_group: AnalyticsSkillGroup;
  avatar_path: string | null;
}

export interface AnalyticsContentOption {
  id: number;
  name: string;
  scoring_template: 'APM' | 'SPP' | 'STP' | 'RFP';
  valid_attempt_count: number;
}

export interface AthleteOptionsResponse {
  athlete: AnalyticsAthleteOption;
  contents: AnalyticsContentOption[];
  compare_athletes: AnalyticsAthleteOption[];
}

export interface TrainingTrendPoint {
  session_id: number;
  session_date: string;
  score: number;
}

export interface SelectionTrendPoint {
  participant_id: number;
  exam_id: number;
  exam_name: string;
  exam_date: string;
  score: number;
  max_score: number;
  percentage: number;
  passed: boolean;
}

export interface AthleteComparisonRow {
  athlete_id: number;
  full_name: string;
  average_percentage: number | null;
  latest_raw_score: number | null;
  latest_max_score: number | null;
  trend: 'up' | 'down' | 'flat' | 'none';
  attendance_rate: number | null;
  active_alert_count: number;
}

export interface AnalyticsAlert {
  code: 'training_decline' | 'selection_decline' | 'below_group_median' | 'low_attendance';
  message: string;
  actual: number | null;
  threshold: number | null;
  streak_count?: number;
}

export interface AthleteAnalyticsProfile {
  athlete: AnalyticsAthleteOption;
  content: AnalyticsContentOption & {
    competition_name: string;
    legacy_event_id: number | null;
    discipline_id: number | null;
  };
  metrics: {
    average_percentage: number | null;
    latest_raw_score: number | null;
    latest_max_score: number | null;
    pass_rate: number | null;
    attendance_rate: number | null;
    active_alert_count: number;
  };
  training_trend: TrainingTrendPoint[];
  selection_trend: SelectionTrendPoint[];
  group_median_percentage: number | null;
  group_size: number;
  alerts: AnalyticsAlert[];
  comparisons: AthleteComparisonRow[];
  training_state: 'linked' | 'unlinked_content' | 'no_training_data';
}

export interface AnalyticsAlertSettings {
  skill_group: AnalyticsSkillGroup;
  decline_streak_count: number;
  below_group_median_percentage: number;
  attendance_threshold_percentage: number;
  updated_at: string;
}

export interface TeamReportData {
  team: TeamDetailed;
  members: TeamMemberRow[];
  memberStats: TeamMemberScoreRow[];
  sessions: (SessionRow & { discipline_name?: string | null })[];
  alerts: TeamAlert[];
}
