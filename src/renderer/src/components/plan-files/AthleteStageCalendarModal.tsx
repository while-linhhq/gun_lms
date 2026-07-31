import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ipc } from '@/lib/ipc';
import type {
  AthleteAmmoSchedule,
  AthleteLessonSchedule,
  PlanBoardAthlete,
  PlanBoardStage,
  ResourceRow,
  TrainingPlanRow,
} from '@/lib/types';
import { Badge, Button, EmptyState, Input, Label, Modal, Select, Spinner, Textarea } from '@/components/ui';

type CalendarData = {
  stage: PlanBoardStage & { year: number };
  athlete: PlanBoardAthlete & { status?: string | null };
  plans: AthleteLessonSchedule[];
  ammoPlans: AthleteAmmoSchedule[];
  availablePlans: Array<TrainingPlanRow & { tags?: string | null }>;
  ammoResources: Array<Pick<ResourceRow, 'id' | 'name' | 'unit' | 'current_qty'>>;
};

type Draft =
  | { kind: 'lesson'; planId: number; start: string; end: string; duration: string; id?: number }
  | { kind: 'ammo'; resourceId: number; quantity: string; start: string; end: string; duration: string; note: string; id?: number }
  | null;

type TimelineItem = {
  key: string;
  kind: 'lesson' | 'ammo';
  id: number;
  start: string;
  end: string;
  label: string;
  source: AthleteLessonSchedule | AthleteAmmoSchedule;
};

type PointerAction = {
  item: TimelineItem;
  mode: 'move' | 'left' | 'right';
  anchorDate: string;
  previewStart: string;
  previewEnd: string;
};

const dayMs = 86400000;
const parseDate = (value: string) => new Date(`${value}T00:00:00Z`);
const formatDate = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (value: string, amount: number) => {
  const date = parseDate(value);
  date.setUTCDate(date.getUTCDate() + amount);
  return formatDate(date);
};
const dateLabel = (value: string) => `${value.slice(8, 10)}/${value.slice(5, 7)}`;
const dateDiff = (start: string, end: string) => Math.round((parseDate(end).getTime() - parseDate(start).getTime()) / dayMs);
const clamp = (value: string, min: string, max: string) => value < min ? min : value > max ? max : value;
const rangeDates = (start: string, end: string) => Array.from({ length: dateDiff(start, end) + 1 }, (_, index) => addDays(start, index));
const weekday = (value: string) => ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][parseDate(value).getUTCDay()];

function splitWeeks(dates: string[]) {
  return Array.from({ length: Math.ceil(dates.length / 7) }, (_, index) => dates.slice(index * 7, index * 7 + 7));
}

function assignSegments(items: TimelineItem[], week: string[]) {
  if (!week.length) return [];
  const weekStart = week[0];
  const weekEnd = week[week.length - 1];
  const segments = items
    .filter((item) => item.start <= weekEnd && item.end >= weekStart)
    .map((item) => ({
      item,
      start: item.start < weekStart ? weekStart : item.start,
      end: item.end > weekEnd ? weekEnd : item.end,
      lane: 0,
    }))
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  const laneEnds: string[] = [];
  for (const segment of segments) {
    let lane = laneEnds.findIndex((end) => end < segment.start);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = segment.end;
    segment.lane = lane;
  }
  return segments;
}

