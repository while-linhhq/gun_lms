/** Format seconds for display — e.g. 420 → "7 phút", 1080 → "18 phút". */

export function formatDurationSeconds(totalSeconds: number | null | undefined): string {
  if (totalSeconds == null || Number.isNaN(totalSeconds)) return '—';
  const sec = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(sec / 60);
  const remainder = sec % 60;
  if (minutes === 0) return `${remainder} giây`;
  if (remainder === 0) return `${minutes} phút`;
  return `${minutes} phút ${remainder} giây`;
}

export function formatRemainingSeconds(remainingSeconds: number | null | undefined): string {
  if (remainingSeconds == null || Number.isNaN(remainingSeconds)) return '—';
  if (remainingSeconds < 0) return 'Quá giờ';
  return `Dư ${formatDurationSeconds(remainingSeconds)}`;
}

/** Encode one shot time as HLV digits — 2.11 → "211", 420 → "42000". */
export function formatShotTimeSegment(seconds: number): string {
  const centis = Math.round(Math.max(0, seconds) * 100);
  return String(centis);
}

/** Encode shot times — e.g. [2.11, 7.44] → "211/744". */
export function formatShotTimesNotation(times: number[]): string {
  return times.map(formatShotTimeSegment).join('/');
}

/** Parse one segment — "211" → 2.11, "744" → 7.44, "42000" → 420. */
export function parseShotTimeSegment(seg: string): number | null {
  const digits = seg.replace(/\D/g, '');
  if (!digits) return null;
  const centis = Number(digits);
  if (Number.isNaN(centis)) return null;
  return centis / 100;
}

/** Parse HLV slash notation — "211/744" → [2.11, 7.44]. Empty → null. */
export function parseShotTimesNotation(raw: string): number[] | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parts = trimmed.split('/').map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return null;
  const times: number[] = [];
  for (const p of parts) {
    const t = parseShotTimeSegment(p);
    if (t == null) return null;
    times.push(t);
  }
  return times;
}

/**
 * First / last shot in a series — "211/744" = viên 1 @ 2,11s, viên cuối @ 7,44s.
 * APM: viên 1 & 10 · SPP: viên 1 & 5.
 */
export function parseSeriesFirstLast(raw: string): { first: number; last: number } | null {
  const times = parseShotTimesNotation(raw);
  if (!times?.length) return null;
  if (times.length === 1) return { first: times[0], last: times[0] };
  return { first: times[0], last: times[times.length - 1] };
}

/** Elapsed seconds for one series = thời gian viên cuối (744). */
export function seriesElapsedSecondsFromNotation(raw: string | null | undefined): number | null {
  if (!raw?.trim()) return null;
  const pair = parseSeriesFirstLast(raw.trim());
  return pair?.last ?? null;
}

/** @deprecated Use seriesElapsedSecondsFromNotation — kept for callers expecting last segment. */
export function lastShotTimeSeconds(raw: string | null | undefined): number | null {
  return seriesElapsedSecondsFromNotation(raw);
}

/** Sum elapsed time across all series notation strings. */
export function sumSeriesElapsedSeconds(rawList: (string | null | undefined)[]): number | null {
  let sum = 0;
  let any = false;
  for (const raw of rawList) {
    const d = seriesElapsedSecondsFromNotation(raw);
    if (d != null && !Number.isNaN(d)) {
      sum += d;
      any = true;
    }
  }
  return any ? sum : null;
}

/** Migrate legacy single elapsed_seconds to HLV notation. */
export function elapsedSecondsToShotTimes(seconds: number): string {
  return formatShotTimeSegment(seconds);
}

/** Parse user input like "7" (minutes) or "7:30" into seconds. */
export function parseTimeInputToSeconds(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes(':')) {
    const [m, s] = trimmed.split(':');
    const min = Number(m);
    const sec = Number(s);
    if (Number.isNaN(min) || Number.isNaN(sec)) return null;
    return min * 60 + sec;
  }
  const asNum = Number(trimmed.replace(',', '.'));
  if (Number.isNaN(asNum)) return null;
  // Bare number → minutes (common HLV entry for cumulative time).
  return Math.round(asNum * 60);
}
