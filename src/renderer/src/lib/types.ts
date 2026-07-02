// Renderer-side domain types mirroring DB rows (snake_case as returned by better-sqlite3).

export interface ClassRow {
  id: number;
  name: string;
  description: string | null;
}

export interface AthleteRow {
  id: number;
  class_id: number | null;
  full_name: string;
  dob: string | null;
  gender: string | null;
  phone: string | null;
  avatar_path: string | null;
  join_date: string | null;
  status: string | null;
  notes: string | null;
}

export interface DisciplineRow {
  id: number;
  class_id: number | null;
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
  class_id: number | null;
  discipline_id: number | null;
  plan_id: number | null;
  session_date: string;
  location: string | null;
  title: string | null;
  note: string | null;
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
}

export interface TrainingPlanRow {
  id: number;
  class_id: number | null;
  title: string;
  content: string | null;
  discipline_id: number | null;
  tags: string | null;
}

export interface PlanPeriodRow {
  id: number;
  class_id: number | null;
  period_type: string;
  period_start: string | null;
  period_end: string | null;
  title: string;
  content: string | null;
}

export interface ScheduleEventRow {
  id: number;
  class_id: number | null;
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

export interface TechnicalErrorRow {
  id: number;
  name: string;
  category: string | null;
  description: string | null;
  is_active: number | null;
}

export interface ResourceRow {
  id: number;
  class_id: number | null;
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
}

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
  dry_fire: number;
}

export interface ScoreDiscipline {
  discipline_name: string;
  max_score: number | null;
  avg_score: number;
  athlete_count: number;
}

export interface AthleteDetailed extends AthleteRow {
  class_name: string | null;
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

export interface AthleteProfile {
  athlete: AthleteRow & { class_name: string | null };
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
}

