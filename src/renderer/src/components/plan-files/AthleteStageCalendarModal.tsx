import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Copy, Plus } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { invalidateEntityDomain } from '@/lib/query-invalidation';
import { parseWeekdays, formatShortDate } from '@shared/date-utils';
import type {
  AthleteAmmoSchedule,
  AthleteLessonSchedule,
  AthleteTargetResult,
  AmmoPlanTemplate,
  PlanBoardAthlete,
  PlanBoardStage,
  ResourceRow,
  TrainingPlanRow,
} from '@/lib/types';
import { useAppDialog } from '@/lib/app-dialog';
import { Button, EmptyState, Input, Modal, Select, Spinner } from '@/components/ui';
import { getSimulatedTarget } from '@shared/selection-scoring/simulated-targets';
import { usePickerTargets } from '@/lib/sim-target-assignment';
import { parseConfirmPhotos, stringifyConfirmPhotos } from '@/lib/session-photos';
import { AmmoPlanTemplateEditorModal } from './AmmoPlanTemplateEditorModal';
import { CopyCalendarModal } from './CopyCalendarModal';
import { ScheduleItemDetailModal, type ScheduleDraft } from './ScheduleItemDetailModal';
import { TargetDayGridModal } from './TargetDayGridModal';
import {
  DEFAULT_END_TIME,
  DEFAULT_START_TIME,
  parseDragPayload,
  setDragPayload,
} from './calendar-time';
import {
  DayCalendarView,
  MonthCalendarView,
  WeekCalendarView,
  shiftAnchor,
  type CalendarViewItem,
} from './StageCalendarViews';

type CalendarData = {
  stage: PlanBoardStage & { year: number; year_id: number };
  athlete: PlanBoardAthlete & { status?: string | null };
  plans: AthleteLessonSchedule[];
  ammoSchedules: AthleteAmmoSchedule[];
  targetResults: AthleteTargetResult[];
  availablePlans: Array<TrainingPlanRow & { tags?: string | null }>;
  ammoTemplates: AmmoPlanTemplate[];
  ammoResources: ResourceRow[];
  peerAthletes: Array<{ id: number; full_name: string; athlete_code: string | null; avatar_path: string | null }>;
};

type ViewMode = 'week' | 'month' | 'day';

type Draft = ScheduleDraft | null;

const dayMs = 86400000;
const parseDate = (value: string) => new Date(`${value}T00:00:00Z`);
const formatDate = (date: Date) => date.toISOString().slice(0, 10);
const rangeDates = (start: string, end: string) =>
  Array.from({ length: Math.round((parseDate(end).getTime() - parseDate(start).getTime()) / dayMs) + 1 }, (_, i) => {
    const d = parseDate(start);
    d.setUTCDate(d.getUTCDate() + i);
    return formatDate(d);
  });
const dateLabel = (value: string) => `${value.slice(8, 10)}/${value.slice(5, 7)}`;
const todayIso = () => formatDate(new Date());

function scheduleBarLabel(schedule: AthleteAmmoSchedule) {
  const qty = schedule.lines.reduce((sum, line) => sum + line.quantity, 0);
  return `${schedule.name} · ${qty} viên`;
}

function templateTotalQty(template: AmmoPlanTemplate) {
  return template.lines.reduce((sum, line) => sum + line.quantity, 0);
}

function draftDefaults(date: string) {
  return { start: date, end: date, startTime: DEFAULT_START_TIME, endTime: DEFAULT_END_TIME, weekdays: [] };
}