export function AthleteStageCalendarModal({
  stage,
  athlete,
  open,
  onClose,
  onOpenPlan,
}: {
  stage: PlanBoardStage;
  athlete: PlanBoardAthlete;
  open: boolean;
  onClose: () => void;
  onOpenPlan?: (planId: number) => void;
}) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [pointer, setPointer] = useState<PointerAction | null>(null);
  const pointerRef = useRef<PointerAction | null>(null);
  const calendarKey = ['planStageAthleteCalendar', 'get', stage.id, athlete.id];
  const { data, isLoading, isError, error: queryError } = useQuery({
    queryKey: calendarKey,
    queryFn: () => ipc<CalendarData>('planStageAthleteCalendar:get', stage.id, athlete.id),
    enabled: open,
  });

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: calendarKey });
    void qc.invalidateQueries({ queryKey: ['planBoard'] });
  };
  const mutationOptions = {
    onSuccess: () => { setDraft(null); setError(''); invalidate(); },
    onError: (value: Error) => { setError(value.message); invalidate(); },
  };
  const createLesson = useMutation({
    mutationFn: (value: Extract<Draft, { kind: 'lesson' }>) => ipc('planStageAthletePlans:create', stage.id, athlete.id, value.planId, value.start, Number(value.duration)),
    ...mutationOptions,
  });
  const updateLesson = useMutation({
    mutationFn: (value: { id: number; start: string; end: string }) => ipc('planStageAthletePlans:updateRange', value.id, value.start, value.end),
    ...mutationOptions,
  });
  const deleteLesson = useMutation({ mutationFn: (id: number) => ipc('planStageAthletePlans:delete', id), ...mutationOptions });
  const createAmmo = useMutation({
    mutationFn: (value: Extract<Draft, { kind: 'ammo' }>) => ipc('planStageAthleteAmmo:create', stage.id, athlete.id, value.resourceId, Number(value.quantity), value.start, Number(value.duration), value.note),
    ...mutationOptions,
  });
  const updateAmmo = useMutation({
    mutationFn: (value: Extract<Draft, { kind: 'ammo' }>) => ipc('planStageAthleteAmmo:update', value.id, value.resourceId, Number(value.quantity), value.start, value.end, value.note),
    ...mutationOptions,
  });
  const deleteAmmo = useMutation({ mutationFn: (id: number) => ipc('planStageAthleteAmmo:delete', id), ...mutationOptions });

  const dates = useMemo(() => data?.stage.start_date && data.stage.end_date ? rangeDates(data.stage.start_date, data.stage.end_date) : [], [data?.stage.start_date, data?.stage.end_date]);
  const weeks = useMemo(() => splitWeeks(dates), [dates]);
  const filteredPlans = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (data?.availablePlans ?? []).filter((plan) => !needle || plan.title.toLowerCase().includes(needle));
  }, [data?.availablePlans, query]);
  const items = useMemo<TimelineItem[]>(() => {
    if (!data) return [];
    const lessonItems = data.plans.map((item) => ({ key: `lesson:${item.id}`, kind: 'lesson' as const, id: item.id, start: item.start_date, end: item.end_date, label: item.title, source: item }));
    const ammoItems = data.ammoPlans.map((item) => ({ key: `ammo:${item.id}`, kind: 'ammo' as const, id: item.id, start: item.start_date, end: item.end_date, label: `${item.resource_name} · ${item.quantity} viên`, source: item }));
    return [...lessonItems, ...ammoItems].map((item) => pointer?.item.key === item.key ? { ...item, start: pointer.previewStart, end: pointer.previewEnd } : item);
  }, [data, pointer]);

  const startPointer = (event: React.PointerEvent, item: TimelineItem, mode: PointerAction['mode']) => {
    const cell = (event.currentTarget.closest('[data-date]') as HTMLElement | null)?.dataset.date ?? item.start;
    const action = { item, mode, anchorDate: cell, previewStart: item.start, previewEnd: item.end };
    pointerRef.current = action;
    setPointer(action);
    setError('');
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
  };

  useEffect(() => {
    if (!pointer || !data?.stage.start_date || !data.stage.end_date) return;
    const stageStart = data.stage.start_date;
    const stageEnd = data.stage.end_date;
    const onMove = (event: PointerEvent) => {
      const action = pointerRef.current;
      if (!action) return;
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-date]');
      const date = target?.dataset.date;
      if (!date) return;
      let start = action.item.start;
      let end = action.item.end;
      if (action.mode === 'move') {
        const offset = dateDiff(action.anchorDate, date);
        const duration = dateDiff(action.item.start, action.item.end);
        start = addDays(action.item.start, offset);
        end = addDays(start, duration);
        if (start < stageStart) { start = stageStart; end = addDays(stageStart, duration); }
        if (end > stageEnd) { end = stageEnd; start = addDays(stageEnd, -duration); }
      } else if (action.mode === 'left') {
        start = clamp(date, stageStart, action.item.end);
      } else {
        end = clamp(date, action.item.start, stageEnd);
      }
      const next = { ...action, previewStart: start, previewEnd: end };
      pointerRef.current = next;
      setPointer(next);
    };
    const onUp = () => {
      const action = pointerRef.current;
      pointerRef.current = null;
      setPointer(null);
      if (!action || (action.previewStart === action.item.start && action.previewEnd === action.item.end)) return;
      if (action.item.kind === 'lesson') {
        updateLesson.mutate({ id: action.item.id, start: action.previewStart, end: action.previewEnd });
      } else {
        const item = action.item.source as AthleteAmmoSchedule;
        updateAmmo.mutate({ kind: 'ammo', id: item.id, resourceId: item.resource_id, quantity: String(item.quantity), start: action.previewStart, end: action.previewEnd, duration: String(dateDiff(action.previewStart, action.previewEnd) + 1), note: item.note ?? '' });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp, { once: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [pointer, data?.stage.start_date, data?.stage.end_date]);

  const handleDrop = (event: React.DragEvent<HTMLDivElement>, date: string) => {
    event.preventDefault();
    try {
      const payload = JSON.parse(event.dataTransfer.getData('application/json')) as { kind: 'lesson' | 'ammo'; id: number };
      setError('');
      if (payload.kind === 'lesson') setDraft({ kind: 'lesson', planId: payload.id, start: date, end: date, duration: '1' });
      else setDraft({ kind: 'ammo', resourceId: payload.id, quantity: '1', start: date, end: date, duration: '1', note: '' });
    } catch {
      setError('Dữ liệu kéo thả không hợp lệ');
    }
  };

  const editItem = (item: TimelineItem) => {
    if (item.kind === 'lesson') {
      const plan = item.source as AthleteLessonSchedule;
      setDraft({ kind: 'lesson', id: plan.id, planId: plan.plan_id, start: plan.start_date, end: plan.end_date, duration: String(dateDiff(plan.start_date, plan.end_date) + 1) });
    } else {
      const ammo = item.source as AthleteAmmoSchedule;
      setDraft({ kind: 'ammo', id: ammo.id, resourceId: ammo.resource_id, quantity: String(ammo.quantity), start: ammo.start_date, end: ammo.end_date, duration: String(dateDiff(ammo.start_date, ammo.end_date) + 1), note: ammo.note ?? '' });
    }
  };

  const saveDraft = async () => {
    if (!draft || !data?.stage.start_date || !data.stage.end_date) return;
    const duration = Number(draft.duration);
    if (!draft.id) {
      if (!Number.isInteger(duration) || duration <= 0) { setError('Số ngày phải là số nguyên dương'); return; }
      const end = addDays(draft.start, duration - 1);
      if (draft.start < data.stage.start_date || end > data.stage.end_date) { setError('Khoảng áp dụng vượt giai đoạn'); return; }
      if (draft.kind === 'lesson') await createLesson.mutateAsync({ ...draft, end });
      else await createAmmo.mutateAsync({ ...draft, end });
      return;
    }
    if (draft.start > draft.end) { setError('Khoảng ngày không hợp lệ'); return; }
    if (draft.kind === 'lesson') await updateLesson.mutateAsync({ id: draft.id, start: draft.start, end: draft.end });
    else await updateAmmo.mutateAsync(draft);
  };

  const busy = createLesson.isPending || updateLesson.isPending || deleteLesson.isPending || createAmmo.isPending || updateAmmo.isPending || deleteAmmo.isPending;

  return (
    <Modal open={open} onClose={onClose} title={`${athlete.full_name} · ${stage.name}`} xl2>
      {!stage.start_date || !stage.end_date ? (
        <EmptyState title="Giai đoạn chưa có ngày" hint="Bổ sung ngày bắt đầu và kết thúc trước khi mở calendar." />
      ) : isLoading ? <Spinner /> : isError || !data ? (
        <EmptyState title="Không tải được calendar" hint={(queryError as Error)?.message ?? 'Kiểm tra kết nối backend rồi thử lại.'} />
      ) : (
        <div className="grid min-h-[70vh] grid-cols-[220px_minmax(0,1fr)] gap-4">
          <aside className="space-y-3 border-r border-[var(--border)] pr-3">
            <div>
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Giai đoạn</div>
              <div className="text-sm font-semibold">{dateLabel(data.stage.start_date!)}–{dateLabel(data.stage.end_date!)} · {data.stage.week_count ?? weeks.length} tuần</div>
            </div>
            <div><Label>Tìm giáo án</Label><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tên giáo án…" /></div>
            <div className="max-h-52 space-y-1 overflow-y-auto">
              {filteredPlans.map((plan) => (
                <div key={plan.id} draggable onDragStart={(event) => event.dataTransfer.setData('application/json', JSON.stringify({ kind: 'lesson', id: plan.id }))} className="cursor-grab rounded border border-[var(--border)] bg-blue-50 px-2 py-1.5 text-xs hover:bg-blue-100">
                  <div className="font-medium">{plan.title}</div><div className="text-[10px] text-[var(--text-muted)]">Kéo vào ngày để thêm</div>
                </div>
              ))}
            </div>
            <div>
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Kế hoạch đạn</div>
              <div className="max-h-52 space-y-1 overflow-y-auto">
                {data.ammoResources.map((resource) => (
                  <div key={resource.id} draggable onDragStart={(event) => event.dataTransfer.setData('application/json', JSON.stringify({ kind: 'ammo', id: resource.id }))} className="cursor-grab rounded border border-orange-200 bg-orange-50 px-2 py-1.5 text-xs hover:bg-orange-100">
                    {resource.name} {resource.unit ? `· ${resource.unit}` : ''}<div className="text-[10px] text-[var(--text-muted)]">Kéo vào ngày để lập kế hoạch</div>
                  </div>
                ))}
              </div>
            </div>
            {error && <p className="text-xs text-red-600">{error}</p>}
          </aside>
          <div className="min-w-0 overflow-auto pb-3">
            <div className="min-w-[700px] space-y-3">
              {weeks.map((week, weekIndex) => {
                const segments = assignSegments(items, week);
                const laneCount = Math.max(1, ...segments.map((segment) => segment.lane + 1));
                const height = 48 + laneCount * 34;
                return (
                  <div key={week[0]} className="relative overflow-hidden rounded border border-[var(--border)]" style={{ minHeight: height }}>
                    <div className="absolute inset-0 grid grid-cols-7 bg-[var(--border)] gap-px">
                      {Array.from({ length: 7 }, (_, index) => {
                        const date = week[index];
                        return <div key={date ?? `empty-${index}`} data-date={date} onDragOver={date ? (event) => event.preventDefault() : undefined} onDrop={date ? (event) => handleDrop(event, date) : undefined} className={`bg-[var(--surface)] px-2 py-1 ${date ? 'hover:bg-[var(--bg-subtle)]' : 'opacity-40'}`}>
                          {date && <div className="text-[10px] font-semibold text-[var(--text-muted)]">{weekday(date)} · {dateLabel(date)}</div>}
                        </div>;
                      })}
                    </div>
                    <div className="pointer-events-none absolute inset-x-0 top-8 grid grid-cols-7 gap-x-px">
                      {segments.map((segment) => {
                        const startColumn = dateDiff(week[0], segment.start) + 1;
                        const endColumn = dateDiff(week[0], segment.end) + 2;
                        const continuesLeft = segment.item.start < segment.start;
                        const continuesRight = segment.item.end > segment.end;
                        return (
                          <div key={`${segment.item.key}:${weekIndex}`} data-date={segment.start} className={`pointer-events-auto relative mx-0.5 flex h-7 select-none items-center gap-1 overflow-hidden px-2 text-[10px] font-semibold text-white shadow-sm ${segment.item.kind === 'lesson' ? 'bg-blue-600' : 'bg-orange-500'} ${continuesLeft ? 'rounded-l-none' : 'rounded-l'} ${continuesRight ? 'rounded-r-none' : 'rounded-r'}`} style={{ gridColumn: `${startColumn} / ${endColumn}`, gridRow: segment.lane + 1 }} title={`${segment.item.label} · ${segment.item.start}–${segment.item.end}`} onPointerDown={(event) => startPointer(event, segment.item, 'move')} onDoubleClick={() => editItem(segment.item)}>
                            {!continuesLeft && <button type="button" aria-label="Đổi ngày bắt đầu" className="absolute inset-y-0 left-0 w-2 cursor-ew-resize bg-black/10" onPointerDown={(event) => startPointer(event, segment.item, 'left')} />}
                            <span className="truncate">{segment.item.label}</span>
                            {!continuesRight && <button type="button" aria-label="Đổi ngày kết thúc" className="absolute inset-y-0 right-0 w-2 cursor-ew-resize bg-black/10" onPointerDown={(event) => startPointer(event, segment.item, 'right')} />}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            {draft && <DraftForm draft={draft} setDraft={setDraft} data={data} busy={busy} onSave={() => { void saveDraft(); }} onDelete={draft.id ? () => { if (draft.kind === 'lesson') deleteLesson.mutate(draft.id!); else deleteAmmo.mutate(draft.id!); } : undefined} onOpenPlan={draft.kind === 'lesson' ? () => onOpenPlan?.(draft.planId) : undefined} onCancel={() => { setDraft(null); setError(''); }} />}
          </div>
        </div>
      )}
    </Modal>
  );
}

function DraftForm({ draft, setDraft, data, busy, onSave, onDelete, onOpenPlan, onCancel }: { draft: Exclude<Draft, null>; setDraft: (draft: Draft) => void; data: CalendarData; busy: boolean; onSave: () => void; onDelete?: () => void; onOpenPlan?: () => void; onCancel: () => void }) {
  const update = (patch: Partial<Exclude<Draft, null>>) => setDraft({ ...draft, ...patch } as Draft);
  return <div className="sticky bottom-0 z-10 mt-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 shadow-lg">
    <div className="mb-2 flex items-center justify-between"><Badge color={draft.kind === 'lesson' ? 'blue' : 'gold'}>{draft.kind === 'lesson' ? 'Giáo án' : 'Kế hoạch đạn'}</Badge><button type="button" className="text-xs text-[var(--text-muted)]" onClick={onCancel}>Đóng</button></div>
    {draft.kind === 'lesson' ? <div className="grid gap-2 sm:grid-cols-3">
      <div className="sm:col-span-3"><Label>Giáo án</Label><Select value={draft.planId} disabled={!!draft.id} onChange={(event) => update({ planId: Number(event.target.value) })}>{data.availablePlans.map((plan) => <option key={plan.id} value={plan.id}>{plan.title}</option>)}</Select></div>
      <div><Label>Ngày bắt đầu</Label><Input type="date" min={data.stage.start_date!} max={data.stage.end_date!} value={draft.start} onChange={(event) => update({ start: event.target.value })} /></div>
      {draft.id ? <div><Label>Ngày kết thúc</Label><Input type="date" min={data.stage.start_date!} max={data.stage.end_date!} value={draft.end} onChange={(event) => update({ end: event.target.value })} /></div> : <div><Label>Số ngày áp dụng</Label><Input type="number" min={1} step={1} value={draft.duration} onChange={(event) => update({ duration: event.target.value })} /></div>}
    </div> : <div className="grid gap-2 sm:grid-cols-4">
      <div className="sm:col-span-2"><Label>Loại đạn</Label><Select value={draft.resourceId} onChange={(event) => update({ resourceId: Number(event.target.value) })}>{data.ammoResources.map((resource) => <option key={resource.id} value={resource.id}>{resource.name}</option>)}</Select></div>
      <div><Label>Tổng số lượng</Label><Input type="number" min={1} step={1} value={draft.quantity} onChange={(event) => update({ quantity: event.target.value })} /></div>
      <div><Label>Ngày bắt đầu</Label><Input type="date" min={data.stage.start_date!} max={data.stage.end_date!} value={draft.start} onChange={(event) => update({ start: event.target.value })} /></div>
      {draft.id ? <div><Label>Ngày kết thúc</Label><Input type="date" min={data.stage.start_date!} max={data.stage.end_date!} value={draft.end} onChange={(event) => update({ end: event.target.value })} /></div> : <div><Label>Số ngày áp dụng</Label><Input type="number" min={1} step={1} value={draft.duration} onChange={(event) => update({ duration: event.target.value })} /></div>}
      <div className="sm:col-span-4"><Label>Ghi chú</Label><Textarea rows={2} value={draft.note} onChange={(event) => update({ note: event.target.value })} /></div>
    </div>}
    <div className="mt-3 flex items-center justify-between gap-2"><div className="flex gap-2">{onDelete && <Button variant="danger" disabled={busy} onClick={onDelete}>Xóa</Button>}{onOpenPlan && <Button onClick={onOpenPlan}>Xem giáo án</Button>}</div><div className="flex gap-2"><Button onClick={onCancel}>Hủy</Button><Button variant="primary" disabled={busy} onClick={onSave}>Lưu</Button></div></div>
  </div>;
}
