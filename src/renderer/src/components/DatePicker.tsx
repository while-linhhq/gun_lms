import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DayPicker } from 'react-day-picker';
import { vi } from 'date-fns/locale';
import { ChevronDown, ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react';
import { Input, Button, cn } from '@/components/ui';
import { formatDisplayDate, formatShortDate, WEEKDAY_SHORT } from '@shared/date-utils';

const POPOVER_W = 300;
const POPOVER_PAD = 8;

const isoToDate = (iso?: string | null) => (iso ? new Date(`${iso}T00:00:00`) : undefined);
const dateToIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function DatePicker({
  value,
  onChange,
  min,
  max,
  placeholder = 'Chọn ngày',
  disabled,
  id,
  className,
  /** `short` = dd/mm/yyyy (no weekday) — dùng cho ngày cấp CCCD / form hẹp. */
  format = 'display',
}: {
  value?: string | null;
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
  format?: 'display' | 'short';
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const selected = isoToDate(value);
  const todayIso = dateToIso(new Date());
  const currentYear = new Date().getFullYear();

  const yearBounds = useMemo(() => {
    const from = min ? Number(min.slice(0, 4)) : currentYear - 90;
    const to = max ? Number(max.slice(0, 4)) : currentYear + 10;
    return {
      fromYear: Number.isFinite(from) ? from : currentYear - 90,
      toYear: Number.isFinite(to) ? to : currentYear + 10,
    };
  }, [min, max, currentYear]);

  const displayValue = value
    ? (format === 'short' ? formatShortDate(value) : formatDisplayDate(value))
    : '';

  const openAt = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const left = Math.min(rect.left, window.innerWidth - POPOVER_W - POPOVER_PAD);
    let top = rect.bottom + 4;
    const popH = 360;
    if (top + popH > window.innerHeight - POPOVER_PAD) top = Math.max(POPOVER_PAD, rect.top - popH - 4);
    setPos({ left: Math.max(POPOVER_PAD, left), top });
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || popRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = (d: Date | undefined) => {
    if (d) onChange(dateToIso(d));
    setOpen(false);
  };

  const todayInRange = !min || !max || (todayIso >= min && todayIso <= max);

  return (
    <div ref={triggerRef} className={cn('relative', className)}>
      <Input
        id={id}
        readOnly
        disabled={disabled}
        value={displayValue}
        placeholder={placeholder}
        onClick={openAt}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openAt();
          }
        }}
        className="cursor-pointer pr-9"
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        aria-label="Chọn ngày"
        onClick={openAt}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)]"
      >
        <CalendarDays size={15} />
      </button>
      {open && pos && typeof document !== 'undefined' && createPortal(
        <div
          ref={popRef}
          style={{ left: pos.left, top: pos.top, width: POPOVER_W }}
          className="fixed z-[70] rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 shadow-[var(--shadow-lg)]"
        >
          <DayPicker
            mode="single"
            selected={selected}
            onSelect={pick}
            locale={vi}
            weekStartsOn={1}
            captionLayout="dropdown"
            fromYear={yearBounds.fromYear}
            toYear={yearBounds.toYear}
            reverseYears
            disabled={(d) => {
              const iso = dateToIso(d);
              return !!((min && iso < min) || (max && iso > max));
            }}
            defaultMonth={selected}
            classNames={{
              root: 'm-0 w-full p-0',
              month_grid: 'w-full border-collapse',
              weekday: 'py-1 text-[10px] font-semibold uppercase text-[var(--text-muted)]',
              day: 'p-0',
              nav: 'flex items-center justify-between gap-1',
              button_previous: 'flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]',
              button_next: 'flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]',
              // DayPicker overlays a transparent <select> on caption_label — only the label is visible.
              dropdowns: 'relative z-10 flex flex-1 items-center justify-center gap-1.5',
              dropdown_root: 'relative inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--bg-hover)]',
              dropdown: 'absolute inset-0 z-10 m-0 h-full w-full cursor-pointer opacity-0',
              caption_label: 'inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-[var(--text)]',
              months_dropdown: '',
              years_dropdown: '',
              chevron: 'opacity-60',
            }}
            formatters={{
              formatWeekdayName: (date) => WEEKDAY_SHORT[date.getDay()],
            }}
            components={{
              Chevron: ({ orientation, className, size = 16 }) => {
                if (orientation === 'left') return <ChevronLeft size={size} className={className} />;
                if (orientation === 'down') return <ChevronDown size={size} className={className} />;
                return <ChevronRight size={size} className={className} />;
              },
              DayButton: ({ className, modifiers, ...rest }) => {
                const { selected, today, disabled: isDisabled, outside } = modifiers;
                return (
                  <button
                    {...rest}
                    className={cn(
                      'm-0 h-8 w-8 rounded-md p-0 text-center text-sm transition-colors',
                      selected
                        ? 'bg-[var(--accent)] font-semibold text-white hover:bg-[var(--accent)]'
                        : 'text-[var(--text)] hover:bg-[var(--bg-hover)]',
                      today && !selected && 'text-[var(--accent)]',
                      (isDisabled || outside) && 'opacity-30',
                      className,
                    )}
                  />
                );
              },
            }}
            footer={
              <div className="mt-1 flex justify-center border-t border-[var(--border)] pt-2">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!todayInRange}
                  onClick={() => pick(isoToDate(todayIso))}
                >
                  Hôm nay
                </Button>
              </div>
            }
          />
        </div>,
        document.body,
      )}
    </div>
  );
}
