import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Card, cn } from '@/components/ui';

export function CollapsibleSection({
  title,
  subtitle,
  defaultOpen = false,
  badge,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
  badge?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <Card className={cn('overflow-hidden', className)}>
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--bg-subtle)]"
        onClick={() => setOpen((v) => !v)}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-[var(--text)]">{title}</span>
            {badge}
          </div>
          {subtitle && (
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">{subtitle}</p>
          )}
        </div>
        <ChevronDown
          size={18}
          className={cn('shrink-0 text-[var(--text-muted)] transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && (
        <div className="border-t border-[var(--border)] px-4 py-4">
          {children}
        </div>
      )}
    </Card>
  );
}
