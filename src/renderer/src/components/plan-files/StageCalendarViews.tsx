import type { ReactNode } from 'react';
import { useRef, useState } from 'react';
import {
  DEFAULT_END_TIME,
  DEFAULT_START_TIME,
  SLOT_HEIGHT_PX,
  SLOT_MINUTES,
  TIME_SLOTS,
  formatTime12,
  slotHeightPx,
  slotTopPx,
  snapYToTime,
  timeToMinutes,
} from './calendar-time';

export const LESSON_BLOCK_CLASS = 'bg-sky-200 text-sky-900 border border-sky-300';
export const AMMO_BLOCK_CLASS = 'bg-orange-200 text-orange-900 border border-orange-300';
export const TARGET_BLOCK_CLASS = 'bg-emerald-200 text-emerald-900 border border-emerald-300';

export type CalendarViewItem = {
  key: string;
  kind: 'lesson' | 'ammo' | 'target';
  id: number;
  start: string;
  end: string;
  startTime: string;
  endTime: string;
  label: string;
  /** Weekday filter (0=CN..6=T7). null/empty = apply all days. */
  weekdays?: number[] | null;
};

/** True when an item shows on the given date: within range AND matches weekday filter. */
export function itemAppliesOnDate(item: CalendarViewItem, date: string): boolean {
  if (!date || item.start > date || item.end < date) return false;
  const wd = item.weekdays;
  if (!wd || wd.length === 0) return true;
  return wd.includes(parseDate(date).getUTCDay());
}

const dayMs = 86400000;
const parseDate = (value: string) => new Date(`${value}T00:00:00Z`);
const formatDate = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (value: string, amount: number) => {
  const date = parseDate(value);
  date.setUTCDate(date.getUTCDate() + amount);
  return formatDate(date);
};
const dateDiff = (start: string, end: string) =>
  Math.round((parseDate(end).getTime() - parseDate(start).getTime()) / dayMs);
const dateLabel = (value: string) => `${value.slice(8, 10)}/${value.slice(5, 7)}`;
const weekday = (value: string) =>
  ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][parseDate(value).getUTCDay()];

function clampDate(value: string, min: string, max: string) {
  return value < min ? min : value > max ? max : value;
}

export function weekSlice(stageDates: string[], anchor: string): string[] {
  const idx = stageDates.indexOf(anchor);
  const startIdx = idx >= 0 ? Math.floor(idx / 7) * 7 : 0;
  const slice = stageDates.slice(startIdx, startIdx + 7);
  while (slice.length < 7) slice.push('');
  return slice.slice(0, 7);
}

export function shiftAnchor(anchor: string, mode: 'week' | 'month' | 'day', delta: number, stageStart: string, stageEnd: string): string {
  const date = parseDate(anchor);
  if (mode === 'day') date.setUTCDate(date.getUTCDate() + delta);
  else if (mode === 'week') date.setUTCDate(date.getUTCDate() + delta * 7);
  else date.setUTCMonth(date.getUTCMonth() + delta);
  return clampDate(formatDate(date), stageStart, stageEnd);
}

function monthMatrix(year: number, month: number): (string | null)[][] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const startPad = first.getUTCDay() === 0 ? 6 : first.getUTCDay() - 1;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: (string | null)[] = [];
  for (let i = 0; i < startPad; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const rows: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

type ViewProps = {
  items: CalendarViewItem[];
  stageStart: string;
  stageEnd: string;
  anchor: string;
  stageDates: string[];
  today: string;
  onDrop: (date: string) => void;
  onEdit: (item: CalendarViewItem) => void;
  onResize?: (item: CalendarViewItem, patch: { endTime?: string; endDate?: string }) => void;
};

function DropCell({
  date,
  inStage,
  onDrop,
  className,
  children,
  style,
}: {
  date: string;
  inStage: boolean;
  onDrop: (date: string) => void;
  className?: string;
  children?: ReactNode;
  style?: React.CSSProperties;
}) {
  if (!inStage) {
    return <div className={`bg-[var(--bg-subtle)]/40 opacity-50 ${className ?? ''}`} style={style}>{children}</div>;
  }
  return (
    <div
      data-date={date}
      className={className}
      style={style}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }}
      onDrop={(e) => {
        e.preventDefault();
        const raw = e.dataTransfer.getData('application/json') || e.dataTransfer.getData('text/plain');
        if (raw) window.__lastDragPayload = raw;
        onDrop(date);
      }}
    >
      {children}
    </div>
  );
}

