import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidateEntityDomain } from '@/lib/query-invalidation';
import { ATHLETE_TAG_COLORS } from '@shared/athlete-tags';
import type { AthleteTagColor } from '@shared/athlete-tags';
import { Button, Input, Label, cn } from '@/components/ui';
import { ipc } from '@/lib/ipc';
import {
  findExactAthleteTag,
  rankAthleteTagSuggestions,
  resolveAthleteTagEnterAction,
} from '@/lib/athlete-tag-input';
import type { AthleteTag, EvaluationTag } from '@/lib/types';

function focusInput(id: string) {
  document.getElementById(id)?.focus();
}

const COLOR_LABELS: Record<AthleteTagColor, string> = {
  red: 'Đỏ',
  orange: 'Cam',
  yellow: 'Vàng',
  green: 'Xanh lá',
  blue: 'Xanh dương',
  purple: 'Tím',
  pink: 'Hồng',
  teal: 'Xanh ngọc',
};

const COLOR_CLASSES: Record<AthleteTagColor, string> = {
  red: 'bg-red-100 text-red-800 ring-red-200',
  orange: 'bg-orange-100 text-orange-800 ring-orange-200',
  yellow: 'bg-yellow-100 text-yellow-900 ring-yellow-200',
  green: 'bg-green-100 text-green-800 ring-green-200',
  blue: 'bg-blue-100 text-blue-800 ring-blue-200',
  purple: 'bg-purple-100 text-purple-800 ring-purple-200',
  pink: 'bg-pink-100 text-pink-800 ring-pink-200',
  teal: 'bg-teal-100 text-teal-800 ring-teal-200',
};

const MAX_TAGS = 10;

type Props = {
  athleteId: number;
  value: EvaluationTag[];
  onChange: (value: EvaluationTag[]) => void;
  disabled?: boolean;
  max?: number;
  error?: string;
  /** Một dòng: bỏ nhãn + mô tả, chips + ô nhập nằm ngang cùng dòng. */
  compact?: boolean;
};

