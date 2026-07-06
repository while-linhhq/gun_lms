import { format, isPast, isToday, parseISO, startOfDay } from 'date-fns';

/** Trạng thái buổi tập — chỉ tự động, dựa trên điểm danh (session_records). */
export type SessionLifecycleStatus =
  | 'upcoming'
  | 'today'
  | 'awaiting_attendance'
  | 'in_progress'
  | 'completed';

export interface SessionStatusInput {
  session_date: string;
  /** Số VĐV đã được điểm danh (có bản ghi) */
  attendance_count?: number;
  member_count?: number;
  record_count?: number;
}

export interface SessionStatusMeta {
  status: SessionLifecycleStatus;
  label: string;
  hint: string;
  color: 'blue' | 'green' | 'amber' | 'red' | 'navy' | 'gray';
  dotColor: string;
  rowTint?: string;
}

export interface AttendanceBreakdown {
  present: number;
  late: number;
  absent: number;
  taken: number;
  members: number;
}

const META: Record<SessionLifecycleStatus, Omit<SessionStatusMeta, 'status'>> = {
  upcoming: {
    label: 'Sắp tới',
    hint: 'Chưa tới ngày tập',
    color: 'blue',
    dotColor: '#2563eb',
    rowTint: 'transparent',
  },
  today: {
    label: 'Hôm nay',
    hint: 'Chưa điểm danh',
    color: 'navy',
    dotColor: '#8b5cf6',
    rowTint: 'color-mix(in srgb, #8b5cf6 6%, transparent)',
  },
  awaiting_attendance: {
    label: 'Chờ điểm danh',
    hint: 'Buổi đã qua, chưa điểm danh',
    color: 'red',
    dotColor: '#dc2626',
    rowTint: 'color-mix(in srgb, #dc2626 5%, transparent)',
  },
  in_progress: {
    label: 'Đang điểm danh',
    hint: 'Chưa điểm danh hết',
    color: 'amber',
    dotColor: '#f59e0b',
    rowTint: 'color-mix(in srgb, #f59e0b 5%, transparent)',
  },
  completed: {
    label: 'Đã diễn ra',
    hint: 'Đã điểm danh đủ',
    color: 'green',
    dotColor: '#16a34a',
    rowTint: 'color-mix(in srgb, #16a34a 5%, transparent)',
  },
};

export function getSessionStatus(input: SessionStatusInput): SessionStatusMeta {
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const date = input.session_date;
  const attendance = input.attendance_count ?? input.record_count ?? 0;
  const members = input.member_count ?? 0;

  let status: SessionLifecycleStatus;

  if (date > todayStr) {
    status = 'upcoming';
  } else if (attendance === 0) {
    status = isToday(parseISO(date)) ? 'today' : 'awaiting_attendance';
  } else if (members > 0 && attendance < members) {
    status = 'in_progress';
  } else {
    status = 'completed';
  }

  return { status, ...META[status] };
}

/** Nhãn chi tiết: phân biệt có mặt / vắng / trễ — không gộp chung là "có mặt". */
export function attendanceSummary(b: AttendanceBreakdown): string | null {
  const { present, late, absent, taken, members } = b;
  if (taken === 0) return null;

  const parts: string[] = [];
  if (present > 0) parts.push(`${present} có mặt`);
  if (late > 0) parts.push(`${late} trễ`);
  if (absent > 0) parts.push(`${absent} vắng`);
  if (members > taken) parts.push(`${members - taken} chưa ĐD`);

  return parts.join(' · ');
}

export function isSessionPast(dateStr: string): boolean {
  try {
    return isPast(startOfDay(parseISO(dateStr))) && !isToday(parseISO(dateStr));
  } catch {
    return dateStr < format(new Date(), 'yyyy-MM-dd');
  }
}
