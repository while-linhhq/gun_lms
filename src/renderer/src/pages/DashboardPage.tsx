// Dashboard: aggregate stats, top improved/declined athletes, low-stock alerts.
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { TrendingUp, TrendingDown, Users, Target, Percent, Package, AlertTriangle, type LucideIcon } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import type { DashboardStats } from '@/lib/types';
import { Card, PageHeader, Spinner, Badge, Button } from '@/components/ui';

function StatCard({
  icon: Icon,
  label,
  value,
  suffix,
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
  suffix?: string;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-[var(--text-muted)]">
        <Icon size={16} />
        <span className="text-xs font-medium">{label}</span>
      </div>
      <div className="mt-2 text-2xl font-semibold">
        {value}
        {suffix && <span className="ml-1 text-sm font-normal text-[var(--text-muted)]">{suffix}</span>}
      </div>
    </Card>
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
      <PageHeader title="Tổng quan" subtitle="Bức tranh tổng thể đội tuyển và cảnh báo cần chú ý" />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard icon={Users} label="VĐV đang tập" value={data.athleteCount} />
        <StatCard icon={Target} label="Tổng buổi tập" value={data.sessionCount} />
        <StatCard icon={Percent} label="Tỷ lệ chuyên cần" value={data.attendanceRate} suffix="%" />
        <StatCard icon={Package} label="Đạn dùng tháng này" value={data.ammoThisMonth} suffix="viên" />
      </div>

      {data.lowStock.length > 0 && (
        <Card className="mt-4 border-amber-200 bg-amber-50 p-4">
          <div className="flex items-center gap-2 text-amber-700">
            <AlertTriangle size={16} />
            <span className="text-sm font-semibold">Cảnh báo tồn kho thấp</span>
          </div>
          <ul className="mt-2 space-y-1 text-sm text-amber-800">
            {data.lowStock.map((r) => (
              <li key={r.id}>
                {r.name}: còn {r.current_qty} {r.unit} (ngưỡng {r.min_qty})
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="p-4">
          <div className="mb-3 flex items-center gap-2 text-green-700">
            <TrendingUp size={16} />
            <span className="text-sm font-semibold">Top tiến bộ</span>
          </div>
          {data.topImproved.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">Chưa đủ dữ liệu.</p>
          ) : (
            <ul className="space-y-2">
              {data.topImproved.map((t) => (
                <li key={`${t.athlete_id}-${t.discipline_id}`} className="flex items-center justify-between text-sm">
                  <div>
                    <Link to={`/athletes/${t.athlete_id}`} className="font-medium hover:underline">
                      {t.full_name}
                    </Link>
                    <span className="ml-2 text-xs text-[var(--text-muted)]">{t.discipline_name}</span>
                  </div>
                  <Badge color="green">+{t.delta}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-4">
          <div className="mb-3 flex items-center gap-2 text-red-700">
            <TrendingDown size={16} />
            <span className="text-sm font-semibold">Top sa sút</span>
          </div>
          {data.topDeclined.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">Chưa có VĐV sa sút.</p>
          ) : (
            <ul className="space-y-2">
              {data.topDeclined.map((t) => (
                <li key={`${t.athlete_id}-${t.discipline_id}`} className="flex items-center justify-between text-sm">
                  <div>
                    <Link to={`/athletes/${t.athlete_id}`} className="font-medium hover:underline">
                      {t.full_name}
                    </Link>
                    <span className="ml-2 text-xs text-[var(--text-muted)]">{t.discipline_name}</span>
                  </div>
                  <Badge color="red">{t.delta}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-6 flex justify-end">
        <Button onClick={() => ipc('backup:export')}>Sao lưu dữ liệu (.db)</Button>
      </div>
    </div>
  );
}
