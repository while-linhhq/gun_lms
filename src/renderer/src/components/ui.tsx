// Shared UI primitives — Olympic / LMS theme.
import React from 'react';

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

// Deterministic avatar palette (Olympic ring colours) keyed off the name.
const AVATAR_COLORS = [
  '#0081c8', // ring blue
  '#009f3d', // ring green
  '#d9971a', // gold deep
  '#ee334e', // ring red
  '#5b3a8f', // violet
  '#0b7285', // teal
];

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  // Vietnamese names: family name first, given name last — use last two words.
  return (parts[parts.length - 2][0] + parts[parts.length - 1][0]).toUpperCase();
}

function hashIndex(str: string, mod: number): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h % mod;
}

/**
 * Portrait avatar (3:4 aspect, ID-photo style): shows the image at src,
 * else coloured initials from the name. `size` is the width in px; height
 * is derived as width * 4/3.
 */
export function Avatar({
  name,
  src,
  size = 40,
}: {
  name: string;
  src?: string | null;
  size?: number;
}) {
  const width = typeof size === 'number' && Number.isFinite(size) ? size : 40;
  const height = Math.round((width * 4) / 3);
  const bg = AVATAR_COLORS[hashIndex(name, AVATAR_COLORS.length)];
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        width={width}
        height={height}
        className="shrink-0 rounded-lg object-cover ring-2 ring-white shadow-[var(--shadow-sm)]"
        style={{ width, height, maxWidth: width, maxHeight: height }}
      />
    );
  }
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-lg font-semibold text-white ring-2 ring-white shadow-[var(--shadow-sm)]"
      style={{ width, height, background: bg, fontSize: width * 0.42 }}
      aria-label={name}
    >
      {initials(name)}
    </div>
  );
}

/**
 * Avatar picker: shows a portrait preview (image or initials) with buttons to
 * choose / replace / remove the photo. `value` is a data URL (or null); the
 * parent stores it in the athlete's `avatar_path`. `onPick` receives the
 * chosen File — the caller is responsible for converting it to a data URL.
 */
export function AvatarUpload({
  name,
  value,
  onFile,
  onClear,
  size = 96,
  error,
}: {
  name: string;
  value?: string | null;
  onFile: (file: File) => void;
  onClear: () => void;
  size?: number;
  error?: string | null;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-4">
      <Avatar name={name} src={value} size={size} />
      <div className="flex flex-col gap-2">
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onFile(file);
            e.target.value = '';
          }}
        />
        <div className="flex gap-2">
          <Button type="button" onClick={() => inputRef.current?.click()}>
            {value ? 'Đổi ảnh' : 'Chọn ảnh'}
          </Button>
          {value && (
            <Button type="button" variant="ghost" onClick={onClear}>
              Xóa ảnh
            </Button>
          )}
        </div>
        <p className="text-xs text-[var(--text-faint)]">Ảnh chân dung 3:4, tối đa 8MB.</p>
        {error && <p className="text-xs text-[var(--ring-red)]">{error}</p>}
      </div>
    </div>
  );
}

export function Card({
  children,
  className,
  ...props
}: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)]',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

/** Card with a gold accent top border — for hero/highlight use. */
export function HeroCard({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-md)]',
        className,
      )}
    >
      <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-[var(--gold)] via-[var(--ring-yellow)] to-[var(--accent)]" />
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-7 flex items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">{title}</h1>
        {subtitle && (
          <p className="mt-1 text-sm text-[var(--text-muted)]">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

type BtnVariant = 'primary' | 'gold' | 'default' | 'ghost' | 'danger';
type BtnSize = 'sm' | 'md';

export function Button({
  children,
  variant = 'default',
  size = 'md',
  className,
  type = 'button',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: BtnSize }) {
  const base =
    'inline-flex items-center gap-1.5 rounded-lg font-semibold transition-all shadow-[var(--shadow-sm)] disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]';
  const sizes: Record<BtnSize, string> = {
    sm: 'px-2.5 py-1.5 text-xs',
    md: 'px-3.5 py-2 text-sm',
  };
  const variants: Record<BtnVariant, string> = {
    primary:
      'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] shadow-[var(--shadow-md)] hover:shadow-[0_6px_18px_rgba(0,87,183,0.30)]',
    gold:
      'bg-[var(--gold)] text-[var(--navy)] hover:bg-[var(--gold-deep)] shadow-[var(--shadow-md)] hover:shadow-[0_6px_18px_rgba(242,176,30,0.35)]',
    default:
      'border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--bg-hover)]',
    ghost: 'shadow-none text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]',
    danger:
      'border border-red-200 bg-white text-red-600 hover:bg-red-50',
  };
  return (
    <button type={type} className={cn(base, sizes[size], variants[variant], className)} {...rest}>
      {children}
    </button>
  );
}

export function Input({ className, ...rest }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm outline-none transition-shadow placeholder:text-[var(--text-faint)] focus:border-[var(--accent)] focus:shadow-[var(--ring-focus)]',
        className,
      )}
      {...rest}
    />
  );
}