function TimedBlock({
  item,
  date,
  stageEnd,
  onEdit,
  onResize,
}: {
  item: CalendarViewItem;
  date: string;
  stageEnd: string;
  onEdit: (item: CalendarViewItem) => void;
  onResize?: (item: CalendarViewItem, patch: { endTime?: string; endDate?: string }) => void;
}) {
  const blockRef = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<{ endTime?: string; endDate?: string } | null>(null);
  const displayEnd = preview?.endDate ?? item.end;
  const displayEndTime = preview?.endTime ?? item.endTime;
  let startTime = item.startTime;
  let endTime = displayEndTime;
  if (item.start !== displayEnd) {
    if (date === item.start) endTime = '23:45';
    else if (date === displayEnd) startTime = '00:00';
    else { startTime = '00:00'; endTime = '23:45'; }
  }
  const top = slotTopPx(startTime);
  const height = Math.max(SLOT_HEIGHT_PX, slotHeightPx(startTime, endTime));
  const isEndColumn = date === displayEnd;
  const colorClass = item.kind === 'lesson' ? LESSON_BLOCK_CLASS : item.kind === 'ammo' ? AMMO_BLOCK_CLASS : TARGET_BLOCK_CLASS;
  const minEndMinutes = timeToMinutes(item.start === displayEnd ? item.startTime : '00:00') + SLOT_MINUTES;

  const startBottomResize = (event: React.PointerEvent) => {
    if (!onResize || !isEndColumn) return;
    event.preventDefault();
    event.stopPropagation();
    const column = blockRef.current?.closest('[data-date]') as HTMLElement | null;
    if (!column) return;
    const colRect = column.getBoundingClientRect();
    let latest: string | undefined;
    const onMove = (e: PointerEvent) => {
      const next = snapYToTime(e.clientY, colRect.top);
      if (timeToMinutes(next) >= minEndMinutes) {
        latest = next;
        setPreview((p) => ({ ...p, endTime: next, endDate: p?.endDate ?? item.end }));
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setPreview(null);
      if (latest) onResize(item, { endTime: latest, endDate: displayEnd });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp, { once: true });
  };

  const startRightResize = (event: React.PointerEvent) => {
    if (!onResize || !isEndColumn) return;
    event.preventDefault();
    event.stopPropagation();
    let latest: string | undefined;
    const onMove = (e: PointerEvent) => {
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-date]');
      const nextDate = target?.dataset.date;
      if (!nextDate || nextDate < item.start || nextDate > stageEnd) return;
      latest = nextDate;
      setPreview((p) => ({ endDate: nextDate, endTime: p?.endTime ?? item.endTime }));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setPreview(null);
      if (latest) onResize(item, { endDate: latest, endTime: displayEndTime });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp, { once: true });
  };

  return (
    <div
      ref={blockRef}
      className={`absolute inset-x-0.5 z-10 overflow-hidden rounded shadow-sm ${colorClass}`}
      style={{ top, height }}
      title={`${item.label} · ${formatTime12(item.startTime)}–${formatTime12(item.endTime)}`}
    >
      <button
        type="button"
        className="block h-full w-full truncate px-1 py-0.5 text-left text-[10px] font-semibold"
        onClick={() => onEdit(item)}
      >
        <div className="truncate">{item.label}</div>
        <div className="truncate opacity-80">{formatTime12(startTime)}–{formatTime12(endTime)}</div>
      </button>
      {isEndColumn && onResize && item.kind !== 'target' && (
        <>
          <div
            role="separator"
            aria-label="Kéo để đổi giờ kết thúc"
            className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize bg-black/5"
            onPointerDown={startBottomResize}
          />
          <div
            role="separator"
            aria-label="Kéo để kéo dài ngày kết thúc"
            className="absolute bottom-0 right-0 top-0 w-2 cursor-ew-resize bg-black/5"
            onPointerDown={startRightResize}
          />
        </>
      )}
    </div>
  );
}

