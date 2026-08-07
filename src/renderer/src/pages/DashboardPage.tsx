// Dashboard: Olympic-themed with recharts visualizations.
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  BarChart, Bar, LineChart, Line, RadarChart, Radar, PolarGrid,
  PolarAngleAxis, PolarRadiusAxis, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, Cell, ReferenceLine,
} from 'recharts';
import {
  TrendingUp, TrendingDown, Users, Target, Percent, Package,
  AlertTriangle, Medal, Database, Upload, Trash2, type LucideIcon,
} from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useAppDialog } from '@/lib/app-dialog';
import type {
  DashboardStats,
  AttendanceWeek,
  AmmoMonth,
  ScoreDiscipline,
  SelectionDashboardStats,
} from '@/lib/types';
import {
  Card, HeroCard, PageHeader, Spinner, Badge, Button, ProgressBar,
} from '@/components/ui';

// ─── Design tokens (mirrors CSS vars — recharts needs raw values) ───────────
const C = {
  navy:    '#0b1f3a',
  blue:    '#0081c8',
  gold:    '#f2b01e',
  green:   '#009f3d',
  red:     '#ee334e',
  yellow:  '#fcb131',
  text:    '#0d1b34',
  muted:   '#5c6b85',
  border:  '#dde5f0',
  surface: '#ffffff',
};

// ─── Tooltip shared style ────────────────────────────────────────────────────
const tooltipStyle = {
  backgroundColor: C.surface,
  border: `1px solid ${C.border}`,
  borderRadius: 10,
  boxShadow: '0 4px 16px rgba(13,27,52,0.10)',
  fontSize: 12,
  color: C.text,
};

// ─── StatCard ────────────────────────────────────────────────────────────────
interface StatCardProps {
  icon: LucideIcon;
  label: string;
  value: string | number;
  suffix?: string;
  iconBg: string;
  iconColor: string;
  progress?: number;
  progressColor?: 'blue' | 'gold' | 'green' | 'red';
  sub?: string;
}

