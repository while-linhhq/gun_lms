// Calendar: month grid with layered events (training/competition/plan). Create events.
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidateEntityDomain } from '@/lib/query-invalidation';
import {
  startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval,
  format, isSameMonth, isSameDay, addMonths, parseISO,
} from 'date-fns';
import { ipc } from '@/lib/ipc';
import { BookOpen, CalendarDays, ChevronLeft, ChevronRight, Clock, MapPin, Plus, Target, Users } from 'lucide-react';
import { useList, useCreate } from '@/lib/hooks';
import type { ScheduleEventRow, DisciplineRow, TeamRow, TrainingPlanRow } from '@/lib/types';
import {
  Card, PageHeader, Button, Input, Select, Label, Modal, Badge, Spinner,
} from '@/components/ui';
import { DatePicker } from '@/components/DatePicker';

const TYPE_META: Record<string, { label: string; color: string; badge: 'blue' | 'red' | 'green' | 'amber' | 'gray' | 'purple' }> = {
  training: { label: 'Tập luyện', color: '#2563eb', badge: 'blue' },
  plan_training: { label: 'Tập có giáo án', color: '#8b5cf6', badge: 'purple' },
  competition: { label: 'Thi đấu', color: '#dc2626', badge: 'red' },
  rest: { label: 'Nghỉ', color: '#16a34a', badge: 'green' },
  other: { label: 'Khác', color: '#d97706', badge: 'amber' },
};