function TimeGrid({
  days,
  items,
  stageStart,
  stageEnd,
  onDrop,
  onEdit,
  onResize,
  className,
}: {
  days: string[];
  items: CalendarViewItem[];
  stageStart: string;
  stageEnd: string;
  onDrop: (date: string) => void;
  onEdit: (item: CalendarViewItem) => void;
  onResize?: (item: CalendarViewItem, patch: { endTime?: string; endDate?: string }) => void;
  className?: string;
}) {
  const gridHeight = TIME_SLOTS.length * SLOT_HEIGHT_PX;
  const hourLabels = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);
  // Outline theo biên ngoài khối ngày trong giai đoạn — không bo từng ô.
  const stageCols = days
    .map((d, i) => (d && d >= stageStart && d <= stageEnd ? i : -1))
    .filter((i) => i >= 0);
  const firstCol = stageCols[0];
  const lastCol = stageCols[stageCols.length - 1];

  return (
    <div className={`flex min-h-0 flex-1 overflow-auto rounded-lg border border-[var(--border)] ${className ?? ''}`}>
      <div className="sticky left-0 z-20 w-12 shrink-0 border-r border-[var(--border)] bg-[var(--surface)]">
        <div className="h-8 border-b border-[var(--border)]" />
        {hourLabels.map((label) => (
          <div key={label} className="border-b border-[var(--border)]/50 px-1 text-[9px] text-[var(--text-muted)]" style={{ height: (60 / SLOT_MINUTES) * SLOT_HEIGHT_PX }}>
            {formatTime12(label)}
          </div>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="grid border-b border-[var(--border)] bg-[var(--surface)]" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(80px, 1fr))` }}>
          {days.map((date, di) => {
            const inStage = !!date && date >= stageStart && date <= stageEnd;
            const isLeft = inStage && di === firstCol;
            const isRight = inStage && di === lastCol;
            return (
              <div
                key={date || 'empty'}
                className={`px-2 py-1 text-center text-[10px] font-semibold ${inStage
                  ? `bg-[var(--accent)]/10 text-[var(--accent)] border-t-2 border-t-[var(--accent)] ${isLeft ? 'border-l-2 border-l-[var(--accent)]' : ''} ${isRight ? 'border-r-2 border-r-[var(--accent)]' : ''}`
                  : `text-[var(--text-muted)] opacity-50 ${di === 0 ? '' : 'border-l border-[var(--border)]'}`}`}
              >
                {date ? `${weekday(date)} ${dateLabel(date)}` : '—'}
              </div>
            );
          })}
        </div>
        <div className="grid" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(80px, 1fr))` }}>
          {days.map((date, di) => {
            const inStage = !!date && date >= stageStart && date <= stageEnd;
            const dayItems = date ? items.filter((item) => itemAppliesOnDate(item, date)) : [];
            const isLeft = inStage && di === firstCol;
            const isRight = inStage && di === lastCol;
            return (
              <DropCell
                key={date || 'empty-col'}
                date={date}
                inStage={inStage}
                onDrop={onDrop}
                className={`relative ${inStage
                  ? `border-b-2 border-b-[var(--accent)] ${isLeft ? 'border-l-2 border-l-[var(--accent)]' : ''} ${isRight ? 'border-r-2 border-r-[var(--accent)]' : ''}`
                  : `border-l border-[var(--border)] opacity-50 ${di === 0 ? 'border-l-0' : ''}`}`}
                style={{ height: gridHeight }}
              >
                <div className="pointer-events-none absolute inset-0">
                  {TIME_SLOTS.filter((_, i) => i % (60 / SLOT_MINUTES) === 0).map((_, i) => (
                    <div key={i} className="border-b border-[var(--border)]/40" style={{ height: (60 / SLOT_MINUTES) * SLOT_HEIGHT_PX }} />
                  ))}
                </div>
                {dayItems.map((item) => (
                  <TimedBlock
                    key={`${item.key}:${date}`}
                    item={item}
                    date={date}
                    stageEnd={stageEnd}
                    onEdit={onEdit}
                    onResize={onResize}
                  />
                ))}
              </DropCell>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function WeekCalendarView(props: ViewProps) {
  const days = weekSlice(props.stageDates, props.anchor);
  return (
    <TimeGrid
      className="h-full"
      days={days}
      items={props.items}
      stageStart={props.stageStart}
      stageEnd={props.stageEnd}
      onDrop={props.onDrop}
      onEdit={props.onEdit}
      onResize={props.onResize}
    />
  );
}

export function DayCalendarView(props: ViewProps) {
  return (
    <TimeGrid
      className="h-full"
      days={[props.anchor]}
      items={props.items}
      stageStart={props.stageStart}
      stageEnd={props.stageEnd}
      onDrop={props.onDrop}
      onEdit={props.onEdit}
      onResize={props.onResize}
    />
  );
}

export function MonthCalendarView(props: ViewProps) {
  const anchorDate = parseDate(props.anchor);
  const year = anchorDate.getUTCFullYear();
  const month = anchorDate.getUTCMonth() + 1;
  const rows = monthMatrix(year, month);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto rounded-lg border border-[var(--border)]">
      <div className="grid shrink-0 grid-cols-7 border-b border-[var(--border)] bg-[var(--bg-subtle)] text-[10px] font-semibold uppercase text-[var(--text-muted)]">
        {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => <div key={d} className="px-2 py-2 text-center">{d}</div>)}
      </div>
      <div className="min-h-0 flex-1">
      {rows.map((week, wi) => {
        const stageCells = week
          .map((d, i) => (d && d >= props.stageStart && d <= props.stageEnd ? i : -1))
          .filter((i) => i >= 0);
        const firstStageDi = stageCells[0];
        const lastStageDi = stageCells[stageCells.length - 1];
        const rowIsFirst = stageCells.some((i) => week[i] === props.stageStart);
        const rowIsLast = stageCells.some((i) => week[i] === props.stageEnd);
        return (
        <div key={wi} className="grid grid-cols-7 border-b border-[var(--border)] last:border-b-0">
          {week.map((date, di) => {
            const inStage = !!date && date >= props.stageStart && date <= props.stageEnd;
            const dayItems = date ? props.items.filter((item) => itemAppliesOnDate(item, date)) : [];
            const isToday = date === props.today;
            const edge =
              inStage
                ? `${rowIsFirst ? 'border-t-2 border-t-[var(--accent)]' : ''} ${rowIsLast ? 'border-b-2 border-b-[var(--accent)]' : ''} ${di === firstStageDi ? 'border-l-2 border-l-[var(--accent)]' : ''} ${di === lastStageDi ? 'border-r-2 border-r-[var(--accent)]' : ''}`
                : '';
            return (
              <DropCell
                key={`${wi}-${di}`}
                date={date ?? ''}
                inStage={inStage}
                onDrop={props.onDrop}
                className={`min-h-[88px] border-r border-[var(--border)] p-1 last:border-r-0 ${!date ? 'bg-[var(--bg-subtle)]/30' : ''} ${
                  inStage
                    ? `bg-[var(--accent)]/[0.04] ${edge}`
                    : 'opacity-40'
                } ${isToday && inStage ? 'ring-1 ring-inset ring-[var(--accent)]' : ''}`}
              >
                {date && <div className={`mb-1 text-[10px] font-semibold ${isToday ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}`}>{Number(date.slice(8, 10))}</div>}
                <div className="space-y-0.5">
                  {dayItems.slice(0, 3).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      className={`block w-full truncate rounded border px-1 py-0.5 text-left text-[9px] font-medium ${item.kind === 'lesson' ? LESSON_BLOCK_CLASS : item.kind === 'ammo' ? AMMO_BLOCK_CLASS : TARGET_BLOCK_CLASS}`}
                      onClick={() => props.onEdit(item)}
                    >
                      {item.label}
                    </button>
                  ))}
                  {dayItems.length > 3 && <div className="text-[9px] text-[var(--text-muted)]">+{dayItems.length - 3}</div>}
                </div>
              </DropCell>
            );
          })}
        </div>
        );
      })}
      </div>
    </div>
  );
}

export { DEFAULT_START_TIME, DEFAULT_END_TIME, addDays, dateDiff, clampDate as clampAnchorDate };
