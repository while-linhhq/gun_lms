import { useMemo, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval,
  format, isSameMonth, isSameDay, addMonths, parseISO, isPast,
} from 'date-fns';
import {
  BookOpen, ChevronDown, ChevronLeft, ChevronRight, ClipboardCheck, Clock,
  FilterX, MapPin, MessageSquare, Plus, SlidersHorizontal,
} from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useCreate, useList } from '@/lib/hooks';
import type { ScheduleEventRow, TrainingPlanRow } from '@/lib/types';
import { Badge, Button, Card, Input, Label, Modal, Select, Spinner, cn } from '@/components/ui';
import { DatePicker } from '@/components/DatePicker';

const TYPE_META: Record<string, { label: string; badge: 'blue' | 'red' | 'green' | 'amber' | 'gray' | 'purple' }> = {
  training: { label: 'Tập luyện', badge: 'blue' },
  plan_training: { label: 'Tập có giáo án', badge: 'purple' },
  competition: { label: 'Thi đấu', badge: 'red' },
  rest: { label: 'Nghỉ', badge: 'green' },
  other: { label: 'Khác', badge: 'amber' },
};

type CoachStatus = 'none' | 'no_attendance' | 'no_scores' | 'upcoming';

function isPendingStatus(st: CoachStatus): st is 'no_attendance' | 'no_scores' {
  return st === 'no_attendance' || st === 'no_scores';
}

function eventHour(iso: string): number {
  try {
    const h = parseISO(iso).getHours();
    return Number.isFinite(h) ? h : 8;
  } catch { return 8; }
}

function coachStatus(ev: ScheduleEventRow): CoachStatus {
  if (!ev.session_id) return 'upcoming';
  try {
    if (!isPast(parseISO(ev.start_datetime))) return 'upcoming';
  } catch { /* past by default */ }
  const members = ev.member_count ?? 0;
  const records = ev.record_count ?? 0;
  if (members > 0 && records < members) return 'no_attendance';
  const scored = ev.scored_count ?? 0;
  if (records > 0 && scored === 0) return 'no_scores';
  return 'none';
}

const STATUS_META: Record<'no_attendance' | 'no_scores' | 'upcoming', { label: string; color: 'red' | 'amber' | 'gray'; blink: string }> = {
  no_attendance: { label: 'Thiếu điểm danh', color: 'red', blink: 'animate-cal-event-red-blink' },
  no_scores: { label: 'Chưa chấm điểm', color: 'amber', blink: 'animate-cal-event-amber-blink' },
  upcoming: { label: 'Sắp tới', color: 'gray', blink: '' },
};

