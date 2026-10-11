// Weekday helpers shared by handlers (main/electron) and renderer (browser-mock).
// Weekday numbering matches Date.prototype.getUTCDay(): 0=Sunday..6=Saturday.
// Stored in DB as TEXT JSON array, e.g. "[2,4,6]". NULL = legacy "apply all days".

export type Weekdays = number[];

const WEEKDAY_SET = new Set([0, 1, 2, 3, 4, 5, 6]);

export function parseWeekdays(raw: string | null | undefined): Weekdays | null {
  if (raw == null) return null;
  const text = String(raw).trim();
  if (!text) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    value = text.split(',').map((token) => token.trim());
  }
  if (!Array.isArray(value)) return null;
  const tokens = value.map((n) => String(n).trim());
  if (tokens.some((token) => !/^\d+$/.test(token))) return null;
  const nums = tokens
    .map(Number)
    .filter((n) => WEEKDAY_SET.has(n));
  if (!nums.length) return null;
  return [...new Set(nums)].sort((a, b) => a - b);
}

export function serializeWeekdays(w: Weekdays | null | undefined): string | null {
  if (!w || !w.length) return null;
  const nums = [...new Set(w)].filter((n) => WEEKDAY_SET.has(n)).sort((a, b) => a - b);
  return nums.length ? JSON.stringify(nums) : null;
}

const dayMs = 86400000;
const parseDate = (value: string) => new Date(`${value}T00:00:00Z`);

/**
 * Number of days in inclusive [start, end] whose weekday is in `w`.
 * `w === null` → full inclusive range length (legacy behavior).
 */
export function weekdayOccurrenceCount(w: Weekdays | null, start: string, end: string): number {
  if (!start || !end || end < start) return 0;
  const from = parseDate(start);
  const to = parseDate(end);
  const days = Math.round((to.getTime() - from.getTime()) / dayMs) + 1;
  if (w == null || w.length === 0) return days;
  let count = 0;
  for (let i = 0; i < days; i++) {
    const d = new Date(from.getTime() + i * dayMs);
    if (w.includes(d.getUTCDay())) count++;
  }
  return count;
}

// ---- Display formatting (UTC-safe, index = getUTCDay 0=CN..6=T7) ----

export const WEEKDAY_NAMES = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
export const WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

/** "2026-08-07" → "Thứ 2". Empty/invalid → ''. */
export function weekdayName(iso: string | null | undefined): string {
  if (!iso) return '';
  const day = parseDate(iso).getUTCDay();
  if (Number.isNaN(day)) return '';
  return WEEKDAY_NAMES[day];
}

/** "2026-08-07" → "Thứ 2, 05/08/2026". Empty/invalid → ''. */
export function formatDisplayDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = parseDate(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${weekdayName(iso)}, ${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
}

/** "2026-08-07" → "05/08/2026". Empty/invalid → ''. */
export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = parseDate(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
}