export function CalendarPage() {
  const qc = useQueryClient();
  const [cursor, setCursor] = useState(new Date());
  const [filter, setFilter] = useState<string>('all');
  const { data: events, isLoading } = useQuery({
    queryKey: ['scheduleEvents', 'listWithAttendance'],
    queryFn: () => ipc<ScheduleEventRow[]>('scheduleEvents:listWithAttendance'),
    staleTime: 30_000,
  });
  const { data: teams } = useList<TeamRow>('teams');
  const { data: disciplines } = useList<DisciplineRow>('disciplines');
  const { data: plans } = useList<TrainingPlanRow>('trainingPlans');
  const create = useCreate<ScheduleEventRow>('scheduleEvents');

  const [open, setOpen] = useState(false);
  const [detailEv, setDetailEv] = useState<ScheduleEventRow | null>(null);
  const [f, setF] = useState({ team_id: 0, event_type: 'training', title: '', date: '', time: '07:30', endTime: '09:00', location: '', discipline_id: 0, plan_id: 0 });

  const teamDiscs = useMemo(
    () => (disciplines ?? []).filter(
      (d) => !f.team_id || d.team_id == null || Number(d.team_id) === Number(f.team_id),
    ),
    [disciplines, f.team_id],
  );

  const teamPlans = useMemo(
    () => (plans ?? []).filter(
      (p) => !f.team_id || p.team_id == null || Number(p.team_id) === Number(f.team_id),
    ),
    [plans, f.team_id],
  );

  const teamMap = new Map((teams ?? []).map((t) => [t.id, t.name]));
  const discMap = new Map((disciplines ?? []).map((d) => [d.id, d.name]));
  const planMap = new Map((plans ?? []).map((p) => [p.id, p.title]));

  const monthStart = startOfMonth(cursor);
  const days = eachDayOfInterval({
    start: startOfWeek(monthStart, { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 }),
  });

  const visible = (events ?? []).filter((e) => filter === 'all' || e.event_type === filter);
  const eventsOn = (day: Date) =>
    visible.filter((e) => {
      try { return isSameDay(parseISO(e.start_datetime), day); } catch { return false; }
    });

  const openCreateForDate = (day: Date) => {
    const defaultTeamId = teams?.[0]?.id ?? 0;
    setF((prev) => ({
      ...prev,
      date: format(day, 'yyyy-MM-dd'),
      team_id: prev.team_id || defaultTeamId,
      discipline_id: 0,
      plan_id: 0,
    }));
    setOpen(true);
  };

  const onTeamChange = (teamId: number) => {
    setF((prev) => ({ ...prev, team_id: teamId, discipline_id: 0, plan_id: 0 }));
  };

  const submit = async () => {
    if (!f.title.trim() || !f.date) return;
    // A training event with a linked plan gets the dedicated "plan_training" color.
    const effectiveType = f.plan_id && f.event_type === 'training' ? 'plan_training' : f.event_type;
    const meta = TYPE_META[effectiveType] ?? TYPE_META.other;
    await create.mutateAsync({
      event_type: effectiveType,
      title: f.title,
      team_id: f.team_id || null,
      start_datetime: `${f.date}T${f.time}`,
      end_datetime: f.endTime ? `${f.date}T${f.endTime}` : null,
      location: f.location || null,
      discipline_id: f.discipline_id || null,
      plan_id: f.plan_id || null,
      color: meta.color,
    });
    invalidateEntityDomain(qc, 'scheduleEvents');
    setOpen(false);
    setF({ team_id: 0, event_type: 'training', title: '', date: '', time: '07:30', endTime: '09:00', location: '', discipline_id: 0, plan_id: 0 });
  };

  return (
    <div>
      <PageHeader
        title="Lịch trình"
        subtitle="Tập luyện, thi đấu và giáo án"
      />

      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Button onClick={() => setCursor(addMonths(cursor, -1))}><ChevronLeft size={16} /></Button>
          <div className="min-w-40 text-center font-medium">{format(cursor, 'MM / yyyy')}</div>
          <Button onClick={() => setCursor(addMonths(cursor, 1))}><ChevronRight size={16} /></Button>
          <Button onClick={() => setCursor(new Date())}>Hôm nay</Button>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {Object.entries(TYPE_META).map(([k, v]) => (
            <span key={k} className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
              <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: v.color }} />{v.label}
            </span>
          ))}
          <Select className="ml-0 w-32 sm:ml-2" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">Tất cả</option>
            {Object.entries(TYPE_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
        </div>
      </div>

      {isLoading ? (
        <Spinner />
      ) : (
        <Card className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-[var(--border)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-muted)]">
            {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => (
              <div key={d} className="px-2 py-2 text-center">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((day) => {
              const dayEvents = eventsOn(day);
              const inMonth = isSameMonth(day, cursor);
              const today = isSameDay(day, new Date());
              return (
                <div
                  key={day.toISOString()}
                  className={`group relative h-[180px] border-b border-r border-[var(--border)] p-2 ${inMonth ? '' : 'bg-[var(--bg-subtle)] opacity-60'}`}
                >
                  <div className={`mb-1 text-xs ${today ? 'flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-white' : 'text-[var(--text-muted)]'}`}>
                    {format(day, 'd')}
                  </div>
                  <div className="relative h-[calc(100%-20px)] overflow-y-auto">
                    {dayEvents.slice(0, 4).map((e) => {
                      const sd = e.start_datetime || '';
                      const ed = e.end_datetime || '';
                      const startTime = sd.length >= 16 ? sd.slice(11, 16) : '';
                      const endTime = ed.length >= 16 ? ed.slice(11, 16) : '';
                      const timeRange = endTime ? `${startTime}–${endTime}` : startTime;
                      const teamName = teamMap.get(e.team_id ?? 0) ?? 'Chưa gắn đội';
                      const disciplineName = discMap.get(e.discipline_id ?? 0) ?? e.title;
                      const startH = parseInt(e.start_datetime?.slice(11, 13) ?? '0', 10);
                      const startM = parseInt(e.start_datetime?.slice(14, 16) ?? '0', 10);
                      const startMin = startH * 60 + startM;
                      let endMin = startMin + 120;
                      if (e.end_datetime) {
                        const endH = parseInt(e.end_datetime.slice(11, 13) ?? '0', 10);
                        const endM = parseInt(e.end_datetime.slice(14, 16) ?? '0', 10);
                        endMin = endH * 60 + endM;
                      }
                      const durationH = Math.max(0.25, (endMin - startMin) / 60);
                      const barH = Math.max(38, Math.round(durationH * 18));
                      return (
                        <div
                          key={e.id}
                          className="mb-1 w-full cursor-pointer overflow-hidden rounded px-1.5 py-0.5 text-[11px] text-white hover:opacity-85"
                          style={{ height: barH + 'px', background: e.color ?? '#2563eb' }}
                          onClick={() => setDetailEv(e)}
                        >
                          <span className="block leading-tight font-medium truncate">{teamName}</span>
                          <span className="block leading-tight opacity-90 truncate">{disciplineName}</span>
                          <span className="block leading-tight opacity-75 truncate">{timeRange}</span>
                          <span className="block leading-tight truncate" style={{ fontSize: 10 }}>
                            {e.has_attendance
                              ? (e.comment_count ? '✓ Đã điểm danh, có nhận xét' : '✓ Đã điểm danh')
                              : '○ Chưa điểm danh'}
                          </span>
                        </div>
                      );
                    })}
                    {dayEvents.length > 4 && (
                      <div className="sticky bottom-0 text-[10px] text-[var(--text-muted)]">+{dayEvents.length - 4} khác</div>
                    )}
                  </div>
                  <button
                    onClick={() => openCreateForDate(day)}
                    className="absolute bottom-1 left-1 right-1 hidden items-center justify-center rounded border border-dashed border-[var(--border)] py-0.5 text-[11px] text-[var(--text-muted)] opacity-0 transition-all hover:bg-[var(--bg-subtle)] group-hover:flex group-hover:opacity-100"
                    title="Thêm sự kiện"
                  >
                    <Plus size={11} className="mr-0.5" /> Thêm
                  </button>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <EventDetailModal
        event={detailEv}
        onClose={() => setDetailEv(null)}
        teamName={detailEv ? teamMap.get(detailEv.team_id ?? 0) : undefined}
        disciplineName={detailEv ? discMap.get(detailEv.discipline_id ?? 0) : undefined}
        planTitle={detailEv ? planMap.get(detailEv.plan_id ?? 0) : undefined}
      />

      <Modal open={open} onClose={() => setOpen(false)} title="Thêm sự kiện">
        <div className="space-y-3">
          <div>
            <Label>Đội <span className="text-[var(--ring-red)]">*</span></Label>
            <Select value={f.team_id} onChange={(e) => onTeamChange(Number(e.target.value))}>
              <option value={0}>— Chọn đội —</option>
              {teams?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </div>
          <div><Label>Tiêu đề</Label><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Buổi tập sáng" /></div>
          <div>
            <Label>Loại</Label>
            <Select value={f.event_type} onChange={(e) => setF({ ...f, event_type: e.target.value })}>
              {Object.entries(TYPE_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div><Label>Ngày</Label><DatePicker value={f.date} onChange={(date) => setF({ ...f, date })} /></div>
            <div><Label>Bắt đầu</Label><Input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></div>
            <div><Label>Kết thúc</Label><Input type="time" value={f.endTime} onChange={(e) => setF({ ...f, endTime: e.target.value })} /></div>
          </div>
          <div><Label>Địa điểm</Label><Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="Trường bắn" /></div>
          <div>
            <Label>Nội dung bắn</Label>
            <Select
              value={f.discipline_id}
              onChange={(e) => setF({ ...f, discipline_id: Number(e.target.value) })}
              disabled={!f.team_id}
            >
              <option value={0}>— Không gắn —</option>
              {teamDiscs.length > 0
                ? teamDiscs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)
                : <option disabled>{f.team_id ? '— Đội chưa có nội dung bắn —' : '— Chọn đội trước —'}</option>}
            </Select>
          </div>
          <div>
            <Label>Giáo án</Label>
            <Select
              value={f.plan_id}
              onChange={(e) => setF({ ...f, plan_id: Number(e.target.value) })}
              disabled={!f.team_id}
            >
              <option value={0}>— Không gắn giáo án —</option>
              {teamPlans.length > 0
                ? teamPlans.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)
                : <option disabled>{f.team_id ? '— Đội chưa có giáo án —' : '— Chọn đội trước —'}</option>}
            </Select>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Nếu gắn giáo án cho lịch tập, sự kiện sẽ chuyển sang màu tím trong lịch.
            </p>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setOpen(false)}>Hủy</Button>
            <Button variant="primary" onClick={() => void submit()} disabled={!f.team_id || !f.date || !f.title.trim()}>Lưu</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function EventDetailModal({
  event, onClose, teamName, disciplineName, planTitle,
}: {
  event: ScheduleEventRow | null;
  onClose: () => void;
  teamName?: string;
  disciplineName?: string;
  planTitle?: string;
}) {
  if (!event) return null;
  const meta = TYPE_META[event.event_type] ?? TYPE_META.other;
  const dateStr = event.start_datetime?.length >= 10 ? event.start_datetime.slice(0, 10) : '';
  const timeStr = event.start_datetime?.length >= 16 ? event.start_datetime.slice(11, 16) : '';
  const endValue = event.end_datetime ?? '';
  const endTimeStr = endValue.length >= 16 ? endValue.slice(11, 16) : '';

  return (
    <Modal open={!!event} onClose={onClose} title="">
      <div className="space-y-4">
        {/* Header strip */}
        <div className="flex items-center gap-2">
          <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white" style={{ background: meta.color }}>
            {meta.label}
          </span>
          <span className="text-lg font-bold text-[var(--text)]">{event.title}</span>
        </div>

        {/* Info rows */}
        <div className="space-y-2.5 rounded-lg bg-[var(--bg-subtle)] p-4">
          {/* Date/time */}
          <div className="flex items-center gap-2 text-sm">
            <CalendarDays size={16} className="shrink-0 text-[var(--text-muted)]" />
            <span className="text-[var(--text)]">
              <span className="tabular-nums font-medium">{dateStr}</span>
              {timeStr && <span className="ml-1 text-[var(--text-muted)]">{timeStr}{endTimeStr ? ` → ${endTimeStr}` : ''}</span>}
            </span>
          </div>

          {/* Team */}
          {teamName && (
            <div className="flex items-center gap-2 text-sm">
              <Users size={16} className="shrink-0 text-[var(--text-muted)]" />
              <span className="text-[var(--text)]">{teamName}</span>
            </div>
          )}

          {/* Location */}
          {event.location && (
            <div className="flex items-center gap-2 text-sm">
              <MapPin size={16} className="shrink-0 text-[var(--text-muted)]" />
              <span className="text-[var(--text)]">{event.location}</span>
            </div>
          )}

          {/* Discipline */}
          {disciplineName && (
            <div className="flex items-center gap-2 text-sm">
              <Target size={16} className="shrink-0 text-[var(--text-muted)]" />
              <span className="text-[var(--text)]">{disciplineName}</span>
            </div>
          )}

          {/* Plan */}
          {planTitle && (
            <div className="flex items-center gap-2 text-sm">
              <BookOpen size={16} className="shrink-0 text-[var(--text-muted)]" />
              <span className="text-[var(--text)]">{planTitle}</span>
            </div>
          )}

          {/* End time as separate row if present */}
          {endValue && endValue !== event.start_datetime && (
            <div className="flex items-center gap-2 text-sm">
              <Clock size={16} className="shrink-0 text-[var(--text-muted)]" />
              <span className="text-[var(--text)]">
                Kết thúc: {endTimeStr || endValue.slice(0, 10)}
              </span>
            </div>
          )}
        </div>

        {/* Footer note */}
        <div className="text-xs text-[var(--text-faint)]">
          ID sự kiện: #{event.id}
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={onClose}>Đóng</Button>
        </div>
      </div>
    </Modal>
  );
}
