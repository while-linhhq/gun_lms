import type { CompetitionGender } from './types';

export type AthleteGenderValue = 'male' | 'female' | null | undefined | string;

/** True when athlete has a known gender that matches the competition event. */
export function athleteMatchesEventGender(
  athleteGender: AthleteGenderValue,
  eventGender: CompetitionGender,
): boolean {
  return athleteGender === eventGender;
}

export function isAthleteGenderKnown(athleteGender: AthleteGenderValue): athleteGender is 'male' | 'female' {
  return athleteGender === 'male' || athleteGender === 'female';
}
