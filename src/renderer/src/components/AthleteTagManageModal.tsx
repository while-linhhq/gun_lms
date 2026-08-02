import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ATHLETE_TAG_COLORS, normalizeAthleteTagName } from '@shared/athlete-tags';
import type { AthleteTagColor } from '@shared/athlete-tags';
import { Button, Input, Modal, Spinner, cn } from '@/components/ui';
import { useAppDialog } from '@/lib/app-dialog';
import { ipc } from '@/lib/ipc';
import type { AthleteTag } from '@/lib/types';

const COLOR_LABELS: Record<AthleteTagColor, string> = {
  red: 'Đỏ', orange: 'Cam', yellow: 'Vàng', green: 'Xanh lá',
  blue: 'Xanh dương', purple: 'Tím', pink: 'Hồng', teal: 'Xanh ngọc',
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

type Draft = { name: string; color: AthleteTagColor };

interface AthleteTagManageModalProps {
  open: boolean;
  athleteId: number;
  onClose: () => void;
}

function normalizeSearch(value: string) {
  return value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('vi-VN');
}

export function AthleteTagManageModal({ open, athleteId, onClose }: AthleteTagManageModalProps) {
  const queryClient = useQueryClient();
  const { confirm } = useAppDialog();
  const [search, setSearch] = useState('');
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [openColor, setOpenColor] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const serverDraftsRef = useRef<Record<number, Draft>>({});
  const openerRef = useRef<HTMLElement | null>(null);
  const firstColorRef = useRef<HTMLButtonElement | null>(null);

  const tagsQuery = useQuery({
    queryKey: ['athleteTags', 'list', athleteId],
    queryFn: () => ipc<AthleteTag[]>('athleteTags:list', { athlete_id: athleteId }),
    enabled: open && athleteId > 0,
  });

  useEffect(() => {
    if (!open) {
      setOpenColor(null);
      openerRef.current?.focus();
      return;
    }
    openerRef.current = document.activeElement as HTMLElement | null;
    setSearch('');
    setOpenColor(null);
    setError(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || openColor != null) return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, openColor, onClose]);

  useEffect(() => {
    if (openColor != null) window.setTimeout(() => firstColorRef.current?.focus(), 0);
  }, [openColor]);

  useEffect(() => {
    if (!tagsQuery.data) return;
    const server = Object.fromEntries(tagsQuery.data.map((tag) => [tag.id, { name: tag.name, color: tag.color }])) as Record<number, Draft>;
    serverDraftsRef.current = server;
    setDrafts((current) => {
      const merged = { ...server };
      for (const [id, draft] of Object.entries(current)) {
        const serverDraft = server[Number(id)];
        if (serverDraft && (draft.name !== serverDraft.name || draft.color !== serverDraft.color)) merged[Number(id)] = draft;
      }
      return merged;
    });
  }, [tagsQuery.data]);


  useEffect(() => {
    if (!open || openColor == null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      const tagId = openColor;
      document.removeEventListener('keydown', onKeyDown);
      setOpenColor(null);
      document.getElementById(`athlete-tag-color-${tagId}`)?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, openColor]);

  const visibleTags = useMemo(() => {
    const needle = normalizeSearch(search);
    return (tagsQuery.data ?? []).filter((tag) => !needle || normalizeSearch(tag.name).includes(needle));
  }, [search, tagsQuery.data]);

  const invalidateTagQueries = () => {
    void queryClient.invalidateQueries({ queryKey: ['athleteTags', 'list', athleteId] });
    void queryClient.invalidateQueries({ queryKey: ['athleteTags', 'summary', athleteId] });
    void queryClient.invalidateQueries({ queryKey: ['athletes', 'evaluationHistory', athleteId] });
    void queryClient.invalidateQueries({ queryKey: ['athletes', 'profile', athleteId] });
  };

  const update = useMutation({
    mutationFn: (input: { tag_id: number; name: string; color: AthleteTagColor }) => ipc('athleteTags:update', input),
    onSuccess: () => {
      setError(null);
      invalidateTagQueries();
    },
    onError: (cause: Error) => setError(cause.message),
  });

  const archive = useMutation({
    mutationFn: (tag_id: number) => ipc('athleteTags:archive', { tag_id }),
    onSuccess: () => {
      setError(null);
      invalidateTagQueries();
    },
    onError: (cause: Error) => setError(cause.message),
  });

  const save = (tag: AthleteTag) => {
    const draft = drafts[tag.id] ?? { name: tag.name, color: tag.color };
    try {
      const { name } = normalizeAthleteTagName(draft.name);
      if (Array.from(name).length < 1 || Array.from(name).length > 40) throw new Error('Tên tag phải có từ 1 đến 40 ký tự');
      setError(null);
      update.mutate({ tag_id: tag.id, name, color: draft.color });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Tên tag không hợp lệ');
    }
  };

  const hide = async (tag: AthleteTag) => {
    if (!(await confirm({ message: `Ẩn tag “${tag.name}”? Tag vẫn giữ trong lịch sử đánh giá cũ.`, danger: true, confirmLabel: 'Ẩn tag' }))) return;
    archive.mutate(tag.id);
  };

  return (
    <Modal open={open} onClose={onClose} title="Quản lý tag đánh giá" wide>
      <div className="space-y-4">
        <Input
          aria-label="Tìm tag theo tên"
          placeholder="Tìm tag theo tên"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          disabled={tagsQuery.isLoading}
        />
        {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
        {tagsQuery.isLoading ? <Spinner /> : tagsQuery.isError ? (
          <div className="space-y-2 py-6 text-center text-sm text-red-600">
            <p>{tagsQuery.error instanceof Error ? tagsQuery.error.message : 'Không tải được danh sách tag.'}</p>
            <Button size="sm" onClick={() => tagsQuery.refetch()}>Thử lại</Button>
          </div>
        ) : visibleTags.length === 0 ? (
          <p className="py-8 text-center text-sm text-[var(--text-muted)]">{search ? 'Không tìm thấy tag.' : 'Chưa có tag đang hoạt động.'}</p>
        ) : (
          <div className="space-y-2">
            {visibleTags.map((tag) => {
              const draft = drafts[tag.id] ?? { name: tag.name, color: tag.color };
              const busy = update.isPending || archive.isPending;
              return (
                <div key={tag.id} className="rounded-lg border border-[var(--border)] p-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Input
                      aria-label={`Tên tag ${tag.name}`}
                      value={draft.name}
                      disabled={busy}
                      onChange={(event) => setDrafts((current) => ({ ...current, [tag.id]: { ...draft, name: event.target.value } }))}
                    />
                    <div className="relative shrink-0">
                      <Button
                        id={`athlete-tag-color-${tag.id}`}
                        type="button"
                        size="sm"
                        className={cn('min-w-28 justify-center', COLOR_CLASSES[draft.color])}
                        aria-label={`Đổi màu tag ${tag.name}`}
                        aria-expanded={openColor === tag.id}
                        onClick={() => setOpenColor((current) => current === tag.id ? null : tag.id)}
                        disabled={busy}
                      >
                        {COLOR_LABELS[draft.color]}
                      </Button>
                      {openColor === tag.id && (
                        <div role="dialog" aria-label={`Chọn màu cho tag ${tag.name}`} className="absolute right-0 top-full z-10 mt-1 grid w-48 grid-cols-2 gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] p-2 shadow-lg">
                          {ATHLETE_TAG_COLORS.map((color) => (
                            <button
                              key={color}
                              ref={color === ATHLETE_TAG_COLORS[0] ? firstColorRef : undefined}
                              type="button"
                              className={cn('rounded px-2 py-1.5 text-left text-xs font-semibold ring-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]', COLOR_CLASSES[color])}
                              aria-label={`${COLOR_LABELS[color]} cho tag ${tag.name}`}
                              onClick={() => { setDrafts((current) => ({ ...current, [tag.id]: { ...draft, color } })); setOpenColor(null); }}
                            >
                              {COLOR_LABELS[color]}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 gap-2 sm:ml-auto">
                      <Button size="sm" variant="primary" onClick={() => save(tag)} disabled={busy}>Lưu</Button>
                      <Button size="sm" variant="danger" onClick={() => void hide(tag)} disabled={busy} aria-label={`Ẩn tag ${tag.name}`}>Ẩn</Button>
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">Đã dùng {tag.usage_count} lần{tag.last_used_at ? ` · gần nhất ${tag.last_used_at}` : ''}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
