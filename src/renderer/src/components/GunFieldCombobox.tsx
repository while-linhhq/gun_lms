import { useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Input, Label, cn } from '@/components/ui';

export function GunFieldCombobox({
  label,
  value,
  onChange,
  options,
  placeholder,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.toLowerCase().includes(q));
  }, [options, value]);

  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <div ref={wrapRef} className="relative">
      <Label>{label}</Label>
      <div className="relative">
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          placeholder={placeholder}
          disabled={disabled}
          autoComplete="off"
          className="pr-8"
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Gợi ý ${label}`}
          disabled={disabled}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)]"
          onMouseDown={(e) => {
            e.preventDefault();
            setOpen((v) => !v);
          }}
        >
          <ChevronDown size={14} className={cn('transition-transform', open && 'rotate-180')} />
        </button>
      </div>
      {open && filtered.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-50 mt-1 max-h-44 w-full overflow-auto rounded-md border border-[var(--border)] bg-[var(--bg)] py-1 shadow-lg"
        >
          {filtered.map((option) => (
            <li key={option}>
              <button
                type="button"
                role="option"
                aria-selected={option === value}
                className={cn(
                  'block w-full px-3 py-1.5 text-left text-sm hover:bg-[var(--bg-subtle)]',
                  option === value && 'bg-[var(--bg-subtle)] font-medium',
                )}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(option);
                }}
              >
                {option}
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && filtered.length === 0 && value.trim() && (
        <p className="absolute z-50 mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text-muted)] shadow-lg">
          Nhập giá trị mới — sẽ được lưu vào gợi ý khi bạn lưu súng.
        </p>
      )}
    </div>
  );
}
