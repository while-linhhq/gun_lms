// Dashboard: Olympic-themed aggregate stats + top improved/declined athletes.
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  TrendingUp,
  TrendingDown,
  Users,
  Target,
  Percent,
  Package,
  AlertTriangle,
  Medal,
  type LucideIcon,
} from 'lucide-react';
import { ipc } from '@/lib/ipc';
import type { DashboardStats } from '@/lib/types';
import {
  Card,
  HeroCard,
  PageHeader,
  Spinner,
  Badge,
  Button,
  ProgressBar,
  SectionLabel,
} from '@/components/ui';

interface StatCardProps {
  icon: LucideIcon;
  label: string;
  value: string | number;
  suffix?: string;
  accent: string; /** Tailwind bg class for icon bg */
  iconColor: string; /** Tailwind text class for icon */
  progress?: number; /** 0-100 */
  progressColor?: 'blue' | 'gold' | 'green' | 'red';
}

function StatCard({
  icon: Icon,
  label,
  value,
  suffix,
  accent,
  iconColor,
  progress,
  progressColor = 'blue',
}: StatCardProps) {
  return (
    <HeroCard className="p-5">
      <div className="flex items-start justify-between">
        <div
          className={`flex h-10 w-10 items-center justify-center rounded-xl ${accent}`}
        >
          <Icon size={20} className={iconColor} />
        </div>
        <span className="text-[11px] font-bold uppercase tracking-widest text-[var(--text-faint)]">
          {label}
        </span>
      </div>
      <div className="mt-4 tabular text-3xl font-extrabold tracking-tight text-[var(--text)]">
        {value}
        {suffix && (
          <span className="ml-1.5 text-base font-semibold text-[var(--text-muted)]">{suffix}</span>
        )}
      </div>
      {progress !== undefined && (
        <div className="mt-3">
          <ProgressBar value={progress} color={progressColor} />
          <p className="mt-1 text-right text-[11px] text-[var(--text-faint)]">{progress}%</p>
        </div>
      )}
    </HeroCard>
  );
}

export function DashboardPage() {
  const seed = useQuery({
    queryKey: ['dev', 'seed'],
    queryFn: () => ipc<{ seeded: boolean }>('dev:seed'),
    staleTime: Infinity,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['analytics', 'dashboard', seed.dataUpdatedAt],
    queryFn: () => ipc<DashboardStats>('analytics:dashboard'),
    enabled: !seed.isLoading,
  });

  if (isLoading || !data) return <Spinner />;

  return (
    <div>
      {/* Header */}
      <PageHeader
        title="Tổng quan"
        subtitle="Bức tranh tổng thể đội tuyển và cảnh báo cần chú ý"
        actions={
          <Button variant="gold" onClick={() => ipc('backup:export')}>
            <Medal size={14} />
            Sao lưu dữ liệu
          </Button>
        }
      />

      {/* Hero stat grid */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard
          icon={Users}
          label="VĐV đang tập"
          value={data.athleteCount}
          accent="bg-[var(--ring-blue)]/12"
          iconColor="text-[var(--ring-blue)]"
        />
        <StatCard
          icon={Target}
          label="Tổng buổi tập"
          value={data.sessionCount}
          accent="bg-[var(--ring-green)]/12"
          iconColor="text-[var(--ring-green)]"
        />
        <StatCard
          icon={Percent}
          label="Chuyên cần"
          value={data.attendanceRate}
          suffix="%"
          accent="bg-[var(--gold)]/12"
          iconColor="text-[var(--gold-deep)]"
          progress={Number(data.attendanceRate)}
          progressColor="gold"
        />
        <StatCard
          icon={Package}
          label="Đạn tháng này"
          value={data.ammoThisMonth}
          suffix="viên"
          accent="bg-[var(--ring-red)]/12"
          iconColor="text-[var(--ring-red)]"
        />
      </div>

      {/* Low-stock alert */}
      {data.lowStock.length > 0 && (
        <div className="mt-5 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100">
            <AlertTriangle size={16} className="text-amber-600" />
          </div>
          <div>
            <p className="text-sm font-bold text-amber-800">Cảnh báo tồn kho thấp</p>
            <ul className="mt-1 space-y-0.5 text-sm text-amber-700">
              {data.lowStock.map((r) => (
                <li key={r.id}>
                  <span className="font-semibold">{r.name}</span>: còn {r.current_qty} {r.unit}
                  <span className="ml-1 text-amber-600">(ngưỡng {r.min_qty})</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Top improved / declined */}
      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Top improved */}
        <Card className="overflow-hidden p-0">
          <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-5 py-3.5 bg-[var(--ring-green)]/5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--ring-green)]/15">
              <TrendingUp size={15} className="text-[var(--ring-green)]" />
            </div>
            <span className="text-sm font-bold text-[var(--text)]">Top tiến bộ</span>
            {data.topImproved.length > 0 && (
              <Badge color="green">{data.topImproved.length} VĐV</Badge>
            )}
          </div>
          <div className="px-5 py-4">
            {data.topImproved.length === 0 ? (
              <p className="py-4 text-center text-sm text-[var(--text-muted)]">Chưa đủ dữ liệu.</p>
            ) : (
              <ul className="space-y-3">
                {data.topImproved.map((t, i) => (
                  <li
                    key={`${t.athlete_id}-${t.discipline_id}`}
                    className="flex items-center gap-3"
                  >
                    <span className="tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ring-green)]/10 text-[11px] font-extrabold text-[var(--ring-green)]">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/athletes/${t.athlete_id}`}
                        className="block truncate text-sm font-semibold text-[var(--text)] hover:text-[var(--accent)] hover:underline"
                      >
                        {t.full_name}
                      </Link>
                      <span className="text-xs text-[var(--text-faint)]">{t.discipline_name}</span>
                    </div>
                    <Badge color="green">+{t.delta}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        {/* Top declined */}
        <Card className="overflow-hidden p-0">
          <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-5 py-3.5 bg-[var(--ring-red)]/5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--ring-red)]/15">
              <TrendingDown size={15} className="text-[var(--ring-red)]" />
            </div>
            <span className="text-sm font-bold text-[var(--text)]">Cảnh báo sa sút</span>
            {data.topDeclined.length > 0 && (
              <Badge color="red">{data.topDeclined.length} VĐV</Badge>
            )}
          </div>
          <div className="px-5 py-4">
            {data.topDeclined.length === 0 ? (
              <p className="py-4 text-center text-sm text-[var(--text-muted)]">Chưa có VĐV sa sút.</p>
            ) : (
              <ul className="space-y-3">
                {data.topDeclined.map((t, i) => (
                  <li
                    key={`${t.athlete_id}-${t.discipline_id}`}
                    className="flex items-center gap-3"
                  >
                    <span className="tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ring-red)]/10 text-[11px] font-extrabold text-[var(--ring-red)]">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/athletes/${t.athlete_id}`}
                        className="block truncate text-sm font-semibold text-[var(--text)] hover:text-[var(--accent)] hover:underline"
                      >
                        {t.full_name}
                      </Link>
                      <span className="text-xs text-[var(--text-faint)]">{t.discipline_name}</span>
                    </div>
                    <Badge color="red">{t.delta}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
