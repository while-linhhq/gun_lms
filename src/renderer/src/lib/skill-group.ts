// Athlete skill rank ("đẳng cấp"): 4 fixed values.

export const SKILL_GROUPS = ['group_1', 'group_2', 'group_3', 'unclassified'] as const;
export type SkillGroup = (typeof SKILL_GROUPS)[number];

export function skillGroupLabel(value: string | null | undefined): string {
  switch (value) {
    case 'group_1': return 'Nhóm 1';
    case 'group_2': return 'Nhóm 2';
    case 'group_3': return 'Nhóm 3';
    default: return 'Chưa phân cấp';
  }
}

export function normalizeSkillGroup(value: unknown): SkillGroup {
  if (value === 'group_1' || value === 'group_2' || value === 'group_3') return value;
  return 'unclassified';
}
