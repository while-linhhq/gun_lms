// Tab Thống kê trong Quản lý đội — biểu đồ tổng quan phạm vi đội.
import { useQuery } from '@tanstack/react-query';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, Cell,
} from 'recharts';
import {
  Users, CalendarDays, Percent, Package, TrendingUp, TrendingDown,
} from 'lucide-react';
import { ipc } from '@/lib/ipc';
import type { TeamDashboardStats, SessionRow } from '@/lib/types';
import { Card, Spinner, ProgressBar, Badge } from '@/components/ui';

const C = {
  blue: '#0081c8',
  gold: '#f2b01e',
  green: '#009f3d',
  red: '#ee334e',
  yellow: '#fcb131',
  text: '#0d1b34',
  muted: '#5c6b85',
  border: '#dde5f0',
  surface: '#ffffff',
};

const tooltipStyle = {
  backgroundColor: C.surface,
  border: `1px solid ${C.border}`,
  borderRadius: 10,
  boxShadow: '0 4px 16px rgba(13,27,52,0.10)',
  fontSize: 12,
  color: C.text,
};

function ChartTitle({ children, sub }: { children: React.ReactNode; sub?: string }) {
  return (
    <div className="mb-4">
      <h3 className="text-[13px] font-bold uppercase tracking-[0.12em] text-[var(--text)]">{children}</h3>
      {sub && <p className="mt-0.5 text-xs text-[var(--text-muted)]">{sub}</p>}
    </div>
  );
}

function StatCard({
  icon: Icon, label, value, suffix, color, progress,
}: {
  icon: typeof Users; label: string; value: string | number; suffix?: string;
  color: string; progress?: number;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between">
        <div
          className="flex h-10 w-10 items-center justify-center rounded-xl"
          style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}
        >
          <Icon size={20} />
        </div>
        <span className="text-[10px] font-bold uppercase tracking-widest text-[var(--text-faint)]">{label}</span>
      </div>
      <div className="mt-3 text-[2rem] font-extrabold leading-none tabular-nums text-[var(--text)]">
        {value}
        {suffix && <span className="ml-1 text-base font-semibold text-[var(--text-muted)]">{suffix}</span>}
      </div>
      {progress !== undefined && (
        <div className="mt-3">
          <ProgressBar value={progress} color="gold" />
        </div>
      )}
    </Card>
  );
}

function EmptyChart({ height = 220 }: { height?: number }) {
  return (
    <div className="flex items-center justify-center text-sm text-[var(--text-muted)]" style={{ height }}>
      Chưa có dữ liệu
    </div>
  );
}

