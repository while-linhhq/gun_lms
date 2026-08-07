export const SLOT_MINUTES = 15;
export const DEFAULT_START_TIME = '00:00';
export const DEFAULT_END_TIME = '12:00';
export const SLOT_HEIGHT_PX = 14;

export function buildTimeSlots(stepMinutes = SLOT_MINUTES): string[] {
  const slots: string[] = [];
  for (let h = 0; h < 24; h++) {
    for (let m = 0; m < 60; m += stepMinutes) {
      slots.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    }
  }
  return slots;
}

export const TIME_SLOTS = buildTimeSlots();

export function timeToMinutes(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(total: number): string {
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTime12(value: string): string {
  const [h, m] = value.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 || 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function slotTopPx(time: string): number {
  return (timeToMinutes(time) / SLOT_MINUTES) * SLOT_HEIGHT_PX;
}

export function slotHeightPx(startTime: string, endTime: string): number {
  const diff = Math.max(SLOT_MINUTES, timeToMinutes(endTime) - timeToMinutes(startTime));
  return (diff / SLOT_MINUTES) * SLOT_HEIGHT_PX;
}

export function isMultiDay(startDate: string, endDate: string): boolean {
  return startDate !== endDate;
}

export function snapYToTime(clientY: number, columnTop: number): string {
  const y = Math.max(0, clientY - columnTop);
  const slots = Math.round(y / SLOT_HEIGHT_PX);
  const minutes = Math.min(24 * 60 - SLOT_MINUTES, Math.max(0, slots * SLOT_MINUTES));
  return minutesToTime(minutes);
}

export type DragPayloadKind = 'lesson' | 'ammo' | 'target';

export function parseDragPayload(raw: string): { kind: 'lesson' | 'ammo'; id: number } | { kind: 'target'; id: string } | null {
  if (!raw.trim()) return null;
  try {
    const payload = JSON.parse(raw) as { kind?: string; id?: unknown };
    if (payload.kind === 'target' && typeof payload.id === 'string') {
      return { kind: 'target', id: payload.id };
    }
    if ((payload.kind === 'lesson' || payload.kind === 'ammo') && Number.isInteger(Number(payload.id))) {
      return { kind: payload.kind, id: Number(payload.id) };
    }
  } catch {
    return null;
  }
  return null;
}

export function setDragPayload(dataTransfer: DataTransfer, payload: { kind: DragPayloadKind; id: number | string }) {
  const json = JSON.stringify(payload);
  dataTransfer.setData('application/json', json);
  dataTransfer.setData('text/plain', json);
  dataTransfer.effectAllowed = 'copy';
}
