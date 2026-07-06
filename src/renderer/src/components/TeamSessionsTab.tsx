import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Plus, Trash2, FilterX, CalendarClock, CheckCircle2,
  Sparkles, ClipboardList, Users, SlidersHorizontal, ChevronDown,
} from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useList } from '@/lib/hooks';
import {
  attendanceSummary,
  getSessionStatus,
  type SessionLifecycleStatus,
} from '@/lib/session-status';
import type { DisciplineRow, SessionRow, TrainingPlanRow } from '@/lib/types';
import { Badge, Button, Card, EmptyState, Input, Label, Select, cn } from '@/components/ui';
import { useAppDialog } from '@/lib/app-dialog';

export interface TeamSession extends SessionRow {
  discipline_name?: string | null;
  plan_title?: string | null;
  member_count?: number;
  record_count?: number;
  present_count?: number;
  late_count?: number;
  absent_count?: number;
  scored_count?: number;
}

const STATUS_ICON: Record<SessionLifecycleStatus, typeof CalendarClock> = {
  upcoming: CalendarClock,
  today: Sparkles,
  awaiting_attendance: ClipboardList,
  in_progress: Users,
  completed: CheckCircle2,
};

export function TeamSessionsTab({
  teamId,
  sessions,
  disciplines,
  onCreateSession,
}: {
  teamId: number;
  sessions: TeamSession[];
  disciplines: DisciplineRow[];
  onCreateSession: (disciplineId?: number) => void;
}) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { confirm } = useAppDialog();
  const { data: plans = [] } = useList<TrainingPlanRow>('trainingPlans');
  const teamPlans = plans.filter((p) => p.team_id === teamId);

  const [sidebarDisc, setSidebarDisc] = useState(0);
  const [filterOpen, setFilterOpen] = useState(false);
  const [q, setQ] = useState('');
  const [planFilter, setPlanFilter] = useState(0);
  const [locationFilter, setLocationFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const locations = useMemo(() => {
    const set = new Set(sessions.map((s) => s.location).filter(Boolean) as string[]);
    return [...set].sort();
  }, [sessions]);

  const enriched = useMemo(() =>
    sessions.map((s) => {
      const present = s.present_count ?? 0;
      const late = s.late_count ?? 0;
      const absent = s.absent_count ?? 0;
      const taken = s.record_count ?? 0;
      const members = s.member_count ?? 0;
      return {
        ...s,
        statusMeta: getSessionStatus({
          session_date: s.session_date,
          attendance_count: taken,
          member_count: members,
        }),
        attendanceLabel: attendanceSummary({ present, late, absent, taken, members }),
      };
    }),
  [sessions]);

  const filtered = useMemo(() => {
    const discId = sidebarDisc || 0;
    return enriched.filter((s) => {
      if (discId && s.discipline_id !== discId) return false;
      if (planFilter && s.plan_id !== planFilter) return false;
      if (locationFilter && (s.location ?? '') !== locationFilter) return false;
      if (dateFrom && s.session_date < dateFrom) return false;
      if (dateTo && s.session_date > dateTo) return false;
      if (statusFilter !== 'all' && s.statusMeta.status !== statusFilter) return false;
      if (!q) return true;
      const hay = `${s.title ?? ''} ${s.session_date} ${s.discipline_name ?? ''} ${s.location ?? ''} ${s.plan_title ?? ''}`.toLowerCase();
      return hay.includes(q.toLowerCase());
    });
  }, [enriched, sidebarDisc, planFilter, locationFilter, dateFrom, dateTo, statusFilter, q]);

  const hasActiveFilters = !!(q || planFilter || locationFilter || dateFrom || dateTo || statusFilter !== 'all');

  const clearFilters = () => {
    setQ('');
    setPlanFilter(0);
    setLocationFilter('');
    setDateFrom('');
    setDateTo('');
    setStatusFilter('all');
  };

  const remove = async (session: TeamSession) => {
    if (!(await confirm({
      message: `Xóa buổi tập "${session.title || session.session_date}"?`,
      danger: true,
      confirmLabel: 'Xóa',
    }))) return;
    await ipc('sessions:delete', session.id);
    await qc.invalidateQueries({ queryKey: ['teams', 'sessions', teamId] });
    await qc.invalidateQueries({ queryKey: ['teams'] });
    await qc.invalidateQueries({ queryKey: ['scheduleEvents'] });
  };

  if (disciplines.length === 0) {
    return (
      <EmptyState
        title="Chưa có nội dung luyện tập"
        hint="Tạo nội dung bắn cho đội trước, sau đó tạo buổi tập."
      />
    );
  }

  return (
    <div className="space-y-3">
      {/* Thanh công cụ gọn — HLV thấy danh sách trước, lọc khi cần */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-[var(--text-muted)]">{filtered.length}/{sessions.length} buổi</span>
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
        </div>
        <Button className="h-9" onClick={() => onCreateSession(sidebarDisc || undefined)}>
          <Plus size={15} /> Tạo buổi tập
        </Button>
      </div>

      {filterOpen && (
        <Card className="p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2 lg:col-span-1">
              <Label className="text-xs">Tìm kiếm</Label>
              <Input className="h-9" placeholder="Tên buổi, địa điểm..." value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Từ ngày</Label>
              <Input className="h-9" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Đến ngày</Label>
              <Input className="h-9" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Giáo án</Label>
              <Select className="h-9" value={planFilter} onChange={(e) => setPlanFilter(Number(e.target.value))}>
                <option value={0}>Tất cả</option>
                {teamPlans.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </Select>
            </div>
            <div>
              <Label className="text-xs">Địa điểm</Label>
              <Select className="h-9" value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)}>
                <option value="">Tất cả</option>
                {locations.map((loc) => <option key={loc} value={loc}>{loc}</option>)}
              </Select>
            </div>
            <div>
              <Label className="text-xs">Trạng thái</Label>
              <Select className="h-9" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">Tất cả</option>
                <option value="today">Hôm nay — chưa điểm danh</option>
                <option value="upcoming">Sắp tới</option>
                <option value="completed">Đã diễn ra</option>
                <option value="awaiting_attendance">Chờ điểm danh</option>
                <option value="in_progress">Đang điểm danh</option>
              </Select>
            </div>
          </div>
        </Card>
      )}

      {/* Sidebar nội dung + bảng buổi tập — cùng hàng ngang */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(200px,240px)_minmax(0,1fr)]">
        <Card className="h-fit overflow-hidden">
          <div className="border-b border-[var(--border)] px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
            Nội dung luyện tập
          </div>
          <div className="divide-y divide-[var(--border)]">
            <button
              type="button"
              className={cn(
                'flex w-full items-center justify-between px-3 py-3 text-left text-sm transition-colors',
                sidebarDisc === 0 ? 'bg-[var(--bg-subtle)] font-semibold text-[var(--text)]' : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]',
              )}
              onClick={() => setSidebarDisc(0)}
            >
              Tất cả
              <Badge color={sidebarDisc === 0 ? 'blue' : 'gray'}>{sessions.length}</Badge>
            </button>
            {disciplines.map((d) => {
              const count = sessions.filter((s) => s.discipline_id === d.id).length;
              const active = sidebarDisc === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  className={cn(
                    'flex w-full items-center justify-between gap-2 px-3 py-3 text-left text-sm transition-colors',
                    active ? 'bg-[var(--bg-subtle)] font-semibold text-[var(--text)]' : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]',
                  )}
                  onClick={() => setSidebarDisc(d.id)}
                >
                  <span className="truncate" title={d.name}>{d.name}</span>
                  <Badge color={active ? 'blue' : 'gray'}>{count}</Badge>
                </button>
              );
            })}
          </div>
        </Card>

        {filtered.length === 0 ? (
          <EmptyState title="Không có buổi tập" hint={sessions.length ? 'Thử đổi bộ lọc.' : 'Tạo buổi tập đầu tiên.'} />
        ) : (
          <Card className="min-w-0 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-left text-xs uppercase tracking-wide text-[var(--text-muted)]">
                  <th className="whitespace-nowrap px-3 py-3 font-semibold">Trạng thái</th>
                  <th className="whitespace-nowrap px-3 py-3 font-semibold">Ngày</th>
                  <th className="whitespace-nowrap px-3 py-3 font-semibold">Buổi tập</th>
                  <th className="whitespace-nowrap px-3 py-3 font-semibold">Nội dung</th>
                  <th className="whitespace-nowrap px-3 py-3 font-semibold">Giáo án</th>
                  <th className="whitespace-nowrap px-3 py-3 font-semibold">Địa điểm</th>
                  <th className="w-11 shrink-0 px-1 py-3" aria-label="Thao tác" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => {
                  const Icon = STATUS_ICON[s.statusMeta.status];
                  return (
                    <tr
                      key={s.id}
                      className="group cursor-pointer border-b border-[var(--border)] last:border-0 hover:brightness-[0.98]"
                      style={{
                        background: s.statusMeta.rowTint ?? 'transparent',
                        boxShadow: `inset 3px 0 0 ${s.statusMeta.dotColor}`,
                      }}
                      onClick={() => nav(`/sessions/${s.id}`, { state: { from: 'team', teamTab: 'sessions', teamId } })}
                    >
                      <td className="max-w-[180px] whitespace-nowrap px-3 py-3">
                        <span className="inline-flex max-w-full items-center gap-1.5">
                          <Badge color={s.statusMeta.color}>
                            <span className="inline-flex items-center gap-1">
                              <Icon size={12} />
                              {s.statusMeta.label}
                            </span>
                          </Badge>
                          {s.attendanceLabel && (
                            <span className="truncate text-[11px] text-[var(--text-muted)]" title={s.attendanceLabel}>
                              {s.attendanceLabel}
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 tabular-nums font-medium">{s.session_date}</td>
                      <td className="max-w-[160px] truncate whitespace-nowrap px-3 py-3 font-semibold" title={s.title || 'Buổi tập'}>
                        {s.title || 'Buổi tập'}
                      </td>
                      <td className="max-w-[140px] truncate whitespace-nowrap px-3 py-3 text-xs font-semibold text-blue-700" title={s.discipline_name ?? undefined}>
                        {s.discipline_name || '—'}
                      </td>
                      <td className="max-w-[130px] truncate whitespace-nowrap px-3 py-3 text-[var(--text-muted)]" title={s.plan_title ?? undefined}>
                        {s.plan_title || '—'}
                      </td>
                      <td className="max-w-[120px] truncate whitespace-nowrap px-3 py-3 text-[var(--text-muted)]" title={s.location ?? undefined}>
                        {s.location || '—'}
                      </td>
                      <td className="w-11 shrink-0 px-1 py-3">
                        <button
                          className={cn(
                            'flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-faint)]',
                            'opacity-80 hover:bg-red-50 hover:text-[var(--ring-red)] group-hover:opacity-100',
                          )}
                          title="Xóa buổi tập"
                          onClick={(e) => { e.stopPropagation(); void remove(s); }}
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        )}
      </div>
    </div>
  );
}