export function AthleteTagInput({
  athleteId,
  value,
  onChange,
  disabled = false,
  max = MAX_TAGS,
  error,
  compact = false,
}: Props) {
  const queryClient = useQueryClient();
  const inputId = useId();
  const listId = `${inputId}-list`;
  const descriptionId = `${inputId}-description`;
  const errorId = `${inputId}-error`;
  const disabledRef = useRef(disabled);
  const [input, setInput] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [pendingName, setPendingName] = useState<string | null>(null);
  const [localError, setLocalError] = useState('');

  const { data: catalog = [], isLoading } = useQuery({
    queryKey: ['athleteTags', 'list', athleteId],
    queryFn: () => ipc<AthleteTag[]>('athleteTags:list', { athlete_id: athleteId }),
    enabled: athleteId > 0,
    staleTime: 30_000,
  });

  const selectedIds = useMemo(() => new Set(value.map((tag) => tag.id)), [value]);
  const suggestions = useMemo(
    () => rankAthleteTagSuggestions(catalog, input).filter((tag) => !selectedIds.has(tag.id)),
    [catalog, input, selectedIds],
  );
  const activeTag = activeIndex == null ? null : suggestions[activeIndex] ?? null;
  const describedBy = error || localError ? `${descriptionId} ${errorId}` : descriptionId;

  useEffect(() => {
    disabledRef.current = disabled;
    if (!disabled) return;
    setOpen(false);
    setPendingName(null);
    setActiveIndex(null);
  }, [disabled]);

  useEffect(() => {
    if (pendingName) {
      window.setTimeout(() => document.querySelector<HTMLButtonElement>('[role="dialog"] button')?.focus(), 0);
    }
  }, [pendingName]);

  useEffect(() => {
    if (!pendingName) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      clearInteraction();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [pendingName]);


  const create = useMutation({
    mutationFn: (color: AthleteTagColor) => ipc<AthleteTag>('athleteTags:create', {
      athlete_id: athleteId,
      name: pendingName,
      color,
    }),
    onSuccess: (tag) => {
      if (disabledRef.current) return;
      onChange([...value, tag]);
      setInput('');
      setPendingName(null);
      setLocalError('');
      setOpen(false);
      setActiveIndex(null);
      invalidateEntityDomain(queryClient, 'athleteTags');
      focusInput(inputId);
    },
    onError: (cause: Error) => setLocalError(cause.message),
  });

  const clearInteraction = () => {
    setOpen(false);
    setPendingName(null);
    setActiveIndex(null);
    focusInput(inputId);
  };

  const addTag = (tag: EvaluationTag) => {
    if (disabled) return;
    if (selectedIds.has(tag.id)) {
      setInput('');
      setOpen(false);
      setActiveIndex(null);
      return;
    }
    if (value.length >= Math.min(max, MAX_TAGS)) {
      setLocalError(`Tối đa ${Math.min(max, MAX_TAGS)} tag cho mỗi đánh giá`);
      return;
    }
    onChange([...value, tag]);
    setInput('');
    setOpen(false);
    setActiveIndex(null);
    setLocalError('');
    focusInput(inputId);
  };

  const handleEnter = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    const result = resolveAthleteTagEnterAction({
      isComposing: event.nativeEvent.isComposing,
      exactMatch: findExactAthleteTag(catalog, input),
      activeTag,
      input,
    });
    if (result.type === 'none') return;
    event.preventDefault();
    if (result.type === 'select') {
      addTag(result.tag);
      return;
    }
    if (value.length >= Math.min(max, MAX_TAGS)) {
      setLocalError(`Tối đa ${Math.min(max, MAX_TAGS)} tag cho mỗi đánh giá`);
      return;
    }
    setLocalError('');
    setPendingName(result.name);
    setOpen(false);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      handleEnter(event);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      clearInteraction();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!suggestions.length) return;
      setOpen(true);
      setActiveIndex((current) => current == null ? 0 : Math.min(current + 1, suggestions.length - 1));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!suggestions.length) return;
      setOpen(true);
      setActiveIndex((current) => current == null ? suggestions.length - 1 : Math.max(current - 1, 0));
    }
  };

  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {value.map((tag) => (
          <span key={tag.id} className={cn('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ring-1', COLOR_CLASSES[tag.color])}>
            {tag.name}
            <button
              type="button"
              disabled={disabled}
              aria-label={`Bỏ tag ${tag.name}`}
              className="rounded px-0.5 text-current hover:bg-black/10 disabled:cursor-not-allowed"
              onClick={() => onChange(value.filter((current) => current.id !== tag.id))}
            >
              ×
            </button>
          </span>
        ))}
        <div className="relative min-w-[8rem] flex-1">
          <Input
            id={inputId}
            value={input}
            disabled={disabled || create.isPending || isLoading}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open && suggestions.length > 0}
            aria-controls={listId}
            aria-describedby={describedBy}
            aria-activedescendant={activeTag ? `${listId}-${activeTag.id}` : undefined}
            placeholder="+ tag"
            className="h-7 py-0 text-xs"
            onFocus={() => { if (!disabled) { setOpen(true); setLocalError(''); } }}
            onChange={(event) => {
              setInput(event.target.value);
              setOpen(true);
              setActiveIndex(null);
              setLocalError('');
            }}
            onKeyDown={handleKeyDown}
          />
          {open && suggestions.length > 0 && (
            <div id={listId} role="listbox" className="absolute z-20 mt-1 max-h-52 w-full overflow-auto rounded-md border border-[var(--border)] bg-[var(--surface)] p-1 shadow-lg">
              {suggestions.map((tag, index) => (
                <button
                  key={tag.id}
                  id={`${listId}-${tag.id}`}
                  type="button"
                  role="option"
                  disabled={disabled}
                  aria-selected={activeIndex === index}
                  className={cn('flex w-full items-center rounded px-2 py-1.5 text-left text-sm hover:bg-[var(--bg-hover)]', activeIndex === index && 'bg-[var(--bg-hover)]')}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => { if (!disabled) addTag(tag); }}
                >
                  <span className={cn('mr-2 h-2.5 w-2.5 rounded-full', COLOR_CLASSES[tag.color].split(' ')[0])} aria-hidden="true" />
                  <span>{tag.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {(error || localError) && <p id={errorId} className="text-sm text-red-600" role="alert">{error || localError}</p>}
        {pendingName && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Chọn màu cho tag ${pendingName}`}
            className="fixed inset-x-4 bottom-4 z-50 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 shadow-2xl sm:inset-x-auto sm:right-6 sm:w-80"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                clearInteraction();
              }
            }}
          >
            <p className="mb-3 text-sm font-semibold">Chọn màu cho “{pendingName}”</p>
            <div className="grid grid-cols-2 gap-2">
              {ATHLETE_TAG_COLORS.map((color) => (
                <Button
                  key={color}
                  type="button"
                  size="sm"
                  disabled={disabled || create.isPending}
                  className={cn('justify-start', COLOR_CLASSES[color])}
                  onClick={() => { if (!disabled) create.mutate(color); }}
                >
                  <span className={cn('h-2.5 w-2.5 rounded-full', COLOR_CLASSES[color].split(' ')[0])} aria-hidden="true" />
                  {COLOR_LABELS[color]}
                </Button>
              ))}
            </div>
            <Button type="button" variant="ghost" className="mt-2 w-full justify-center" onClick={clearInteraction}>Hủy</Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={inputId}>Tag đánh giá</Label>
      <div className="flex flex-wrap gap-1.5">
        {value.map((tag) => (
          <span key={tag.id} className={cn('inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold ring-1', COLOR_CLASSES[tag.color])}>
            {tag.name}
            <button
              type="button"
              disabled={disabled}
              aria-label={`Bỏ tag ${tag.name}`}
              className="rounded px-0.5 text-current hover:bg-black/10 disabled:cursor-not-allowed"
              onClick={() => onChange(value.filter((current) => current.id !== tag.id))}
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="relative">
        <Input
          id={inputId}
          value={input}
          disabled={disabled || create.isPending || isLoading}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open && suggestions.length > 0}
          aria-controls={listId}
          aria-describedby={describedBy}
          aria-activedescendant={activeTag ? `${listId}-${activeTag.id}` : undefined}
          placeholder="Thêm tag đánh giá"
          onFocus={() => { if (!disabled) { setOpen(true); setLocalError(''); } }}
          onChange={(event) => {
            setInput(event.target.value);
            setOpen(true);
            setActiveIndex(null);
            setLocalError('');
          }}
          onKeyDown={handleKeyDown}
        />
        {open && suggestions.length > 0 && (
          <div id={listId} role="listbox" className="absolute z-20 mt-1 max-h-52 w-full overflow-auto rounded-md border border-[var(--border)] bg-[var(--surface)] p-1 shadow-lg">
            {suggestions.map((tag, index) => (
              <button
                key={tag.id}
                id={`${listId}-${tag.id}`}
                type="button"
                role="option"
                disabled={disabled}
                aria-selected={activeIndex === index}
                className={cn('flex w-full items-center rounded px-2 py-1.5 text-left text-sm hover:bg-[var(--bg-hover)]', activeIndex === index && 'bg-[var(--bg-hover)]')}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => { if (!disabled) addTag(tag); }}
              >
                <span className={cn('mr-2 h-2.5 w-2.5 rounded-full', COLOR_CLASSES[tag.color].split(' ')[0])} aria-hidden="true" />
                <span>{tag.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <p id={descriptionId} className="text-xs text-[var(--text-muted)]">Nhấn Enter để tạo hoặc chọn tag</p>
      {(error || localError) && <p id={errorId} className="text-sm text-red-600" role="alert">{error || localError}</p>}
      {pendingName && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Chọn màu cho tag ${pendingName}`}
          className="fixed inset-x-4 bottom-4 z-50 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 shadow-2xl sm:inset-x-auto sm:right-6 sm:w-80"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              clearInteraction();
            }
          }}
        >
          <p className="mb-3 text-sm font-semibold">Chọn màu cho “{pendingName}”</p>
          <div className="grid grid-cols-2 gap-2">
            {ATHLETE_TAG_COLORS.map((color) => (
              <Button
                key={color}
                type="button"
                size="sm"
                disabled={disabled || create.isPending}
                className={cn('justify-start', COLOR_CLASSES[color])}
                onClick={() => { if (!disabled) create.mutate(color); }}
              >
                <span className={cn('h-2.5 w-2.5 rounded-full', COLOR_CLASSES[color].split(' ')[0])} aria-hidden="true" />
                {COLOR_LABELS[color]}
              </Button>
            ))}
          </div>
          <Button type="button" variant="ghost" className="mt-2 w-full justify-center" onClick={clearInteraction}>Hủy</Button>
        </div>
      )}
      {isLoading && <p className="text-xs text-[var(--text-faint)]">Đang tải tag…</p>}
    </div>
  );
}
