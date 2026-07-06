/** Session result photos (bia đạn / kết quả bắn) — stored in confirm_photo_path as JSON or legacy single string. */

export const MAX_RESULT_PHOTOS = 3;

export function parseConfirmPhotos(raw: string | null | undefined): string[] {
  if (!raw?.trim()) return [];
  const trimmed = raw.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (!Array.isArray(parsed)) return [trimmed];
      return parsed
        .filter((item): item is string => typeof item === 'string' && item.length > 0)
        .slice(0, MAX_RESULT_PHOTOS);
    } catch {
      return [trimmed];
    }
  }
  return [trimmed];
}

export function stringifyConfirmPhotos(photos: string[]): string | null {
  const list = photos.filter(Boolean).slice(0, MAX_RESULT_PHOTOS);
  if (list.length === 0) return null;
  return JSON.stringify(list);
}