function StatCard({ icon: Icon, label, value, suffix, iconBg, iconColor, progress, progressColor = 'blue', sub }: StatCardProps) {
  return (
    <HeroCard className="p-5">
      <div className="flex items-start justify-between">
        <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${iconBg}`}>
          <Icon size={20} className={iconColor} />
        </div>
        <span className="text-[10px] font-bold uppercase tracking-widest text-[var(--text-faint)]">
          {label}
        </span>
      </div>
      <div className="mt-3 tabular text-[2.2rem] font-extrabold leading-none tracking-tight text-[var(--text)]">
        {value}
        {suffix && <span className="ml-1.5 text-base font-semibold text-[var(--text-muted)]">{suffix}</span>}
      </div>
      {sub && <p className="mt-1 text-xs text-[var(--text-faint)]">{sub}</p>}
      {progress !== undefined && (
        <div className="mt-3">
          <ProgressBar value={progress} color={progressColor} />
          <p className="mt-1 text-right text-[11px] font-semibold text-[var(--text-faint)]">{progress}%</p>
        </div>
      )}
    </HeroCard>
  );
}

// ─── Section header ──────────────────────────────────────────────────────────
function ChartTitle({ children, sub }: { children: React.ReactNode; sub?: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-[13px] font-bold uppercase tracking-[0.12em] text-[var(--text)]">
        {children}
      </h2>
      {sub && <p className="mt-0.5 text-xs text-[var(--text-muted)]">{sub}</p>}
    </div>
  );
}

// ─── Custom tooltip for BarChart ─────────────────────────────────────────────
function AttTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div style={tooltipStyle} className="px-3 py-2">
      <p className="mb-1 text-[11px] font-bold text-[var(--text-muted)]">Tuần {label}</p>
      {payload.map((p: any) => (
        <p key={p.name} className="text-xs" style={{ color: p.color }}>
          {p.name}: <span className="font-bold">{p.value}</span>
        </p>
      ))}
    </div>
  );
}

function AmmoTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  const total = payload.reduce((s: number, p: any) => s + (p.value ?? 0), 0);
  return (
    <div style={tooltipStyle} className="px-3 py-2">
      <p className="mb-1 text-[11px] font-bold text-[var(--text-muted)]">{label}</p>
      {payload.map((p: any) => (
        <p key={p.name} className="text-xs" style={{ color: p.color }}>
          {p.name}: <span className="font-bold">{p.value}</span>
        </p>
      ))}
      <p className="mt-1 border-t border-[var(--border)] pt-1 text-xs font-bold text-[var(--text)]">
        Tổng: {total}
      </p>
    </div>
  );
}

// ─── Main ────────────────────────────────────────────────────────────────────
export function DashboardPage() {
  const { confirm } = useAppDialog();
  const resetDb = async () => {
    if (await confirm({
      message: 'Bạn có chắc chắn muốn XÓA TOÀN BỘ dữ liệu hiện tại và reset về dữ liệu mẫu không?',
      danger: true,
      confirmLabel: 'Reset',
    })) {
      await ipc('dev:reset');
      window.location.reload();
    }
  };

  const wipeDb = async () => {
    if (await confirm({
      message: 'Làm sạch sẽ XÓA TOÀN BỘ dữ liệu đã nhập (VĐV, buổi tập, thi tuyển, …) và để lại phần mềm trống. Dữ liệu mẫu chỉ để hướng dẫn, sẽ bị xóa. Hãy Sao lưu trước nếu cần giữ dữ liệu.\n\nBạn có chắc chắn không?',
      danger: true,
      confirmLabel: 'Làm sạch',
    })) {
      try {
        await ipc('app:wipe');
        window.location.reload();
      } catch (err) {
        alert(err instanceof Error ? err.message : 'Làm sạch thất bại');
      }
    }
  };

  const importBackup = async () => {
    if (!(await confirm({
      message: 'Import sẽ THAY THẾ toàn bộ dữ liệu hiện tại bằng dữ liệu từ file sao lưu. Bạn có chắc chắn không?',
      danger: true,
      confirmLabel: 'Import',
    }))) return;
    try {
      const res = await ipc<{ ok: boolean; error?: string; canceled?: boolean }>('backup:import');
      if (res?.error) alert(res.error);
      else if (!res?.canceled && res?.ok) window.location.reload();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Import thất bại');
    }
  };

  const seed = useQuery({
    queryKey: ['dev', 'seed'],
    queryFn: () => ipc<{ seeded: boolean }>('dev:seed'),
    staleTime: Infinity,
  });
  const enabled = !seed.isLoading;

  const { data, isLoading } = useQuery({
    queryKey: ['analytics', 'dashboard', seed.dataUpdatedAt],
    queryFn: () => ipc<DashboardStats>('analytics:dashboard'),
    enabled,
  });

  const { data: attData = [] } = useQuery({
    queryKey: ['analytics', 'attendanceByWeek'],
    queryFn: () => ipc<AttendanceWeek[]>('analytics:attendanceByWeek'),
    enabled,
  });

  const { data: ammoData = [] } = useQuery({
    queryKey: ['analytics', 'ammoByMonth'],
    queryFn: () => ipc<AmmoMonth[]>('analytics:ammoByMonth'),
    enabled,
  });

  const { data: scoreData = [] } = useQuery({
    queryKey: ['analytics', 'scoreByDiscipline'],
    queryFn: () => ipc<ScoreDiscipline[]>('analytics:scoreByDiscipline'),
    enabled,
  });

  const {
    data: selectionStats,
    isLoading: selectionLoading,
    isError: selectionError,
    refetch: refetchSelection,
  } = useQuery({
    queryKey: ['analytics', 'selectionDashboard'],
    queryFn: () => ipc<SelectionDashboardStats>('analytics:selectionDashboard'),
    enabled,
  });

  if (isLoading && !data) return <Spinner />;

  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center">
        <AlertTriangle size={32} className="mb-4 text-[var(--ring-red)]" />
        <h2 className="mb-2 text-lg font-bold text-[var(--text)]">Không thể tải dữ liệu Dashboard</h2>
        <p className="mb-6 text-sm text-[var(--text-muted)]">
          Cấu trúc cơ sở dữ liệu hiện tại có thể không khớp với phiên bản ứng dụng (chưa reset schema).
        </p>
        <Button variant="danger" onClick={() => void resetDb()}>
          Reset Dữ liệu mẫu
        </Button>
      </div>
    );
  }

  // Format attendance weeks — strip year prefix for display
  const attChartData = attData.map((r) => ({
    ...r,
    week: r.week.replace(/^\d{4}-/, ''),
    total: r.present + r.absent + r.late,
  }));

  // Score chart: pct of max_score for radar, raw for bar
  const scoreChartData = scoreData.map((r) => ({
    discipline: r.discipline_name.length > 14
      ? r.discipline_name.slice(0, 13) + '…'
      : r.discipline_name,
    fullName: r.discipline_name,
    avg: r.avg_score,
    pct: r.max_score ? Math.round((r.avg_score / r.max_score) * 100) : r.avg_score,
    max: r.max_score ?? 100,
    athletes: r.athlete_count,
  }));

  // Trend sparkline data for top improved — first 3
  const sparkAthletes = data.topImproved.slice(0, 3);

  return (
    <div className="space-y-6 pb-8">
      {/* ── Header ── */}
      <PageHeader
        title="Tổng quan"
        actions={
          <div className="flex gap-2">
            {import.meta.env.DEV && (
              <Button variant="danger" onClick={() => void resetDb()}>
                Reset Dữ liệu mẫu
              </Button>
            )}
            <Button variant="danger" onClick={() => void wipeDb()}>
              <Trash2 size={14} />
              Làm sạch dữ liệu
            </Button>
            <Button variant="gold" onClick={() => ipc('backup:export')}>
              <Database size={14} />
              Sao lưu
            </Button>
            <Button variant="default" onClick={() => void importBackup()}>
              <Upload size={14} />
              Import
            </Button>
          </div>
        }
      />

      {/* ── Hero stat cards ── */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          icon={Users} label="VĐV đang tập"
          value={data.athleteCount}
          sub={`${data.sessionCount} buổi tập đã ghi`}
          iconBg="bg-[var(--ring-blue)]/12" iconColor="text-[var(--ring-blue)]"
        />
        <StatCard
          icon={Target} label="Tổng buổi tập"
          value={data.sessionCount}
          iconBg="bg-[var(--ring-green)]/12" iconColor="text-[var(--ring-green)]"
        />
        <StatCard
          icon={Percent} label="Tỷ lệ chuyên cần"
          value={data.attendanceRate} suffix="%"
          progress={Number(data.attendanceRate)} progressColor="gold"
          iconBg="bg-[var(--gold)]/12" iconColor="text-[var(--gold-deep)]"
        />
        <StatCard
          icon={Package} label="Đạn tháng này"
          value={data.ammoThisMonth} suffix="viên"
          iconBg="bg-[var(--ring-red)]/12" iconColor="text-[var(--ring-red)]"
        />
      </div>

      {/* ── Selection analytics ── */}
      <section>
        <ChartTitle sub="Tổng hợp kết quả các kỳ thi tuyển">Thi tuyển</ChartTitle>
        {selectionLoading ? (
          <Card className="min-h-36">
            <Spinner />
          </Card>
        ) : selectionError || !selectionStats ? (
          <Card className="flex min-h-36 flex-col items-center justify-center gap-3 p-5 text-center">
            <p className="text-sm font-semibold text-[var(--text-muted)]">Không thể tải dữ liệu thi tuyển</p>
            <Button variant="default" size="sm" onClick={() => void refetchSelection()}>
              Thử lại
            </Button>
          </Card>
        ) : (
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard
              icon={Medal}
              label="Số kỳ thi có điểm"
              value={selectionStats.scored_exam_count}
              iconBg="bg-[var(--ring-blue)]/12"
              iconColor="text-[var(--ring-blue)]"
            />
            <StatCard
              icon={Users}
              label="Lượt VĐV đã chấm"
              value={selectionStats.scored_attempt_count}
              iconBg="bg-[var(--ring-green)]/12"
              iconColor="text-[var(--ring-green)]"
            />
            <StatCard
              icon={Target}
              label="Tỷ lệ đạt"
              value={selectionStats.pass_rate === null ? '—' : selectionStats.pass_rate}
              suffix={selectionStats.pass_rate === null ? undefined : "%"}
              iconBg="bg-[var(--gold)]/12"
              iconColor="text-[var(--gold-deep)]"
            />
            <StatCard
              icon={Percent}
              label="Điểm trung bình"
              value={selectionStats.average_percentage === null ? '—' : selectionStats.average_percentage}
              suffix={selectionStats.average_percentage === null ? undefined : "%"}
              iconBg="bg-[var(--ring-red)]/12"
              iconColor="text-[var(--ring-red)]"
            />
          </div>
        )}
      </section>

      {/* ── Low stock alert ── */}
      {data.lowStock.length > 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100">
            <AlertTriangle size={16} className="text-amber-600" />
          </div>
          <div>
            <p className="text-sm font-bold text-amber-800">Cảnh báo tồn kho thấp</p>
            <ul className="mt-1 space-y-0.5 text-sm text-amber-700">
              {data.lowStock.map((r) => (
                <li key={r.id}>
                  <span className="font-semibold">{r.name}</span>: còn {r.current_qty} {r.unit}
                  <span className="ml-1 text-amber-500">(ngưỡng {r.min_qty})</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* ── Charts row 1: Attendance + Ammo ── */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">

        {/* Attendance bar chart */}
        <Card className="p-5">
          <ChartTitle sub="8 tuần gần nhất (lượt / buổi)">
            Chuyên cần theo tuần
          </ChartTitle>
          {attChartData.length === 0 ? (
            <div className="flex h-48 items-center justify-center text-sm text-[var(--text-muted)]">
              Chưa có dữ liệu
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={attChartData} barCategoryGap="28%" barGap={2}>
                <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
                <XAxis dataKey="week" tick={{ fontSize: 11, fill: C.muted }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: C.muted }} axisLine={false} tickLine={false} />
                <Tooltip content={<AttTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                <Bar dataKey="present" name="Có mặt" fill={C.green} radius={[4, 4, 0, 0]} />
                <Bar dataKey="late"    name="Muộn"   fill={C.yellow} radius={[4, 4, 0, 0]} />
                <Bar dataKey="absent"  name="Vắng"   fill={C.red}    radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>

        {/* Ammo line chart */}
        <Card className="p-5">
          <ChartTitle sub="6 tháng gần nhất (viên)">
            Tiêu thụ đạn theo tháng
          </ChartTitle>
          {ammoData.length === 0 ? (
            <div className="flex h-48 items-center justify-center text-sm text-[var(--text-muted)]">
              Chưa có dữ liệu
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={ammoData} barCategoryGap="30%" barGap={3}>
                <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: C.muted }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: C.muted }} axisLine={false} tickLine={false} />
                <Tooltip content={<AmmoTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                <Bar dataKey="live_ammo" name="Đạn thật"  fill={C.blue}   radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>

      {/* ── Charts row 2: Score radar + Top athletes ── */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">

        {/* Score by discipline — radar */}
        <Card className="p-5">
          <ChartTitle sub="Điểm trung bình (% max) theo nội dung">
            Hiệu suất theo nội dung bắn
          </ChartTitle>
          {scoreChartData.length === 0 ? (
            <div className="flex h-48 items-center justify-center text-sm text-[var(--text-muted)]">
              Chưa có dữ liệu
            </div>
          ) : scoreChartData.length < 3 ? (
            /* Fallback: horizontal bar when < 3 disciplines (radar looks bad) */
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={scoreChartData} layout="vertical" barCategoryGap="30%">
                <CartesianGrid strokeDasharray="3 3" stroke={C.border} horizontal={false} />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: C.muted }} axisLine={false} tickLine={false} unit="%" />
                <YAxis type="category" dataKey="discipline" tick={{ fontSize: 11, fill: C.muted }} axisLine={false} tickLine={false} width={100} />
                <Tooltip formatter={(v: number) => [`${v}%`, 'TB/Max']} contentStyle={tooltipStyle} />
                <Bar dataKey="pct" name="% max" radius={[0, 4, 4, 0]}>
                  {scoreChartData.map((_, i) => (
                    <Cell key={i} fill={[C.blue, C.gold, C.green, C.red, C.yellow][i % 5]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <RadarChart data={scoreChartData} margin={{ top: 10, right: 30, bottom: 10, left: 30 }}>
                <PolarGrid stroke={C.border} />
                <PolarAngleAxis dataKey="discipline" tick={{ fontSize: 11, fill: C.muted }} />
                <PolarRadiusAxis angle={90} domain={[0, 100]} tickFormatter={(v: number) => `${v}%`} tick={{ fontSize: 10, fill: C.muted }} />
                <Radar name="TB/Max" dataKey="pct" stroke={C.blue} fill={C.blue} fillOpacity={0.18} strokeWidth={2} dot={{ r: 3, fill: C.blue }} />
                <Tooltip
                  formatter={(v: number, _: string, props: any) => [
                    `${v}% (${props.payload.avg} điểm · ${props.payload.athletes} VĐV)`,
                    props.payload.fullName,
                  ]}
                  contentStyle={tooltipStyle}
                />
              </RadarChart>
            </ResponsiveContainer>
          )}
        </Card>

        {/* Top improved / declined */}
        <div className="flex flex-col gap-4">
          {/* Top improved */}
          <Card className="overflow-hidden p-0">
            <div className="flex items-center gap-2.5 border-b border-[var(--border)] bg-[var(--ring-green)]/5 px-5 py-3">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--ring-green)]/15">
                <TrendingUp size={15} className="text-[var(--ring-green)]" />
              </div>
              <span className="text-sm font-bold">Top tiến bộ</span>
              {data.topImproved.length > 0 && <Badge color="green">{data.topImproved.length} VĐV</Badge>}
            </div>
            <ul className="divide-y divide-[var(--border)]">
              {data.topImproved.length === 0 ? (
                <li className="px-5 py-4 text-center text-sm text-[var(--text-muted)]">Chưa đủ dữ liệu.</li>
              ) : data.topImproved.map((t, i) => (
                <li key={`${t.athlete_id}-${t.discipline_id}`} className="flex items-center gap-3 px-5 py-2.5">
                  <span className="tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ring-green)]/10 text-[11px] font-extrabold text-[var(--ring-green)]">
                    {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link to={`/athletes/${t.athlete_id}`} className="block truncate text-sm font-semibold hover:text-[var(--accent)] hover:underline">
                      {t.full_name}
                    </Link>
                    <span className="text-[11px] text-[var(--text-faint)]">{t.discipline_name}</span>
                  </div>
                  <div className="text-right">
                    <Badge color="green">+{t.delta}</Badge>
                    <p className="mt-0.5 text-[10px] text-[var(--text-faint)]">TB10: {t.avg_last10}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>

          {/* Top declined */}
          <Card className="overflow-hidden p-0">
            <div className="flex items-center gap-2.5 border-b border-[var(--border)] bg-[var(--ring-red)]/5 px-5 py-3">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--ring-red)]/15">
                <TrendingDown size={15} className="text-[var(--ring-red)]" />
              </div>
              <span className="text-sm font-bold">Cảnh báo sa sút</span>
              {data.topDeclined.length > 0 && <Badge color="red">{data.topDeclined.length} VĐV</Badge>}
            </div>
            <ul className="divide-y divide-[var(--border)]">
              {data.topDeclined.length === 0 ? (
                <li className="px-5 py-4 text-center text-sm text-[var(--text-muted)]">Chưa có VĐV sa sút.</li>
              ) : data.topDeclined.map((t) => (
                <li key={`${t.athlete_id}-${t.discipline_id}`} className="flex items-center gap-3 px-5 py-2.5">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ring-red)]/10">
                    <TrendingDown size={12} className="text-[var(--ring-red)]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link to={`/athletes/${t.athlete_id}`} className="block truncate text-sm font-semibold hover:text-[var(--accent)] hover:underline">
                      {t.full_name}
                    </Link>
                    <span className="text-[11px] text-[var(--text-faint)]">{t.discipline_name}</span>
                  </div>
                  <div className="text-right">
                    <Badge color="red">{t.delta}</Badge>
                    <p className="mt-0.5 text-[10px] text-[var(--text-faint)]">TB10: {t.avg_last10}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      {/* ── Sparklines: top 3 improved athletes progress ── */}
      {sparkAthletes.length > 0 && (
        <Card className="p-5">
          <ChartTitle sub="Đường tiến độ điểm số của 3 VĐV tiến bộ nhất">
            Tiến độ cá nhân
          </ChartTitle>
          <div className="grid gap-4 sm:grid-cols-3">
            {sparkAthletes.map((t, idx) => {
              const lineColor = [C.blue, C.gold, C.green][idx];
              const pts = t.points.map((p, i) => ({ x: i + 1, score: p.score, date: p.session_date }));
              const minScore = Math.min(...pts.map((p) => p.score));
              const maxScore = Math.max(...pts.map((p) => p.score));
              const domain: [number, number] = [
                Math.max(0, minScore - 5),
                maxScore + 5,
              ];
              return (
                <div key={`${t.athlete_id}-${t.discipline_id}`} className="rounded-lg bg-[var(--bg-subtle)] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <div>
                      <Link to={`/athletes/${t.athlete_id}`} className="text-sm font-bold hover:underline">
                        {t.full_name}
                      </Link>
                      <p className="text-[11px] text-[var(--text-faint)]">{t.discipline_name}</p>
                    </div>
                    <Badge color="green">+{t.delta}</Badge>
                  </div>
                  {pts.length < 2 ? (
                    <p className="text-xs text-[var(--text-muted)]">Cần ≥2 buổi để vẽ.</p>
                  ) : (
                    <ResponsiveContainer width="100%" height={80}>
                      <LineChart data={pts} margin={{ top: 4, right: 4, bottom: 0, left: -24 }}>
                        <YAxis domain={domain} hide />
                        <XAxis dataKey="x" hide />
                        <ReferenceLine y={t.avg_last10} stroke={lineColor} strokeDasharray="3 2" strokeOpacity={0.4} />
                        <Tooltip
                          formatter={(v: number) => [v, 'Điểm']}
                          labelFormatter={(l) => `Buổi ${l}`}
                          contentStyle={{ ...tooltipStyle, fontSize: 11 }}
                        />
                        <Line
                          type="monotone" dataKey="score"
                          stroke={lineColor} strokeWidth={2.5}
                          dot={{ r: 3, fill: lineColor, strokeWidth: 0 }}
                          activeDot={{ r: 5 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  )}
                  <div className="mt-2 flex justify-between text-[10px] text-[var(--text-faint)]">
                    <span>Đầu: <span className="font-bold text-[var(--text-muted)]">{t.first_score}</span></span>
                    <span>TB10: <span className="font-bold text-[var(--text-muted)]">{t.avg_last10}</span></span>
                    <span>Cuối: <span className="font-bold" style={{ color: lineColor }}>{t.last_score}</span></span>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