export function TeamStatsTab({
  teamId,
  sessions,
}: {
  teamId: number;
  sessions: (SessionRow & { discipline_name?: string | null })[];
}) {
  const { data, isLoading } = useQuery({
    queryKey: ['analytics', 'teamDashboard', teamId],
    queryFn: () => ipc<TeamDashboardStats>('analytics:teamDashboard', teamId),
    enabled: teamId > 0,
    staleTime: 30_000,
  });

  if (isLoading || !data) return <Spinner />;

  const attChartData = data.attendanceByWeek.map((r) => ({
    ...r,
    week: r.week.replace(/^\d{4}-/, ''),
  }));

  const scoreChartData = data.scoreByDiscipline.map((r) => ({
    name: r.discipline_name.length > 16 ? `${r.discipline_name.slice(0, 15)}…` : r.discipline_name,
    fullName: r.discipline_name,
    avg: r.avg_score,
    pct: r.max_score ? Math.round((r.avg_score / r.max_score) * 100) : r.avg_score,
    max: r.max_score ?? 100,
  }));

  const memberChartData = data.memberScores
    .filter((m) => m.avg_score != null)
    .map((m) => ({
      name: m.full_name.length > 12 ? `${m.full_name.slice(0, 11)}…` : m.full_name,
      fullName: m.full_name,
      avg: m.avg_score ?? 0,
      best: m.best_score ?? 0,
      attendance: m.attendance_rate,
    }));

  const sessionMonthData = data.sessionsByMonth.map((r) => ({
    month: r.month.slice(5),
    count: r.count,
  }));

  const recent = sessions.slice(0, 5);

  return (
    <div className="space-y-5 pb-4">
      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Users} label="Thành viên" value={data.memberCount} color={C.blue} />
        <StatCard icon={CalendarDays} label="Buổi tập" value={data.sessionCount} color={C.green} />
        <StatCard icon={Percent} label="Chuyên cần" value={data.attendanceRate} suffix="%" color={C.gold} progress={data.attendanceRate} />
        <StatCard icon={Package} label="Đạn tháng này" value={data.ammoThisMonth} suffix="viên" color={C.red} />
      </div>

      {/* Row 1: attendance + sessions frequency */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="p-5">
          <ChartTitle sub="8 tuần gần nhất (lượt điểm danh)">Chuyên cần theo tuần</ChartTitle>
          {attChartData.length === 0 ? <EmptyChart /> : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={attChartData} barCategoryGap="28%" barGap={2}>
                <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
                <XAxis dataKey="week" tick={{ fontSize: 11, fill: C.muted }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: C.muted }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                <Bar dataKey="present" name="Có mặt" fill={C.green} radius={[4, 4, 0, 0]} />
                <Bar dataKey="late" name="Muộn" fill={C.yellow} radius={[4, 4, 0, 0]} />
                <Bar dataKey="absent" name="Vắng" fill={C.red} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card className="p-5">
          <ChartTitle sub="6 tháng gần nhất">Tần suất buổi tập</ChartTitle>
          {sessionMonthData.length === 0 ? <EmptyChart /> : (
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={sessionMonthData}>
                <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: C.muted }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: C.muted }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => [`${v} buổi`, 'Buổi tập']} />
                <Line type="monotone" dataKey="count" name="Buổi tập" stroke={C.blue} strokeWidth={2.5} dot={{ r: 4, fill: C.blue }} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>

      {/* Row 2: score by discipline + ammo */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="p-5">
          <ChartTitle sub="Điểm TB theo nội dung bắn của đội">Hiệu suất theo nội dung</ChartTitle>
          {scoreChartData.length === 0 ? <EmptyChart /> : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={scoreChartData} layout="vertical" margin={{ left: 8, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={C.border} horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: C.muted }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 11, fill: C.muted }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v: number, _n, p) => [`${v} điểm (${(p?.payload as { pct?: number })?.pct ?? 0}% max)`, 'Điểm TB']}
                  labelFormatter={(_l, p) => (p?.[0]?.payload as { fullName?: string })?.fullName ?? ''}
                />
                <Bar dataKey="avg" name="Điểm TB" radius={[0, 4, 4, 0]}>
                  {scoreChartData.map((_, i) => (
                    <Cell key={i} fill={[C.blue, C.gold, C.green, C.red][i % 4]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card className="p-5">
          <ChartTitle sub="6 tháng gần nhất (viên)">Tiêu thụ đạn</ChartTitle>
          {data.ammoByMonth.length === 0 ? <EmptyChart /> : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={data.ammoByMonth} barCategoryGap="30%" barGap={3}>
                <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: C.muted }} axisLine={false} tickLine={false} tickFormatter={(v) => String(v).slice(5)} />
                <YAxis tick={{ fontSize: 11, fill: C.muted }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                <Bar dataKey="live_ammo" name="Đạn thật" fill={C.red} radius={[4, 4, 0, 0]} />
                <Bar dataKey="dry_fire" name="Bắn khô" fill={C.blue} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>

      {/* Row 3: member ranking + trends */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="p-5">
          <ChartTitle sub="Điểm trung bình từng VĐV trong đội">Xếp hạng thành viên</ChartTitle>
          {memberChartData.length === 0 ? <EmptyChart /> : (
            <ResponsiveContainer width="100%" height={Math.max(180, memberChartData.length * 36)}>
              <BarChart data={memberChartData} layout="vertical" margin={{ left: 4, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={C.border} horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: C.muted }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={96} tick={{ fontSize: 11, fill: C.muted }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v: number) => [`${v} điểm`, 'Điểm TB']}
                  labelFormatter={(_l, p) => (p?.[0]?.payload as { fullName?: string })?.fullName ?? ''}
                />
                <Bar dataKey="avg" name="Điểm TB" fill={C.gold} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card className="p-5">
          <ChartTitle sub="So sánh điểm đầu vs điểm gần nhất">Tiến bộ &amp; cần chú ý</ChartTitle>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--ring-green)]">
                <TrendingUp size={14} /> Tiến bộ
              </div>
              {data.topImproved.length === 0 ? (
                <p className="text-sm text-[var(--text-muted)]">Chưa đủ dữ liệu.</p>
              ) : (
                <div className="space-y-2">
                  {data.topImproved.map((t) => (
                    <div key={`${t.athlete_id}-${t.discipline_id}`} className="rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-sm">
                      <div className="font-medium">{t.full_name}</div>
                      <div className="text-xs text-[var(--text-muted)]">{t.discipline_name}</div>
                      <div className="mt-1"><Badge color="green">+{t.delta} điểm</Badge></div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--ring-red)]">
                <TrendingDown size={14} /> Cần chú ý
              </div>
              {data.topDeclined.length === 0 ? (
                <p className="text-sm text-[var(--text-muted)]">Không có VĐV giảm điểm.</p>
              ) : (
                <div className="space-y-2">
                  {data.topDeclined.map((t) => (
                    <div key={`${t.athlete_id}-${t.discipline_id}`} className="rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-sm">
                      <div className="font-medium">{t.full_name}</div>
                      <div className="text-xs text-[var(--text-muted)]">{t.discipline_name}</div>
                      <div className="mt-1"><Badge color="red">{t.delta} điểm</Badge></div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Card>
      </div>

      {/* Member attendance table */}
      <Card className="p-5">
        <ChartTitle sub="Chuyên cần &amp; điểm TB từng VĐV">Bảng thành viên</ChartTitle>
        {data.memberScores.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)]">Chưa có thành viên.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-left text-xs uppercase tracking-wide text-[var(--text-muted)]">
                  <th className="px-3 py-2">VĐV</th>
                  <th className="px-3 py-2 text-right">Buổi</th>
                  <th className="px-3 py-2 text-right">Chuyên cần</th>
                  <th className="px-3 py-2 text-right">Điểm TB</th>
                  <th className="px-3 py-2 text-right">Cao nhất</th>
                </tr>
              </thead>
              <tbody>
                {data.memberScores.map((m) => (
                  <tr key={m.athlete_id} className="border-b border-[var(--border)] last:border-0">
                    <td className="px-3 py-2.5 font-medium">{m.full_name}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[var(--text-muted)]">{m.session_count}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{m.attendance_rate}%</td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{m.avg_score ?? '—'}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[var(--text-muted)]">{m.best_score ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Recent sessions */}
      <Card className="p-4">
        <ChartTitle>Buổi tập gần đây</ChartTitle>
        {recent.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)]">Chưa có buổi tập.</p>
        ) : (
          <div className="space-y-2">
            {recent.map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-sm">
                <div>
                  <span className="font-medium">{s.title || 'Buổi tập'}</span>
                  {s.discipline_name && (
                    <span className="ml-2 text-xs text-[var(--text-muted)]">{s.discipline_name}</span>
                  )}
                </div>
                <span className="tabular-nums text-[var(--text-muted)]">{s.session_date}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
