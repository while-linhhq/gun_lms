export const ATHLETE_TAG_COLORS = [
  'red', 'orange', 'yellow', 'green',
  'blue', 'purple', 'pink', 'teal',
] as const;

export type AthleteTagColor = (typeof ATHLETE_TAG_COLORS)[number];

export function normalizeAthleteTagName(raw: unknown) {
  if (typeof raw !== 'string') throw new Error('Tên tag không hợp lệ');
  const name = raw.normalize('NFC').trim().replace(/\s+/gu, ' ');
  return { name, normalized_name: name.toLocaleLowerCase('vi-VN') };
}

export function validateAthleteTagName(raw: unknown): string {
  const { name } = normalizeAthleteTagName(raw);
  const length = Array.from(name).length;
  if (length < 1 || length > 40) throw new Error('Tên tag phải có từ 1 đến 40 ký tự');
  return name;
}

export function validateAthleteTagColor(raw: unknown): AthleteTagColor {
  if (!ATHLETE_TAG_COLORS.includes(raw as AthleteTagColor)) throw new Error('Màu tag không hợp lệ');
  return raw as AthleteTagColor;
}

export function validateTagIds(raw: unknown): number[] {
  if (!Array.isArray(raw)) throw new Error('Danh sách tag không hợp lệ');
  if (raw.length > 10) throw new Error('Tối đa 10 tag cho mỗi đánh giá');
  const ids = raw.map((id) => {
    if (!Number.isInteger(id) || id <= 0) throw new Error('ID tag không hợp lệ');
    return id as number;
  });
  if (new Set(ids).size !== ids.length) throw new Error('Tag không được trùng');
  return ids;
}
