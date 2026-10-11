/**
 * Domain-scoped React Query invalidation after CUD (desktop freshness).
 *
 * Every entity maps to the query-key ROOTS it can dirty. `invalidateQueries`
 * prefix-matches on `[root]`, so refreshing `['athletes']` hits `['athletes','listDetailed']`,
 * `['athletes','profile',id]`, etc.
 *
 * Convention: query keys use NESTED arrays (`['scoreForms','listDetailed']`), NOT
 * colon strings (`['scoreForms:listDetailed']`) — colon strings break prefix match.
 */
import type { QueryClient } from '@tanstack/react-query';

/**
 * Entity / virtual-domain → query-key roots to invalidate.
 * Prefix match: invalidateQueries({ queryKey: [key] }) refreshes all nested keys.
 */
export const ENTITY_DOMAIN_KEYS: Record<string, readonly string[]> = {
  // Giáo án & kế hoạch
  trainingYears: ['trainingYears', 'trainingPlans', 'planBoard', 'ammoPlanTemplates', 'planFiles'],
  trainingPlans: ['trainingPlans', 'planBoard', 'planStageAthleteCalendar', 'sessions', 'scheduleEvents', 'planFiles'],
  plansPeriod: ['plansPeriod', 'planBoard', 'trainingPlans'],
  planCompetitions: ['planCompetitions', 'planBoard', 'planStages'],
  planStages: ['planStages', 'planBoard', 'planStageAthleteCalendar', 'planCompetitions'],
  planBoard: ['planBoard', 'planStageAthleteCalendar', 'trainingPlans', 'planCompetitions', 'planStages', 'athletes'],
  planFiles: ['planFiles', 'trainingPlans', 'planBoard'],
  ammoPlanTemplates: ['ammoPlanTemplates', 'planStageAthleteCalendar', 'planBoard', 'ammoPlan'],
  ammoPlan: ['ammoPlan', 'planBoard', 'ammoPlanTemplates', 'planStageAthleteCalendar'],

  // Gán lịch VĐV (virtual — mutate qua IPC riêng)
  planStageAthleteCalendar: ['planStageAthleteCalendar', 'planBoard'],
  planStageAthletePlans: ['planStageAthleteCalendar', 'planBoard', 'trainingPlans'],
  planStageAthleteAmmoSchedules: ['planStageAthleteCalendar', 'planBoard', 'ammoPlanTemplates', 'ammoPlan'],
  planStageAthleteTargetResult: ['planStageAthleteCalendar', 'planBoard'],
  planStageAthletes: ['planStageAthleteCalendar', 'planBoard', 'trainingPlans', 'athletes'],

  // VĐV / đội / buổi tập
  athletes: [
    'athletes',
    'teams',
    'sessions',
    'scheduleEvents',
    'selectionPool',
    'athleteTags',
    'analytics',
    'sessionRecords',
    'progress',
    'athleteScores',
    'planBoard',
    'planStageAthleteCalendar',
  ],
  athleteGuns: ['athletes', 'analytics'],
  teams: ['teams', 'sessions', 'scheduleEvents', 'scoreForms', 'athletes', 'disciplines'],
  disciplines: ['disciplines', 'teams', 'sessions'],
  sessions: ['sessions', 'teams', 'scheduleEvents', 'analytics', 'sessionRecords', 'resources', 'athleteScores'],
  scheduleEvents: ['scheduleEvents', 'teams', 'sessions'],
  sessionRecords: ['sessionRecords', 'sessions', 'analytics', 'athletes', 'athleteTags'],
  scoreForms: ['scoreForms', 'athleteScores', 'teams', 'sessions'],
  teamScoreColumns: ['scoreForms', 'athleteScores'],
  athleteScores: ['athleteScores', 'scoreForms', 'analytics'],
  athleteTags: ['athleteTags', 'athletes', 'analytics', 'selectionExams'],
  resources: ['resources', 'sessions'],
  coachJournal: ['coachJournal'],
  resourceTxn: ['resourceTxn', 'resources'],

  // Thi tuyển
  selectionSeasons: [
    'selectionSeasons',
    'selectionNav',
    'selectionCompetitions',
    'selectionContents',
    'selectionExams',
  ],
  selectionCompetitions: [
    'selectionCompetitions',
    'selectionNav',
    'selectionContents',
    'selectionExams',
    'selectionSeasons',
  ],
  selectionContents: [
    'selectionContents',
    'selectionNav',
    'selectionCompetitions',
    'selectionExams',
    'selectionForms',
    'selectionTargets',
  ],
  selectionExams: [
    'selectionExams',
    'selectionContents',
    'selectionNav',
    'athleteTags',
    'athletes',
    'selectionPool',
    'competitionEvents',
  ],
  selectionExamParticipants: ['selectionExams', 'selectionPool', 'athletes', 'athleteTags', 'competitionEvents'],
  selectionPool: ['selectionPool', 'athletes', 'selectionExams'],
  selectionForms: ['selectionForms', 'selectionContents', 'selectionTargets'],
  selectionTargets: ['selectionTargets', 'selectionContents', 'selectionForms'],
  competitionEvents: ['competitionEvents', 'selectionContents', 'selectionExams'],
  selectionResults: ['selectionResults', 'selectionExams', 'selectionContents'],
};

/** Invalidate an entity and all related query-key roots. */
export async function invalidateEntityDomain(qc: QueryClient, entity: string): Promise<void> {
  const keys = ENTITY_DOMAIN_KEYS[entity] ?? [entity];
  await Promise.all(keys.map((key) => qc.invalidateQueries({ queryKey: [key] })));
}

/** Invalidate several domain roots (each expands via ENTITY_DOMAIN_KEYS). */
export async function invalidateEntityDomains(qc: QueryClient, entities: string[]): Promise<void> {
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const entity of entities) {
    for (const key of ENTITY_DOMAIN_KEYS[entity] ?? [entity]) {
      if (seen.has(key)) continue;
      seen.add(key);
      keys.push(key);
    }
  }
  await Promise.all(keys.map((key) => qc.invalidateQueries({ queryKey: [key] })));
}

/** Invalidate one or more raw query-key roots (legacy call sites, e.g. ['sessionRecords', sessionId]). */
export function invalidateRaw(qc: QueryClient, keys: readonly string[]): void {
  for (const key of keys) {
    void qc.invalidateQueries({ queryKey: [key] });
  }
}
