import { sql } from 'drizzle-orm';
import {
  sqliteTable,
  integer,
  text,
  real,
} from 'drizzle-orm/sqlite-core';

// ---- helpers ----
const timestamps = {
  createdAt: text('created_at').default(sql`(CURRENT_TIMESTAMP)`).notNull(),
  updatedAt: text('updated_at').default(sql`(CURRENT_TIMESTAMP)`).notNull(),
};

// ============================================================
// 1. ORGANIZATION
// ============================================================
export const classes = sqliteTable('classes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  description: text('description'),
  ...timestamps,
});

export const athletes = sqliteTable('athletes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  classId: integer('class_id').references(() => classes.id, { onDelete: 'set null' }),
  fullName: text('full_name').notNull(),
  dob: text('dob'),
  gender: text('gender'), // male / female / other
  phone: text('phone'),
  avatarPath: text('avatar_path'),
  joinDate: text('join_date'),
  status: text('status').default('active').notNull(), // active / inactive
  notes: text('notes'),
  ...timestamps,
});

// ============================================================
// 2. ATHLETE PROFILE (3 dimensions)
// ============================================================
export const athletePsychology = sqliteTable('athlete_psychology', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  athleteId: integer('athlete_id').notNull().references(() => athletes.id, { onDelete: 'cascade' }),
  assessedAt: text('assessed_at').notNull(),
  confidence: integer('confidence'), // 1-10
  anxiety: integer('anxiety'),
  focus: integer('focus'),
  motivation: integer('motivation'),
  note: text('note'),
  createdAt: text('created_at').default(sql`(CURRENT_TIMESTAMP)`).notNull(),
});

export const athleteHealth = sqliteTable('athlete_health', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  athleteId: integer('athlete_id').notNull().references(() => athletes.id, { onDelete: 'cascade' }),
  recordedAt: text('recorded_at').notNull(),
  height: real('height'),
  weight: real('weight'),
  restingHr: integer('resting_hr'),
  visionLeft: text('vision_left'),
  visionRight: text('vision_right'),
  injuryStatus: text('injury_status'),
  healthNote: text('health_note'),
  createdAt: text('created_at').default(sql`(CURRENT_TIMESTAMP)`).notNull(),
});

export const athleteDocuments = sqliteTable('athlete_documents', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  athleteId: integer('athlete_id').notNull().references(() => athletes.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  filePath: text('file_path').notNull(),
  docType: text('doc_type'),
  uploadedAt: text('uploaded_at').default(sql`(CURRENT_TIMESTAMP)`).notNull(),
});

// ============================================================
// 3. DISCIPLINES (self-created shooting events)
// ============================================================
export const disciplines = sqliteTable('disciplines', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  classId: integer('class_id').references(() => classes.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  distanceM: integer('distance_m'),
  seriesCount: integer('series_count'),
  shotsPerSeries: integer('shots_per_series'),
  maxScore: real('max_score'),
  scoringType: text('scoring_type').default('integer').notNull(), // integer / decimal
  isActive: integer('is_active', { mode: 'boolean' }).default(true).notNull(),
  createdAt: text('created_at').default(sql`(CURRENT_TIMESTAMP)`).notNull(),
});

// ============================================================
// 4. SESSIONS (core of the system)
// ============================================================
export const sessions = sqliteTable('sessions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  classId: integer('class_id').references(() => classes.id, { onDelete: 'cascade' }),
  disciplineId: integer('discipline_id').references(() => disciplines.id, { onDelete: 'set null' }),
  planId: integer('plan_id').references(() => trainingPlans.id, { onDelete: 'set null' }),
  sessionDate: text('session_date').notNull(),
  location: text('location'),
  title: text('title'),
  note: text('note'),
  createdAt: text('created_at').default(sql`(CURRENT_TIMESTAMP)`).notNull(),
});

export const sessionRecords = sqliteTable('session_records', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  sessionId: integer('session_id').notNull().references(() => sessions.id, { onDelete: 'cascade' }),
  athleteId: integer('athlete_id').notNull().references(() => athletes.id, { onDelete: 'cascade' }),
  attendanceStatus: text('attendance_status').default('present').notNull(), // present / late / absent
  lateMinutes: integer('late_minutes').default(0),
  performanceScore: real('performance_score'),
  scoreDetailJson: text('score_detail_json'), // per-series/shot detail as JSON
  liveAmmo: integer('live_ammo').default(0),
  dryFire: integer('dry_fire').default(0),
  confirmPhotoPath: text('confirm_photo_path'),
  coachComment: text('coach_comment'),
  createdAt: text('created_at').default(sql`(CURRENT_TIMESTAMP)`).notNull(),
});

