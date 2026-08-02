import { normalizeAthleteTagName } from '../../../shared/athlete-tags';
import type { AthleteTag } from './types';

export type AthleteTagEnterAction =
  | { type: 'none' }
  | { type: 'select'; tag: AthleteTag }
  | { type: 'create'; name: string };

type EnterActionInput = {
  isComposing: boolean;
  exactMatch: AthleteTag | null;
  activeTag: AthleteTag | null;
  input: string;
};

export function resolveAthleteTagEnterAction({
  isComposing,
  exactMatch,
  activeTag,
  input,
}: EnterActionInput): AthleteTagEnterAction {
  if (isComposing) return { type: 'none' };
  if (exactMatch) return { type: 'select', tag: exactMatch };
  if (activeTag) return { type: 'select', tag: activeTag };

  const { name } = normalizeAthleteTagName(input);
  return name ? { type: 'create', name } : { type: 'none' };
}

export function rankAthleteTagSuggestions(tags: AthleteTag[], input: string): AthleteTag[] {
  const query = normalizeAthleteTagName(input).normalized_name;
  return [...tags].sort((a, b) => {
    const aName = normalizeAthleteTagName(a.name).normalized_name;
    const bName = normalizeAthleteTagName(b.name).normalized_name;
    const aBucket = !query ? 0 : aName.startsWith(query) ? 0 : aName.includes(query) ? 1 : 2;
    const bBucket = !query ? 0 : bName.startsWith(query) ? 0 : bName.includes(query) ? 1 : 2;
    if (aBucket !== bBucket) return aBucket - bBucket;

    if (a.last_used_at === null && b.last_used_at !== null) return 1;
    if (a.last_used_at !== null && b.last_used_at === null) return -1;
    if (a.last_used_at !== b.last_used_at) {
      return (b.last_used_at ?? '').localeCompare(a.last_used_at ?? '');
    }
    return a.id - b.id;
  }).filter((tag) => !query || normalizeAthleteTagName(tag.name).normalized_name.includes(query));
}

export function findExactAthleteTag(tags: AthleteTag[], input: string): AthleteTag | null {
  const normalized = normalizeAthleteTagName(input).normalized_name;
  if (!normalized) return null;
  return tags.find((tag) => normalizeAthleteTagName(tag.name).normalized_name === normalized) ?? null;
}