export function TeamCalendarTab({ teamId }: { teamId: number }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const create = useCreate<ScheduleEventRow>('scheduleEvents');
  const { data: plans = [] } = useList<TrainingPlanRow>('trainingPlans');
  const teamPlans = plans.filter((p) => p.team_id === teamId);

  const [cursor, setCursor] = useState(new Date());
  const [open, setOpen] = useState(false);
  const [detailEv, setDetailEv] = useState<ScheduleEventRow | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [typeFilter, setTypeFilter] = useState('all');
  const [planFilter, setPlanFilter] = useState(0);
  const [locationFilter, setLocationFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [morning, setMorning] = useState(true);
  const [afternoon, setAfternoon] = useState(true);
  const [pendingHighlight, setPendingHighlight] = useState(false);
  const [f, setF] = useState({
    event_type: 'training', title: '', date: '', time: '07:30', endTime: '09:00', location: '',
  });

  const { data: events, isLoading } = useQuery({
    queryKey: ['teams', 'scheduleEvents', teamId],
    queryFn: () => ipc<ScheduleEventRow[]>('teams:scheduleEvents', teamId),
    enabled: teamId > 0,
  });

  const locations = useMemo(() => {
    const set = new Set((events ?? []).map((e) => e.location).filter(Boolean) as string[]);
    return [...set].sort();
  }, [events]);

  const filteredEvents = useMemo(() => {
    return (events ?? []).filter((e) => {
      if (typeFilter !== 'all' && e.event_type !== typeFilter) return false;
      if (planFilter && e.plan_id !== planFilter) return false;
      if (locationFilter && (e.location ?? '') !== locationFilter) return false;
      const h = eventHour(e.start_datetime);
      const isMorning = h < 12;
      const isAfternoon = h >= 12;
      if (!morning && isMorning) return false;
      if (!afternoon && isAfternoon) return false;
      if (statusFilter === 'pending' && !isPendingStatus(coachStatus(e))) return false;
      if (statusFilter !== 'all' && statusFilter !== 'pending' && coachStatus(e) !== statusFilter) return false;
      return true;
    });
  }, [events, typeFilter, planFilter, locationFilter, morning, afternoon, statusFilter]);

  const pendingCount = useMemo(
    () => (events ?? []).filter((e) => isPendingStatus(coachStatus(e))).length,
    [events],
  );

  const pendingEvents = useMemo(
    () => (events ?? []).filter((e) => isPendingStatus(coachStatus(e))),
    [events],
  );

  const monthStart = startOfMonth(cursor);
  const monthEnd = endOfMonth(cursor);
  const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 });
  const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });

  const pendingOutsideGrid = useMemo(() => {
    let before = false;
    let after = false;
    let inGrid = 0;
    for (const e of pendingEvents) {
      try {
        const d = parseISO(e.start_datetime);
        if (d < gridStart) before = true;
        else if (d > gridEnd) after = true;
        else inGrid += 1;
      } catch { /* skip */ }
    }
    return { before, after, inGrid, total: pendingEvents.length };
  }, [pendingEvents, gridStart, gridEnd]);

  const showPrevHint = pendingHighlight && pendingOutsideGrid.before;
  const showNextHint = pendingHighlight && pendingOutsideGrid.after;

  useEffect(() => {
    if (!pendingHighlight) return;
    if (pendingOutsideGrid.total === 0) {
      setPendingHighlight(false);
      return;
    }
    if (pendingOutsideGrid.inGrid === pendingOutsideGrid.total) {
      setPendingHighlight(false);
    }
  }, [pendingHighlight, pendingOutsideGrid]);

  const hasActiveFilters = typeFilter !== 'all' || !!planFilter || !!locationFilter
    || statusFilter !== 'all' || !morning || !afternoon;

  const clearFilters = () => {
    setTypeFilter('all');
    setPlanFilter(0);
    setLocationFilter('');
    setStatusFilter('all');
    setMorning(true);
    setAfternoon(true);
    setPendingHighlight(false);
  };

  const applyPendingFilter = () => {
    setStatusFilter('pending');
    setPendingHighlight(true);
  };

  const days = eachDayOfInterval({
    start: startOfWeek(monthStart, { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 }),
  });

  const eventsOn = (day: Date) =>
    filteredEvents.filter((e) => {
      try { return isSameDay(parseISO(e.start_datetime), day); } catch { return false; }
    });

  const openCreateForDate = (day: Date) => {
    setF((prev) => ({ ...prev, date: format(day, 'yyyy-MM-dd'), title: '' }));
    setOpen(true);
  };

  const submit = async () => {
    if (!f.title.trim() || !f.date) return;
    await create.mutateAsync({
      event_type: f.event_type,
      title: f.title,
      team_id: teamId,
      start_datetime: `${f.date}T${f.time}`,
      end_datetime: f.endTime ? `${f.date}T${f.endTime}` : null,
      location: f.location || null,
      color: f.event_type === 'competition' ? '#dc2626' : f.event_type === 'rest' ? '#16a34a' : '#2563eb',
    });
    await qc.invalidateQueries({ queryKey: ['teams', 'scheduleEvents', teamId] });
    await qc.invalidateQueries({ queryKey: ['scheduleEvents'] });
    setOpen(false);
  };

  if (isLoading) return <Spinner />;

  return (
    <div className="space-y-3">
      {/* Toolbar — lịch là trung tâm, lọc ẩn mặc định */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            className={cn('h-9 gap-1.5', filterOpen && 'bg-[var(--bg-subtle)]')}
            onClick={() => setFilterOpen((v) => !v)}
          >
            <SlidersHorizontal size={15} />
            Bộ lọc
            {hasActiveFilters && <Badge color="blue">đang lọc</Badge>}
            <ChevronDown size={14} className={cn('transition-transform', filterOpen && 'rotate-180')} />
          </Button>
          {hasActiveFilters && (
            <Button variant="ghost" className="h-9 gap-1.5 text-sm" onClick={clearFilters}>
              <FilterX size={14} /> Xóa bộ lọc
            </Button>
          )}
          {pendingCount > 0 && (
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
              title="Lọc các buổi cần điểm danh / chấm điểm / nhận xét"
              onClick={applyPendingFilter}
            >
              {pendingCount} việc cần làm
            </button>
          )}
        </div>
        <Button className="h-9" onClick={() => openCreateForDate(new Date())}>
          <Plus size={14} /> Thêm sự kiện
        </Button>
      </div>

      {filterOpen && (
        <Card className="p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Label className="text-xs">Loại sự kiện</Label>
              <Select className="h-9" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                <option value="all">Tất cả</option>
                <option value="training">Tập luyện</option>
                <option value="plan_training">Tập có giáo án</option>
                <option value="competition">Thi đấu</option>
                <option value="rest">Nghỉ</option>
                <option value="other">Khác</option>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Giáo án</Label>
              <Select className="h-9" value={planFilter} onChange={(e) => setPlanFilter(Number(e.target.value))}>
                <option value={0}>Tất cả</option>
                {teamPlans.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label className="text-xs">Địa điểm</Label>
              <Select className="h-9" value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)}>
                <option value="">Tất cả</option>
                {locations.map((loc) => (
                  <option key={loc} value={loc}>{loc}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label className="text-xs">Theo dõi HLv</Label>
              <Select className="h-9" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">Tất cả</option>
                <option value="pending">Việc cần làm</option>
                <option value="no_attendance">Thiếu điểm danh</option>
                <option value="no_scores">Chưa chấm điểm</option>
                <option value="upcoming">Sắp tới</option>
              </Select>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={morning} onChange={(e) => setMorning(e.target.checked)} />
              Sáng (&lt; 12h)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={afternoon} onChange={(e) => setAfternoon(e.target.checked)} />
              Chiều (≥ 12h)
            </label>
          </div>
        </Card>
      )}

      <Card className="overflow-hidden p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="ghost"
            title={showPrevHint ? 'Có việc cần làm ở tháng trước — bấm để xem' : 'Tháng trước'}
            onClick={() => setCursor(addMonths(cursor, -1))}
            className={cn(
              'h-10 w-10 rounded-full',
              showPrevHint && 'animate-cal-nav-blink font-bold',
            )}
          >
            <ChevronLeft size={20} />
          </Button>
          <div className="flex flex-col items-center gap-1.5">
            <h3 className="text-sm font-bold uppercase tracking-wide text-[var(--text)]">
              {format(cursor, 'MMMM yyyy')}
            </h3>
            <div className="flex flex-wrap justify-center gap-3 text-[10px] text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-red-500" />
                Thiếu điểm danh
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                Chưa chấm điểm
              </span>
            </div>
          </div>
          <Button
            variant="ghost"
            title={showNextHint ? 'Có việc cần làm ở tháng sau — bấm để xem' : 'Tháng sau'}
            onClick={() => setCursor(addMonths(cursor, 1))}
            className={cn(
              'h-10 w-10 rounded-full',
              showNextHint && 'animate-cal-nav-blink font-bold',
            )}
          >
            <ChevronRight size={20} />
          </Button>
        </div>

        <div className="grid grid-cols-7 gap-px rounded-lg border border-[var(--border)] bg-[var(--border)] text-center text-xs font-semibold text-[var(--text-muted)]">
          {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => (
            <div key={d} className="bg-[var(--bg-subtle)] py-2">{d}</div>
          ))}
          {days.map((day) => {
            const evs = eventsOn(day);
            const inMonth = isSameMonth(day, cursor);
            return (
              <button
                key={day.toISOString()}
                type="button"
                className={cn(
                  'min-h-[96px] bg-[var(--surface)] p-1.5 text-left transition-colors hover:bg-[var(--bg-subtle)]',
                  !inMonth && 'opacity-40',
                )}
                onClick={() => openCreateForDate(day)}
              >
                <div className="text-[11px] font-bold text-[var(--text-muted)]">{format(day, 'd')}</div>
                <div className="mt-1 space-y-0.5">
                  {evs.slice(0, 3).map((e) => {
                    const st = coachStatus(e);
                    const pending = isPendingStatus(st);
                    return (
                      <div
                        key={e.id}
                        className={cn(
                          'relative z-[1] truncate rounded px-1.5 py-0.5 text-[10px] font-semibold text-white',
                          pendingHighlight && pending && STATUS_META[st].blink,
                        )}
                        style={{ background: e.color ?? '#2563eb' }}
                        onClick={(ev) => { ev.stopPropagation(); setDetailEv(e); }}
                        title={pending ? STATUS_META[st].label : e.title}
                      >
                        {e.title}
                      </div>
                    );
                  })}
                  {evs.length > 3 && <div className="text-[10px] text-[var(--text-faint)]">+{evs.length - 3}</div>}
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Thêm sự kiện lịch đội">
        <div className="space-y-3">
          <div><Label>Loại</Label>
            <Select value={f.event_type} onChange={(e) => setF({ ...f, event_type: e.target.value })}>
              <option value="training">Tập luyện</option>
              <option value="competition">Thi đấu</option>
              <option value="rest">Nghỉ</option>
              <option value="other">Khác</option>
            </Select>
          </div>
          <div><Label>Tiêu đề</Label><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          <div className="grid grid-cols-3 gap-2">
            <div><Label>Ngày</Label><DatePicker value={f.date} onChange={(date) => setF({ ...f, date })} /></div>
            <div><Label>Bắt đầu</Label><Input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></div>
            <div><Label>Kết thúc</Label><Input type="time" value={f.endTime} onChange={(e) => setF({ ...f, endTime: e.target.value })} /></div>
          </div>
          <div><Label>Địa điểm</Label><Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Hủy</Button>
            <Button variant="primary" onClick={() => void submit()}>Lưu</Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!detailEv} onClose={() => setDetailEv(null)} title={detailEv?.title ?? 'Sự kiện'}>
        {detailEv && (() => {
          const st = coachStatus(detailEv);
          return (
            <div className="space-y-3 text-sm">
              <div className="flex flex-wrap gap-2">
                <Badge color={(TYPE_META[detailEv.event_type] ?? TYPE_META.other).badge}>
                  {(TYPE_META[detailEv.event_type] ?? TYPE_META.other).label}
                </Badge>
                {detailEv.session_id && isPendingStatus(st) && (
                  <Badge color={STATUS_META[st].color}>{STATUS_META[st].label}</Badge>
                )}
              </div>
              <div className="flex items-center gap-2 text-[var(--text-muted)]">
                <Clock size={14} />
                {detailEv.start_datetime?.replace('T', ' ')}
                {detailEv.end_datetime ? ` → ${detailEv.end_datetime.replace('T', ' ')}` : ''}
              </div>
              {detailEv.location && (
                <div className="flex items-center gap-2 text-[var(--text-muted)]"><MapPin size={14} />{detailEv.location}</div>
              )}
              {detailEv.plan_title && (
                <div className="flex items-center gap-2 text-[var(--text-muted)]"><BookOpen size={14} />{detailEv.plan_title}</div>
              )}
              {detailEv.session_id && isPendingStatus(st) && (
                <div className="grid grid-cols-3 gap-2 rounded-lg bg-[var(--bg-subtle)] p-3 text-xs">
                  <div className="flex items-center gap-1">
                    <ClipboardCheck size={14} />
                    Điểm danh: {detailEv.record_count ?? 0}/{detailEv.member_count ?? 0}
                  </div>
                  <div>Chấm điểm: {detailEv.scored_count ?? 0}</div>
                  <div className="flex items-center gap-1">
                    <MessageSquare size={14} />
                    Nhận xét: {detailEv.commented_count ?? 0}
                  </div>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {detailEv.session_id && (
                  <Button variant="primary" onClick={() => {
                    setDetailEv(null);
                    nav(`/sessions/${detailEv.session_id}`, { state: { from: 'team', teamTab: 'calendar', teamId } });
                  }}>
                    Mở buổi tập
                  </Button>
                )}
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
