/** Shared score-sheet table chrome — matches Excel template layout. */
import type { ReactNode } from 'react';
import { cn } from '@/components/ui';

export function ScoreSheet({
  title,
  subtitle,
  children,
  footer,
  toolbar,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  toolbar?: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-white shadow-sm">
      <div className="border-b border-[var(--border)] bg-[var(--gold)]/25 px-4 py-2">
        <div className="text-sm font-bold text-[var(--text)]">{title}</div>
        {subtitle && <div className="text-xs text-[var(--text-muted)]">{subtitle}</div>}
        {toolbar ? <div className="mt-2">{toolbar}</div> : null}
      </div>
      <div className="overflow-x-auto">{children}</div>
      {footer && (
        <div className="border-t border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-2 text-xs text-[var(--text-muted)]">
          {footer}
        </div>
      )}
    </div>
  );
}

export function ScoreSheetTable({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <table className={cn('w-full min-w-[640px] border-collapse text-sm', className)}>
      {children}
    </table>
  );
}

export function ScoreSheetColGroup({ widths }: { widths: (string | number)[] }) {
  return (
    <colgroup>
      {widths.map((w, i) => (
        <col key={i} style={{ width: typeof w === 'number' ? `${w}px` : w }} />
      ))}
    </colgroup>
  );
}

export function ScoreSheetHead({ children }: { children: ReactNode }) {
  return (
    <thead>
      <tr className="border-b-2 border-[var(--border-strong)] bg-[var(--bg-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        {children}
      </tr>
    </thead>
  );
}

export function ScoreSheetHeadCell({
  children,
  colSpan,
  className,
}: {
  children?: ReactNode;
  colSpan?: number;
  className?: string;
}) {
  return (
    <th
      colSpan={colSpan}
      className={cn('border border-[var(--border)] px-2 py-2 text-center', className)}
    >
      {children}
    </th>
  );
}

export function ScoreSheetGroupHead({ groups }: { groups: { label: string; span: number }[] }) {
  return (
    <thead>
      <tr className="border-b border-[var(--border)] bg-[var(--gold)]/15 text-xs font-semibold text-[var(--text)]">
        <th className="border border-[var(--border)] px-2 py-1.5" rowSpan={2}>
          Thông số
        </th>
        {groups.map((g) => (
          <th key={g.label} colSpan={g.span} className="border border-[var(--border)] px-2 py-1.5 text-center">
            {g.label}
          </th>
        ))}
      </tr>
      {/* sub-header row rendered by caller as second tr if needed */}
    </thead>
  );
}

export function ScoreSheetRowLabel({ children }: { children: ReactNode }) {
  return (
    <td className="border border-[var(--border)] bg-[var(--bg-subtle)]/80 px-2 py-1.5 text-xs font-semibold text-[var(--text-muted)] whitespace-nowrap">
      {children}
    </td>
  );
}

export function ScoreSheetCell({
  children,
  className,
  align = 'center',
  colSpan,
  rowSpan,
}: {
  children: ReactNode;
  className?: string;
  align?: 'left' | 'center' | 'right';
  colSpan?: number;
  rowSpan?: number;
}) {
  return (
    <td
      colSpan={colSpan}
      rowSpan={rowSpan}
      className={cn(
        'border border-[var(--border)] px-1.5 py-1.5 align-middle',
        align === 'center' && 'text-center',
        align === 'right' && 'text-right',
        align === 'left' && 'text-left',
        className,
      )}
    >
      {children}
    </td>
  );
}

export function ScoreSheetComputed({
  children,
  highlight,
  sub,
  rowSpan,
}: {
  // loosely typed: selection compute helpers often return number | {} | null
  children?: any;
  highlight?: boolean;
  sub?: ReactNode;
  rowSpan?: number;
}) {
  return (
    <td
      rowSpan={rowSpan}
      className="border border-[var(--border)] bg-[var(--accent)]/5 px-2 py-2 text-center align-middle"
    >
      <div className={cn('text-base font-bold tabular-nums', highlight && 'text-[var(--accent)]')}>
        {children}
      </div>
      {sub && <div className="mt-0.5 text-[10px] font-medium text-[var(--text-muted)]">{sub}</div>}
    </td>
  );
}

export function ScoreSheetBodyRow({ children }: { children: ReactNode }) {
  return <tr className="hover:bg-[var(--bg-subtle)]/40">{children}</tr>;
}

export function scoreTimeInputValue(seconds: number | null): string {
  if (seconds == null) return '';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (s === 0) return String(m);
  return `${m}:${String(s).padStart(2, '0')}`;
}