export function AthleteStageCalendarModal({
  stage,
  athlete,
  open,
  onClose,
  onOpenPlan,
  onAthleteChange,
}: {
  stage: PlanBoardStage;
  athlete: PlanBoardAthlete;
  open: boolean;
  onClose: () => void;
  onOpenPlan?: (planId: number) => void;
  /** Đổi VĐV trong modal mà không đóng lịch (D7). */
  onAthleteChange?: (athlete: PlanBoardAthlete) => void;
}) {
  const qc = useQueryClient();
  const { confirm } = useAppDialog();
  const [draft, setDraft] = useState<Draft>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [viewAnchor, setViewAnchor] = useState('');
  const [sidebarPanel, setSidebarPanel] = useState<'lessons' | 'ammo' | 'target'>('lessons');
  const [templateEditorOpen, setTemplateEditorOpen] = useState(false);
  const [showLessons, setShowLessons] = useState(true);
  const [showAmmo, setShowAmmo] = useState(true);
  const [showTargets, setShowTargets] = useState(true);
  const [filterLessonId, setFilterLessonId] = useState(0);
  const [filterAmmoTemplateId, setFilterAmmoTemplateId] = useState(0);
  const [copyOpen, setCopyOpen] = useState(false);
  const [gridDate, setGridDate] = useState<string | null>(null);
  const pickerTargets = usePickerTargets();
  const calendarKey = ['planStageAthleteCalendar', 'get', stage.id, athlete.id];

  const rosterAthletes = useMemo(() => {
    const fromStage = stage.athletes ?? [];
    if (fromStage.some((a) => a.id === athlete.id)) return fromStage;
    return [athlete, ...fromStage.filter((a) => a.id !== athlete.id)];
  }, [stage.athletes, athlete]);

  const { data, isLoading, isError, error: queryError } = useQuery({
    queryKey: calendarKey,
    queryFn: () => ipc<CalendarData>('planStageAthleteCalendar:get', stage.id, athlete.id),
    enabled: open && stage.id > 0 && athlete.id > 0,
  });

  // Prefer loaded calendar meta; fall back to board stage so we don't flash
  // "chưa có ngày" while IPC is in flight (noticeable in packaged Electron).
  const stageStart = data?.stage.start_date ?? stage.start_date ?? '';
  const stageEnd = data?.stage.end_date ?? stage.end_date ?? '';
  const today = todayIso();
  const canShowToday = !!stageStart && !!stageEnd && today >= stageStart && today <= stageEnd;

  useEffect(() => {
    if (!open || !stageStart) return;
    setViewAnchor(canShowToday ? today : stageStart);
    setViewMode('month');
  }, [open, stageStart, canShowToday, today]);

  const stageDates = useMemo(
    () => (stageStart && stageEnd ? rangeDates(stageStart, stageEnd) : []),
    [stageStart, stageEnd],
  );

  const invalidate = () => {
    invalidateEntityDomain(qc, 'planStageAthleteCalendar');
  };

  const mutationOptions = {
    onSuccess: () => { setDraft(null); setError(''); invalidate(); },
    onError: (value: Error) => { setError(value.message); invalidate(); },
  };

  const createLesson = useMutation({
    mutationFn: (value: Extract<Draft, { kind: 'lesson' }>) =>
      ipc('planStageAthletePlans:create', stage.id, athlete.id, value.planId, value.start, value.end, value.startTime, value.endTime, value.weekdays),
    ...mutationOptions,
  });
  const updateLesson = useMutation({
    mutationFn: (value: Extract<Draft, { kind: 'lesson' }>) =>
      ipc('planStageAthletePlans:updateRange', value.id!, value.start, value.end, value.startTime, value.endTime, value.weekdays),
    ...mutationOptions,
  });
  const deleteLesson = useMutation({
    mutationFn: (id: number) => ipc('planStageAthletePlans:delete', id),
    ...mutationOptions,
  });
  const createAmmo = useMutation({
    mutationFn: (value: Extract<Draft, { kind: 'ammo' }>) =>
      ipc('planStageAthleteAmmoSchedules:create', stage.id, athlete.id, {
        template_id: value.templateId,
        name: value.name,
        start_date: value.start,
        end_date: value.end,
        start_time: value.startTime,
        end_time: value.endTime,
        note: value.note,
        weekdays: value.weekdays,
        lines: value.lines.map((l) => ({ resource_id: l.resource_id, quantity: Number(l.quantity) })),
      }),
    ...mutationOptions,
  });
  const updateAmmo = useMutation({
    mutationFn: (value: Extract<Draft, { kind: 'ammo' }>) =>
      ipc('planStageAthleteAmmoSchedules:update', value.id!, {
        name: value.name,
        start_date: value.start,
        end_date: value.end,
        start_time: value.startTime,
        end_time: value.endTime,
        note: value.note,
        weekdays: value.weekdays,
        lines: value.lines.map((l) => ({ resource_id: l.resource_id, quantity: Number(l.quantity) })),
      }),
    ...mutationOptions,
  });
  const deleteAmmo = useMutation({
    mutationFn: (id: number) => ipc('planStageAthleteAmmoSchedules:delete', id),
    ...mutationOptions,
  });
  const createTarget = useMutation({
    mutationFn: (value: Extract<Draft, { kind: 'target' }>) =>
      ipc('planStageAthleteTargetResult:create', stage.id, athlete.id, {
        target_date: value.targetDate,
        target_id: value.targetId,
        shots: value.shots,
        notes: value.notes,
        photo_path: stringifyConfirmPhotos(value.photos ?? []),
      }),
    ...mutationOptions,
  });
  const updateTarget = useMutation({
    mutationFn: (value: Extract<Draft, { kind: 'target' }>) =>
      ipc('planStageAthleteTargetResult:update', value.id!, {
        target_id: value.targetId,
        shots: value.shots,
        notes: value.notes,
        photo_path: stringifyConfirmPhotos(value.photos ?? []),
      }),
    ...mutationOptions,
  });
  const deleteTarget = useMutation({
    mutationFn: (id: number) => ipc('planStageAthleteTargetResult:delete', id),
    ...mutationOptions,
  });

  const filteredPlans = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (data?.availablePlans ?? []).filter((plan) => !needle || plan.title.toLowerCase().includes(needle));
  }, [data?.availablePlans, query]);

  const items = useMemo<CalendarViewItem[]>(() => {
    if (!data) return [];
    const lessonItems = data.plans.map((item) => ({
      key: `lesson:${item.id}`,
      kind: 'lesson' as const,
      id: item.id,
      start: item.start_date,
      end: item.end_date,
      startTime: item.start_time ?? DEFAULT_START_TIME,
      endTime: item.end_time ?? DEFAULT_END_TIME,
      label: item.title,
      weekdays: item.weekdays ? parseWeekdays(item.weekdays) : null,
    }));
    const ammoItems = data.ammoSchedules.map((item) => ({
      key: `ammo:${item.id}`,
      kind: 'ammo' as const,
      id: item.id,
      start: item.start_date,
      end: item.end_date,
      startTime: item.start_time ?? DEFAULT_START_TIME,
      endTime: item.end_time ?? DEFAULT_END_TIME,
      label: scheduleBarLabel(item),
      weekdays: item.weekdays ? parseWeekdays(item.weekdays) : null,
    }));
    const targetItems = Array.from(
      new Map(
        data.targetResults.slice().sort((a, b) => (a.target_date < b.target_date ? -1 : 1))
          .map((item) => [item.target_date, item]),
      ).entries(),
    ).map(([date]) => {
      const day = data.targetResults.filter((t) => t.target_date === date);
      const total = day.reduce((s, t) => s + t.total_score, 0);
      const photoCount = day.reduce((n, t) => n + parseConfirmPhotos(t.photo_path).length, 0);
      return {
        key: `target:${date}`,
        kind: 'target' as const,
        id: day[0].id,
        start: date,
        end: date,
        startTime: DEFAULT_START_TIME,
        endTime: DEFAULT_END_TIME,
        label: photoCount > 0
          ? `Bia đạn · ${Number(total.toFixed(1))} · ${day.length} bia · ${photoCount} ảnh`
          : `Bia đạn · ${Number(total.toFixed(1))} · ${day.length} bia`,
        weekdays: null,
      };
    });
    return [...lessonItems, ...ammoItems, ...targetItems];
  }, [data]);

  const visibleItems = useMemo(() => items.filter((item) => {
    if (item.kind === 'lesson') {
      if (!showLessons) return false;
      if (filterLessonId) return data?.plans.find((p) => p.id === item.id)?.plan_id === filterLessonId;
      return true;
    }
    if (item.kind === 'ammo') {
      if (!showAmmo) return false;
      if (filterAmmoTemplateId) return data?.ammoSchedules.find((s) => s.id === item.id)?.template_id === filterAmmoTemplateId;
      return true;
    }
    return showTargets;
  }), [items, showLessons, showAmmo, showTargets, filterLessonId, filterAmmoTemplateId, data]);

  const handleDrop = (date: string) => {
    if (!date || date < stageStart || date > stageEnd) return;
    setError('');
    const raw = window.__lastDragPayload ?? '';
    const payload = parseDragPayload(raw);
    if (!payload) { setError('Dữ liệu kéo thả không hợp lệ'); return; }
    const defaults = draftDefaults(date);
    if (payload.kind === 'lesson') {
      setDraft({ kind: 'lesson', planId: payload.id, ...defaults });
    } else if (payload.kind === 'ammo') {
      const template = data?.ammoTemplates.find((t) => t.id === payload.id);
      if (!template) { setError('Không tìm thấy mẫu kế hoạch đạn'); return; }
      setDraft({
        kind: 'ammo',
        templateId: template.id,
        name: template.name,
        lines: template.lines.map((l) => ({ resource_id: l.resource_id, quantity: String(l.quantity) })),
        note: '',
        ...defaults,
      });
    } else {
      const target = getSimulatedTarget(String(payload.id));
      if (!target) { setError('Không tìm thấy loại bia'); return; }
      setDraft({ kind: 'target', targetDate: date, targetId: target.id, shots: [], notes: '', photos: [] });
    }
  };

  const editItem = (item: CalendarViewItem) => {
    if (item.kind === 'lesson') {
      const plan = data?.plans.find((p) => p.id === item.id);
      if (!plan) return;
      setDraft({
        kind: 'lesson',
        id: plan.id,
        planId: plan.plan_id,
        start: plan.start_date,
        end: plan.end_date,
        startTime: plan.start_time ?? DEFAULT_START_TIME,
        endTime: plan.end_time ?? DEFAULT_END_TIME,
        weekdays: plan.weekdays ? parseWeekdays(plan.weekdays) ?? [] : [],
      });
    } else if (item.kind === 'ammo') {
      const ammo = data?.ammoSchedules.find((s) => s.id === item.id);
      if (!ammo) return;
      setDraft({
        kind: 'ammo',
        id: ammo.id,
        templateId: ammo.template_id ?? 0,
        name: ammo.name,
        lines: ammo.lines.map((l) => ({ resource_id: l.resource_id, quantity: String(l.quantity) })),
        start: ammo.start_date,
        end: ammo.end_date,
        startTime: ammo.start_time ?? DEFAULT_START_TIME,
        endTime: ammo.end_time ?? DEFAULT_END_TIME,
        note: ammo.note ?? '',
        weekdays: ammo.weekdays ? parseWeekdays(ammo.weekdays) ?? [] : [],
      });
    } else {
      // Bia đạn: gộp theo ngày — mở grid tất cả bia của ngày đó.
      setGridDate(item.start);
    }
  };

  const handleResize = (item: CalendarViewItem, patch: { endTime?: string; endDate?: string }) => {
    if (item.kind === 'target') return;
    const end = patch.endDate ?? item.end;
    const endTime = patch.endTime ?? item.endTime;
    if (item.kind === 'lesson') {
      const plan = data?.plans.find((p) => p.id === item.id);
      if (!plan) return;
      updateLesson.mutate({
        kind: 'lesson',
        id: plan.id,
        planId: plan.plan_id,
        start: item.start,
        end,
        startTime: item.startTime,
        endTime,
        weekdays: item.weekdays ?? [],
      });
      return;
    }
    const ammo = data?.ammoSchedules.find((s) => s.id === item.id);
    if (!ammo) return;
    updateAmmo.mutate({
      kind: 'ammo',
      id: ammo.id,
      templateId: ammo.template_id ?? 0,
      name: ammo.name,
      lines: ammo.lines.map((l) => ({ resource_id: l.resource_id, quantity: String(l.quantity) })),
      start: item.start,
      end,
      startTime: item.startTime,
      endTime,
      note: ammo.note ?? '',
      weekdays: item.weekdays ?? [],
    });
  };

  const saveDraft = async () => {
    if (!draft || !stageStart || !stageEnd) return;
    if (!draft.id) {
      if (draft.kind === 'target') {
        if (!draft.targetDate) { setError('Chọn ngày tập bắn'); return; }
        await createTarget.mutateAsync(draft);
        return;
      }
      if (draft.start > draft.end) { setError('Khoảng ngày không hợp lệ'); return; }
      if (draft.startTime >= draft.endTime && draft.start === draft.end) {
        setError('Giờ kết thúc phải sau giờ bắt đầu (cùng ngày)'); return;
      }
      if (draft.kind === 'lesson') await createLesson.mutateAsync(draft);
      else {
        const ids = draft.lines.map((l) => l.resource_id);
        if (new Set(ids).size !== ids.length) { setError('Mỗi loại đạn chỉ được xuất hiện một lần'); return; }
        await createAmmo.mutateAsync(draft);
      }
      return;
    }
    if (draft.kind === 'target') {
      await updateTarget.mutateAsync(draft);
      return;
    }
    if (draft.start > draft.end) { setError('Khoảng ngày không hợp lệ'); return; }
    if (draft.startTime >= draft.endTime && draft.start === draft.end) {
      setError('Giờ kết thúc phải sau giờ bắt đầu (cùng ngày)'); return;
    }
    if (draft.kind === 'lesson') await updateLesson.mutateAsync(draft);
    else {
      const ids = draft.lines.map((l) => l.resource_id);
      if (new Set(ids).size !== ids.length) { setError('Mỗi loại đạn chỉ được xuất hiện một lần'); return; }
      await updateAmmo.mutateAsync(draft);
    }
  };

  const busy = createLesson.isPending || updateLesson.isPending || deleteLesson.isPending
    || createAmmo.isPending || updateAmmo.isPending || deleteAmmo.isPending
    || createTarget.isPending || updateTarget.isPending || deleteTarget.isPending;

  const viewLabel = viewMode === 'month'
    ? `Tháng ${viewAnchor.slice(5, 7)}/${viewAnchor.slice(0, 4)}`
    : viewMode === 'day' ? dateLabel(viewAnchor) : `Tuần · ${dateLabel(viewAnchor)}`;

  const calendarViewProps = {
    items: visibleItems,
    stageStart,
    stageEnd,
    anchor: viewAnchor,
    stageDates,
    today,
    onDrop: handleDrop,
    onEdit: editItem,
    onResize: handleResize,
  };

  const modalTitle = stageStart && stageEnd
    ? `${stage.name} · ${formatShortDate(stageStart)}–${formatShortDate(stageEnd)}`
    : stage.name;

  const switchAthlete = async (nextId: number) => {
    if (!onAthleteChange || nextId === athlete.id) return;
    const next = rosterAthletes.find((a) => a.id === nextId);
    if (!next) return;
    if (draft || gridDate) {
      const ok = await confirm({
        title: 'Đổi vận động viên',
        message: 'Đang mở chi tiết lịch. Đổi VĐV sẽ đóng bản nháp hiện tại. Tiếp tục?',
        confirmLabel: 'Đổi VĐV',
      });
      if (!ok) return;
    }
    setDraft(null);
    setGridDate(null);
    setError('');
    setCopyOpen(false);
    onAthleteChange(next);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={modalTitle}
      xl2
      headerActions={(
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {rosterAthletes.length > 1 && onAthleteChange ? (
            <Select
              className="h-8 max-w-[220px] py-1 text-xs"
              value={athlete.id}
              title="Đổi VĐV — giữ nguyên bảng lịch"
              onChange={(e) => { void switchAthlete(Number(e.target.value)); }}
            >
              {rosterAthletes.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.full_name}{a.athlete_code ? ` (${a.athlete_code})` : ''}
                </option>
              ))}
            </Select>
          ) : (
            <span className="max-w-[220px] truncate text-xs font-medium text-[var(--text)]" title={athlete.full_name}>
              {athlete.full_name}
            </span>
          )}
          {data?.peerAthletes?.length ? (
            <button
              type="button"
              title="Copy lịch từ VĐV khác trong nhóm"
              className="flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
              onClick={() => setCopyOpen(true)}
            >
              <Copy size={14} />
              Copy lịch
            </button>
          ) : null}
        </div>
      )}
    >
      {isLoading ? (
        <Spinner />
      ) : isError ? (
        <EmptyState title="Không tải được calendar" hint={(queryError as Error)?.message ?? 'Kiểm tra kết nối backend rồi thử lại.'} />
      ) : !stageStart || !stageEnd ? (
        <EmptyState title="Giai đoạn chưa có ngày" hint="Bổ sung ngày bắt đầu và kết thúc trước khi mở calendar." />
      ) : !data ? (
        <EmptyState title="Không tải được calendar" hint="Kiểm tra kết nối backend rồi thử lại." />
      ) : (
        <div className="-mx-5 -mb-5 grid h-[calc(90vh-5.5rem)] grid-cols-[200px_minmax(0,1fr)] gap-0">
          <aside className="flex flex-col gap-2 overflow-y-auto border-r border-[var(--border)] px-3 py-3">
            <div className="rounded border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
              <div className="mb-2 text-[10px] font-semibold uppercase text-[var(--text-muted)]">Lọc lịch</div>
              <label className="mb-1 flex items-center gap-2 text-xs"><input type="checkbox" checked={showLessons} onChange={(e) => setShowLessons(e.target.checked)} /> Giáo án</label>
              {showLessons && (
                <Select className="mb-2 text-xs" value={filterLessonId} onChange={(e) => setFilterLessonId(Number(e.target.value))}>
                  <option value={0}>Tất cả giáo án</option>
                  {data.availablePlans.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </Select>
              )}
              <label className="mb-1 flex items-center gap-2 text-xs"><input type="checkbox" checked={showAmmo} onChange={(e) => setShowAmmo(e.target.checked)} /> Kế hoạch đạn</label>
              {showAmmo && (
                <Select className="text-xs" value={filterAmmoTemplateId} onChange={(e) => setFilterAmmoTemplateId(Number(e.target.value))}>
                  <option value={0}>Tất cả kế hoạch đạn</option>
                  {data.ammoTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </Select>
              )}
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={showTargets} onChange={(e) => setShowTargets(e.target.checked)} /> Bia đạn</label>
            </div>

            <div className="min-h-0 flex-1 space-y-2">
              <div className="overflow-hidden rounded border border-[var(--border)]">
                <button
                  type="button"
                  className="flex w-full items-center justify-between bg-blue-50 px-2 py-2 text-left text-xs font-semibold text-[var(--text)]"
                  onClick={() => setSidebarPanel('lessons')}
                >
                  <span>Giáo án</span>
                  {sidebarPanel === 'lessons' ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
                {sidebarPanel === 'lessons' && (
                  <div className="border-t border-[var(--border)] p-2">
                    <Input className="mb-2 text-xs" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm giáo án…" />
                    <div className="max-h-[min(420px,calc(90vh-16rem))] space-y-1 overflow-y-auto">
                      {filteredPlans.map((plan) => (
                        <div
                          key={plan.id}
                          draggable
                          onDragStart={(e) => {
                            const json = JSON.stringify({ kind: 'lesson', id: plan.id });
                            window.__lastDragPayload = json;
                            setDragPayload(e.dataTransfer, { kind: 'lesson', id: plan.id });
                          }}
                          className="cursor-grab rounded border border-[var(--border)] bg-blue-50/80 px-2 py-1.5 text-xs hover:bg-blue-100 active:cursor-grabbing"
                        >
                          <div className="font-medium">{plan.title}</div>
                          <div className="text-[10px] text-[var(--text-muted)]">Kéo vào lịch</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="overflow-hidden rounded border border-emerald-200">
                <button
                  type="button"
                  className="flex w-full items-center justify-between bg-emerald-50 px-2 py-2 text-left text-xs font-semibold text-[var(--text)]"
                  onClick={() => setSidebarPanel('target')}
                >
                  <span>Bia đạn</span>
                  {sidebarPanel === 'target' ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
                {sidebarPanel === 'target' && (
                  <div className="border-t border-emerald-200 p-2">
                    <p className="mb-2 text-[10px] leading-snug text-[var(--text-muted)]">
                      Kéo bia vào ngày → mở chi tiết để <span className="font-medium text-[var(--text)]">chấm giả lập</span>
                      {' '}hoặc <span className="font-medium text-[var(--text)]">Tải ảnh bia</span>.
                      Click ô xanh trên lịch cũng mở cùng màn hình.
                    </p>
                    <div className="space-y-1">
                      {pickerTargets.map((t) => (
                        <div
                          key={t.id}
                          draggable
                          onDragStart={(e) => {
                            const json = JSON.stringify({ kind: 'target', id: t.id });
                            window.__lastDragPayload = json;
                            setDragPayload(e.dataTransfer, { kind: 'target', id: t.id });
                          }}
                          className="cursor-grab rounded border border-emerald-200 bg-emerald-50/80 px-2 py-1.5 text-xs hover:bg-emerald-100 active:cursor-grabbing"
                        >
                          <div className="font-medium">{t.name}</div>
                          <div className="text-[10px] text-[var(--text-muted)]">Kéo vào ngày</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="overflow-hidden rounded border border-orange-200">
                <button
                  type="button"
                  className="flex w-full items-center justify-between bg-orange-50 px-2 py-2 text-left text-xs font-semibold text-[var(--text)]"
                  onClick={() => setSidebarPanel('ammo')}
                >
                  <span className="flex items-center gap-1">Kế hoạch đạn</span>
                  <span className="flex items-center gap-1">
                    <button
                      type="button"
                      title="Thêm mẫu kế hoạch đạn"
                      className="rounded p-0.5 hover:bg-white/80"
                      onClick={(e) => { e.stopPropagation(); setTemplateEditorOpen(true); }}
                    >
                      <Plus size={14} />
                    </button>
                    {sidebarPanel === 'ammo' ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </span>
                </button>
                {sidebarPanel === 'ammo' && (
                  <div className="border-t border-orange-200 p-2">
                    <div className="max-h-[min(420px,calc(90vh-16rem))] space-y-1 overflow-y-auto">
                      {data.ammoTemplates.map((template) => (
                        <div
                          key={template.id}
                          draggable
                          onDragStart={(e) => {
                            const json = JSON.stringify({ kind: 'ammo', id: template.id });
                            window.__lastDragPayload = json;
                            setDragPayload(e.dataTransfer, { kind: 'ammo', id: template.id });
                          }}
                          className="cursor-grab rounded border border-orange-200 bg-orange-50/80 px-2 py-1.5 text-xs hover:bg-orange-100 active:cursor-grabbing"
                        >
                          <div className="font-medium">{template.name}</div>
                          <div className="text-[10px] text-[var(--text-muted)]">{template.lines.length} loại · {templateTotalQty(template)} viên</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {error && !draft && <p className="text-xs text-red-600">{error}</p>}
          </aside>

          <div className="flex min-h-0 min-w-0 flex-col px-3 py-3">
            <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <Button variant="ghost" onClick={() => setViewAnchor((a) => shiftAnchor(a, viewMode, -1, stageStart, stageEnd))}><ChevronLeft size={16} /></Button>
                <span className="min-w-[120px] text-center text-sm font-semibold">{viewLabel}</span>
                <Button variant="ghost" onClick={() => setViewAnchor((a) => shiftAnchor(a, viewMode, 1, stageStart, stageEnd))}><ChevronRight size={16} /></Button>
              </div>
              <div className="flex flex-wrap gap-1">
                {canShowToday && (
                  <Button variant={viewMode === 'day' && viewAnchor === today ? 'primary' : 'ghost'} onClick={() => { setViewMode('day'); setViewAnchor(today); }}>
                    Hôm nay
                  </Button>
                )}
                <Button variant={viewMode === 'day' ? 'primary' : 'ghost'} onClick={() => setViewMode('day')}>Ngày</Button>
                <Button variant={viewMode === 'week' ? 'primary' : 'ghost'} onClick={() => setViewMode('week')}>Tuần</Button>
                <Button variant={viewMode === 'month' ? 'primary' : 'ghost'} onClick={() => setViewMode('month')}>Tháng</Button>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col">
              {viewMode === 'week' && <WeekCalendarView {...calendarViewProps} />}
              {viewMode === 'day' && <DayCalendarView {...calendarViewProps} />}
              {viewMode === 'month' && <MonthCalendarView {...calendarViewProps} />}
            </div>

            <ScheduleItemDetailModal
              draft={draft}
              onClose={() => { setDraft(null); setError(''); }}
              onChange={setDraft}
              stageStart={stageStart}
              stageEnd={stageEnd}
              availablePlans={data.availablePlans}
              ammoResources={data.ammoResources}
              busy={busy}
              error={error}
              onSave={() => { void saveDraft(); }}
              onDelete={draft?.id ? () => {
                if (draft.kind === 'lesson') deleteLesson.mutate(draft.id!);
                else if (draft.kind === 'ammo') deleteAmmo.mutate(draft.id!);
                else deleteTarget.mutate(draft.id!);
              } : undefined}
              onOpenPlan={draft?.kind === 'lesson' ? () => onOpenPlan?.(draft.planId) : undefined}
            />
            <TargetDayGridModal
              open={gridDate !== null}
              date={gridDate ?? ''}
              results={gridDate ? data.targetResults.filter((r) => r.target_date === gridDate) : []}
              stage={stage}
              athlete={athlete}
              busy={busy}
              error={gridDate ? error : null}
              onClose={() => { setGridDate(null); setError(''); }}
              onCreate={async (targetId, photos = []) => {
                if (!gridDate) return;
                try {
                  await createTarget.mutateAsync({
                    kind: 'target',
                    targetDate: gridDate,
                    targetId,
                    shots: [],
                    notes: '',
                    photos,
                  });
                } catch (e) { setError((e as Error).message); }
              }}
              onUpdate={async (id, targetId, shots, notes, photos) => {
                if (!gridDate) return;
                try {
                  await updateTarget.mutateAsync({
                    kind: 'target',
                    id,
                    targetDate: gridDate,
                    targetId,
                    shots,
                    notes,
                    photos,
                  });
                } catch (e) { setError((e as Error).message); }
              }}
              onDelete={async (id) => {
                try {
                  await deleteTarget.mutateAsync(id);
                } catch (e) { setError((e as Error).message); }
              }}
            />
            <AmmoPlanTemplateEditorModal open={templateEditorOpen} onClose={() => setTemplateEditorOpen(false)} yearId={data.stage.year_id} onSaved={invalidate} />
            <CopyCalendarModal
              open={copyOpen}
              onClose={() => setCopyOpen(false)}
              stageId={stage.id}
              targetAthleteId={athlete.id}
              targetName={athlete.full_name}
              peers={data.peerAthletes}
              onCopied={invalidate}
            />
          </div>
        </div>
      )}
    </Modal>
  );
}

declare global {
  interface Window {
    __lastDragPayload?: string;
  }
}
