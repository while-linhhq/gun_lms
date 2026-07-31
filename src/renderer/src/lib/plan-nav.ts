import type { TeamNavState } from './team-nav';

/** Return to plan board calendar + plan detail after editing from calendar flow. */
export type PlanCalendarNavState = {
  from: 'calendar';
  yearId: number;
  planId: number;
  stageId: number;
  athleteId: number;
};

export type PlanFormNavState = TeamNavState | PlanCalendarNavState;

export type ReopenCalendarState = {
  reopenCalendar: {
    stageId: number;
    athleteId: number;
    viewPlanId: number;
  };
};

export function isPlanCalendarNavState(state: unknown): state is PlanCalendarNavState {
  return !!state && typeof state === 'object' && (state as PlanCalendarNavState).from === 'calendar';
}
