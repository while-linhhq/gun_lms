// Calendar: month grid with layered events (training/competition/plan). Create events.
import { useState } from 'react';
import {
  startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval,
  format, isSameMonth, isSameDay, addMonths, parseISO,
} from 'date-fns';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useList, useCreate } from '@/lib/hooks';
import type { ScheduleEventRow, DisciplineRow } from '@/lib/types';
import {
  Card, PageHeader, Button, Input, Select, Label, Modal, Badge, Spinner,
} from '@/components/ui';

const TYPE_META: Record<string, { label: string; color: string; badge: 'blue' | 'red' | 'green' | 'amber' | 'gray' }> = {
  training: { label: 'Tập luyện', color: '#2563eb', badge: 'blue' },
  competition: { label: 'Thi đấu', color: '#dc2626', badge: 'red' },
  rest: { label: 'Nghỉ', color: '#16a34a', badge: 'green' },
  other: { label: 'Khác', color: '#d97706', badge: 'amber' },
};

export function CalendarPage() {
  const [cursor, setCursor] = useState(new Date());
  const [filter, setFilter] = useState<string>('all');
  const { data: events, isLoading } = useList<ScheduleEventRow>('scheduleEvents');
  const { data: disciplines } = useList<DisciplineRow>('disciplines');
  const create = useCreate<ScheduleEventRow>('scheduleEvents');

  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ event_type: 'training', title: '', date: '', time: '07:30', location: '', discipline_id: 0 });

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

  const submit = async () => {
    if (!f.title.trim() || !f.date) return;
    const meta = TYPE_META[f.event_type] ?? TYPE_META.other;
    await create.mutateAsync({
      event_type: f.event_type,
      title: f.title,
      start_datetime: `${f.date}T${f.time}`,
      location: f.location || null,
      discipline_id: f.discipline_id || null,
      color: meta.color,
    });
    setOpen(false);
    setF({ event_type: 'training', title: '', date: '', time: '07:30', location: '', discipline_id: 0 });
  };

  return (
    <div>
      <PageHeader
        title="Lịch trình"
        subtitle="Thời khóa biểu tập luyện, thi đấu và giáo án"
        actions={<Button variant="primary" onClick={() => setOpen(true)}><Plus size={16} /> Thêm sự kiện</Button>}
      />

      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Button onClick={() => setCursor(addMonths(cursor, -1))}><ChevronLeft size={16} /></Button>
          <div className="min-w-40 text-center font-medium">{format(cursor, 'MM / yyyy')}</div>
          <Button onClick={() => setCursor(addMonths(cursor, 1))}><ChevronRight size={16} /></Button>
          <Button onClick={() => setCursor(new Date())}>Hôm nay</Button>
        </div>
        <div className="flex items-center gap-2">
          {Object.entries(TYPE_META).map(([k, v]) => (
            <span key={k} className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: v.color }} />{v.label}
            </span>
          ))}
          <Select className="ml-2 w-32" value={filter} onChange={(e) => setFilter(e.target.value)}>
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
                  className={`min-h-24 border-b border-r border-[var(--border)] p-1.5 ${inMonth ? '' : 'bg-[var(--bg-subtle)] opacity-60'}`}
                >
                  <div className={`mb-1 text-xs ${today ? 'flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-white' : 'text-[var(--text-muted)]'}`}>
                    {format(day, 'd')}
                  </div>
                  <div className="space-y-1">
                    {dayEvents.slice(0, 3).map((e) => (
                      <div
                        key={e.id}
                        className="truncate rounded px-1.5 py-0.5 text-[11px] text-white"
                        style={{ background: e.color ?? '#2563eb' }}
                        title={e.title}
                      >
                        {e.title}
                      </div>
                    ))}
                    {dayEvents.length > 3 && (
                      <div className="text-[10px] text-[var(--text-muted)]">+{dayEvents.length - 3} khác</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Thêm sự kiện">
        <div className="space-y-3">
          <div><Label>Tiêu đề</Label><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          <div>
            <Label>Loại</Label>
            <Select value={f.event_type} onChange={(e) => setF({ ...f, event_type: e.target.value })}>
              {Object.entries(TYPE_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Ngày</Label><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
            <div><Label>Giờ</Label><Input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></div>
          </div>
          <div><Label>Địa điểm</Label><Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></div>
          <div>
            <Label>Nội dung (tùy chọn)</Label>
            <Select value={f.discipline_id} onChange={(e) => setF({ ...f, discipline_id: Number(e.target.value) })}>
              <option value={0}>— Không gắn —</option>
              {disciplines?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setOpen(false)}>Hủy</Button>
            <Button variant="primary" onClick={submit}>Lưu</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
