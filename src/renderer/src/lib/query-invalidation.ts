/** Domain-scoped React Query invalidation after CUD (desktop freshness). */
import type { QueryClient } from '@tanstack/react-query';

/**
 * Entity / virtual-domain → query-key roots to invalidate.
 * Prefix match: invalidateQueries({ queryKey: [key] }) refreshes all nested keys.
 */
export const ENTITY_DOMAIN_KEYS: Record<string, readonly string[]> = {
  // Giáo án & kế hoạch
  trainingPlans: [
    'trainingPlans',
    'planBoard',
    'planStageAthleteCalendar',
    'sessions',
    'scheduleEvents',
    'planFiles',
  ],
  trainingYears: ['trainingYears', 'trainingPlans', 'planBoard', 'ammoPlanTemplates'],
  plansPeriod: ['plansPeriod', 'planBoard', 'trainingPlans'],
  planCompetitions: ['planCompetitions', 'planBoard'],
  planStages: ['planStages', 'planBoard', 'planStageAthleteCalendar'],
  planFiles: ['planFiles', 'trainingPlans', 'planBoard'],
  ammoPlanTemplates: ['ammoPlanTemplates', 'planStageAthleteCalendar', 'planBoard'],

  planBoard: ['planBoard', 'planStageAthleteCalendar', 'trainingPlans', 'planCompetitions', 'planStages'],

  // Gán lịch VĐV (virtual — mutate qua IPC riêng)
  planStageAthleteCalendar: ['planStageAthleteCalendar', 'planBoard'],
  planStageAthletePlans: ['planStageAthleteCalendar', 'planBoard', 'trainingPlans'],
  planStageAthleteAmmoSchedules: ['planStageAthleteCalendar', 'planBoard', 'ammoPlanTemplates'],
  planStageAthleteTargetResult: ['planStageAthleteCalendar', 'planBoard'],

  // VĐV / đội / buổi tập
  athletes: [
    'athletes',
    'teams',
    'sessions',
    'scheduleEvents',
    'selectionPool',
    'athleteTags',
    'analytics',
    'planBoard',
    'planStageAthleteCalendar',
  ],
  teams: ['teams', 'sessions', 'scheduleEvents', 'scoreForms', 'athletes', 'disciplines'],
  disciplines: ['disciplines', 'teams', 'sessions'],
  sessions: ['sessions', 'teams', 'scheduleEvents', 'analytics', 'sessionRecords'],
  scheduleEvents: ['scheduleEvents', 'teams', 'sessions'],
  scoreForms: ['scoreForms', 'athleteScores', 'teams', 'sessions'],
  athleteScores: ['athleteScores', 'scoreForms', 'analytics'],
  athleteTags: ['athleteTags', 'athletes', 'analytics'],
  resources: ['resources', 'sessions'],
  coachJournal: ['coachJournal'],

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
  ],
  selectionPool: ['selectionPool', 'athletes', 'selectionExams'],
  selectionForms: ['selectionForms', 'selectionContents'],
  selectionTargets: ['selectionTargets', 'selectionContents'],
  competitionEvents: ['competitionEvents', 'selectionContents', 'selectionExams'],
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