export const recordErrors = sqliteTable('record_errors', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  sessionRecordId: integer('session_record_id').notNull().references(() => sessionRecords.id, { onDelete: 'cascade' }),
  errorId: integer('error_id').notNull().references(() => technicalErrors.id, { onDelete: 'cascade' }),
  severity: text('severity').default('medium'), // light / medium / severe
  note: text('note'),
});

// ============================================================
// 5. TECHNICAL ERRORS + plan links
// ============================================================
export const technicalErrors = sqliteTable('technical_errors', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  category: text('category'),
  description: text('description'),
  isActive: integer('is_active', { mode: 'boolean' }).default(true).notNull(),
});

export const errorPlanLinks = sqliteTable('error_plan_links', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  errorId: integer('error_id').notNull().references(() => technicalErrors.id, { onDelete: 'cascade' }),
  planId: integer('plan_id').notNull().references(() => trainingPlans.id, { onDelete: 'cascade' }),
  note: text('note'),
});

// ============================================================
// 6. TRAINING PLANS + period plans
// ============================================================
export const trainingYears = sqliteTable('training_years', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  year: integer('year').notNull().unique(),
  ...timestamps,
});

export const trainingPlans = sqliteTable('training_plans', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  yearId: integer('year_id').references(() => trainingYears.id, { onDelete: 'restrict' }),
  classId: integer('class_id').references(() => classes.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  content: text('content'),
  disciplineId: integer('discipline_id').references(() => disciplines.id, { onDelete: 'set null' }),
  tags: text('tags'),
  ...timestamps,
});

export const plansPeriod = sqliteTable('plans_period', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  yearId: integer('year_id').references(() => trainingYears.id, { onDelete: 'restrict' }),
  classId: integer('class_id').references(() => classes.id, { onDelete: 'cascade' }),
  periodType: text('period_type').notNull(), // year / month / week
  periodStart: text('period_start').notNull(),
  periodEnd: text('period_end'),
  title: text('title').notNull(),
  content: text('content'),
  createdAt: text('created_at').default(sql`(CURRENT_TIMESTAMP)`).notNull(),
});

// ============================================================
// 7. SCHEDULE (calendar)
// ============================================================
export const scheduleEvents = sqliteTable('schedule_events', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  classId: integer('class_id').references(() => classes.id, { onDelete: 'cascade' }),
  eventType: text('event_type').default('training').notNull(), // training / competition / rest / other
  title: text('title').notNull(),
  startDatetime: text('start_datetime').notNull(),
  endDatetime: text('end_datetime'),
  location: text('location'),
  planId: integer('plan_id').references(() => trainingPlans.id, { onDelete: 'set null' }),
  disciplineId: integer('discipline_id').references(() => disciplines.id, { onDelete: 'set null' }),
  sessionId: integer('session_id').references(() => sessions.id, { onDelete: 'set null' }),
  color: text('color'),
  note: text('note'),
});

// ============================================================
// 8. RESOURCES (inventory)
// ============================================================
export const resources = sqliteTable('resources', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  classId: integer('class_id').references(() => classes.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  resourceType: text('resource_type').default('ammo').notNull(), // ammo / gun / target / accessory
  unit: text('unit'),
  currentQty: real('current_qty').default(0).notNull(),
  minQty: real('min_qty').default(0),
  note: text('note'),
});

export const resourceTransactions = sqliteTable('resource_transactions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  resourceId: integer('resource_id').notNull().references(() => resources.id, { onDelete: 'cascade' }),
  txnType: text('txn_type').notNull(), // in / out / adjust
  quantity: real('quantity').notNull(),
  sessionId: integer('session_id').references(() => sessions.id, { onDelete: 'set null' }),
  txnDate: text('txn_date').default(sql`(CURRENT_TIMESTAMP)`).notNull(),
  note: text('note'),
});

// ============================================================
// 9. COACH JOURNAL
// ============================================================
export const coachJournal = sqliteTable('coach_journal', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  sessionId: integer('session_id').references(() => sessions.id, { onDelete: 'set null' }),
  journalDate: text('journal_date').notNull(),
  content: text('content').notNull(),
  mood: text('mood'),
  tags: text('tags'),
  createdAt: text('created_at').default(sql`(CURRENT_TIMESTAMP)`).notNull(),
});