export function Textarea({
  className,
  ...rest
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm outline-none transition-shadow placeholder:text-[var(--text-faint)] focus:border-[var(--accent)] focus:shadow-[var(--ring-focus)]',
        className,
      )}
      {...rest}
    />
  );
}

export function Select({
  className,
  children,
  ...rest
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm outline-none transition-shadow focus:border-[var(--accent)] focus:shadow-[var(--ring-focus)]',
        className,
      )}
      {...rest}
    >
      {children}
    </select>
  );
}

export function Label({
  children,
  className,
  ...rest
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn(
        'mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]',
        className,
      )}
      {...rest}
    >
      {children}
    </label>
  );
}

type BadgeColor = 'gray' | 'green' | 'red' | 'blue' | 'amber' | 'gold' | 'navy' | 'purple';

export function Badge({
  children,
  color = 'gray',
  className,
}: {
  children: React.ReactNode;
  color?: BadgeColor;
  className?: string;
}) {
  const colors: Record<BadgeColor, string> = {
    gray: 'bg-slate-100 text-slate-600',
    green: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
    red: 'bg-red-50 text-red-700 ring-1 ring-red-200',
    blue: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200',
    amber: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
    gold: 'bg-[var(--gold)]/15 text-[var(--gold-deep)] ring-1 ring-[var(--gold)]/30',
    navy: 'bg-[var(--navy)]/8 text-[var(--navy)] ring-1 ring-[var(--navy)]/15',
    purple: 'bg-purple-50 text-purple-700 ring-1 ring-purple-200',
  };
  return (
    <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold', colors[color], className)}>
      {children}
    </span>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
  xl,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  wide?: boolean;
  xl?: boolean;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--navy)]/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={cn(
          'max-h-[90vh] w-full overflow-auto rounded-2xl bg-[var(--surface)] shadow-[var(--shadow-lg)]',
          xl ? 'max-w-4xl' : wide ? 'max-w-3xl' : 'max-w-lg',
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {/* gold accent bar */}
        <div className="h-1 w-full bg-gradient-to-r from-[var(--gold)] via-[var(--ring-yellow)] to-[var(--accent)]" />
        <div className="flex items-center justify-between px-5 py-4">
          <h2 className="text-base font-bold text-[var(--text)]">{title}</h2>
          <button
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
          >
            ✕
          </button>
        </div>
        <div className="border-t border-[var(--border)] px-5 pb-5 pt-4">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] py-16 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--bg-hover)]">
        <span className="text-2xl">🎯</span>
      </div>
      <p className="text-sm font-semibold text-[var(--text)]">{title}</p>
      {hint && <p className="mt-1 text-xs text-[var(--text-muted)]">{hint}</p>}
    </div>
  );
}

export function Spinner() {
  return (
    <div className="flex items-center justify-center py-16">
      <div className="relative h-8 w-8">
        <div className="absolute inset-0 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--accent)]" />
        <div className="absolute inset-[5px] animate-spin rounded-full border-2 border-transparent border-t-[var(--gold)] [animation-delay:0.15s]" />
      </div>
    </div>
  );
}

/** Horizontal progress bar — used for stats/scores. */
export function ProgressBar({
  value,
  max = 100,
  color = 'blue',
  className,
}: {
  value: number;
  max?: number;
  color?: 'blue' | 'gold' | 'green' | 'red';
  className?: string;
}) {
  const pct = Math.min(100, Math.round((value / max) * 100));
  const colors = {
    blue: 'bg-[var(--accent)]',
    gold: 'bg-[var(--gold)]',
    green: 'bg-[var(--ring-green)]',
    red: 'bg-[var(--ring-red)]',
  };
  return (
    <div className={cn('h-2 w-full overflow-hidden rounded-full bg-[var(--bg-hover)]', className)}>
      <div
        className={cn('h-full rounded-full transition-all', colors[color])}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/** Section divider with label. */
export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-3">
      <span className="text-xs font-bold uppercase tracking-widest text-[var(--text-muted)]">
        {children}
      </span>
      <div className="h-px flex-1 bg-[var(--border)]" />
    </div>
  );
}

/** Fixed toast notification (bottom-center). */
export function Toast({
  message,
  visible,
}: {
  message: string | null;
  visible: boolean;
}) {
  if (!visible || !message) return null;
  return (
    <div
      role="status"
      className="pointer-events-none fixed bottom-6 left-1/2 z-[200] -translate-x-1/2 rounded-xl bg-[var(--navy)] px-5 py-3 text-sm font-semibold text-white shadow-lg ring-1 ring-white/10"
    >
      {message}
    </div>
  );
}
