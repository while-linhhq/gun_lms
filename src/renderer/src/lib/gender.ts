export type GenderFilter = 'all' | 'male' | 'female' | 'unclassified';

export function genderFilterLabel(filter: GenderFilter): string {
  switch (filter) {
    case 'all': return 'Tất cả';
    case 'male': return 'Nam';
    case 'female': return 'Nữ';
    case 'unclassified': return 'Chưa phân loại';
  }
}

export function genderDisplay(gender: string | null | undefined): string {
  if (gender === 'female') return 'Nữ';
  if (gender === 'male') return 'Nam';
  return 'Chưa phân loại';
}

export function matchesGenderFilter(
  gender: string | null | undefined,
  filter: GenderFilter,
): boolean {
  if (filter === 'all') return true;
  if (filter === 'male') return gender === 'male';
  if (filter === 'female') return gender === 'female';
  return gender !== 'male' && gender !== 'female';
}

export const SELECTION_ATTENDANCE_LABELS: Record<string, string> = {
  pending: 'Chưa xác nhận',
  present: 'Có mặt',
  absent: 'Vắng mặt',
  excused: 'Xin phép',
  incomplete: 'Không hoàn thành',
  disqualified: 'Bị loại',
};

export const SELECTION_ATTENDANCE_OPTIONS = [
  'pending', 'present', 'absent', 'excused', 'incomplete', 'disqualified',
] as const;
