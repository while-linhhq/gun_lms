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
