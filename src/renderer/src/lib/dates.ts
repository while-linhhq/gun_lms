/** Monday (YYYY-MM-DD) of the week containing `ref`, in local time. */
export function mondayOfWeek(ref = new Date()): string {
  const d = new Date(ref);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + offset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dayStr = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dayStr}`;
}

/** Earliest allowed session date: Monday of the current week. */
export function minSessionDate(): string {
  return mondayOfWeek(new Date());
}

export function isSessionDateAllowed(dateStr: string): boolean {
  if (!dateStr) return false;
  return dateStr >= minSessionDate();
}

/** Default pick for new session: today if allowed, else Monday of current week. */
export function defaultSessionDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const today = `${y}-${m}-${d}`;
  return isSessionDateAllowed(today) ? today : minSessionDate();
}

export function sessionDateError(dateStr: string): string | null {
  if (!dateStr) return 'Vui lòng chọn ngày tập';
  if (!isSessionDateAllowed(dateStr)) {
    return `Chỉ được chọn từ ${minSessionDate()} (đầu tuần hiện tại) trở đi`;
  }
  return null;
}
