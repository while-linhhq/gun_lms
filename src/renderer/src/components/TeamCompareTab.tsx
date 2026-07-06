import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar,
} from 'recharts';
import { ipc } from '@/lib/ipc';
import type { TeamCompareAthlete, TeamMemberRow } from '@/lib/types';
import { Badge, Button, Card, EmptyState, Spinner } from '@/components/ui';
import { cn } from '@/components/ui';

const COLORS = ['#2563eb', '#f59e0b', '#16a34a', '#dc2626'];

const tooltipStyle = {
  backgroundColor: '#fff',
  border: '1px solid #dde5f0',
  borderRadius: 8,
  fontSize: 12,
};

export function TeamCompareTab({
  teamId,
  members,
}: {
  teamId: number;
  members: TeamMemberRow[];
}) {
  const [selected, setSelected] = useState<number[]>([]);

  const toggle = (id: number) => {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) return prev;
      return [...prev, id];
    });
  };

  const { data: rows, isLoading } = useQuery({
    queryKey: ['teams', 'compare', teamId, selected],
    queryFn: () => ipc<TeamCompareAthlete[]>('teams:compareAthletes', teamId, selected),
    enabled: selected.length >= 2,
  });

  const barData = useMemo(() => {
    if (!rows?.length) return [];
    return [
      {
        metric: 'Điểm TB',
        ...Object.fromEntries(rows.map((r) => [r.full_name, r.avg_score ?? 0])),
      },
      {
        metric: 'Điểm cao nhất',
        ...Object.fromEntries(rows.map((r) => [r.full_name, r.best_score ?? 0])),
      },
      {
        metric: '% có mặt',
        ...Object.fromEntries(rows.map((r) => [r.full_name, r.attendance_rate ?? 0])),
      },
      {
        metric: 'Số buổi',
        ...Object.fromEntries(rows.map((r) => [r.full_name, r.session_count ?? 0])),
      },
    ];
  }, [rows]);

  const radarData = useMemo(() => {
    if (!rows?.length) return [];
    const keys = [
      { key: 'avg_score' as const, label: 'ĐTB điểm', max: Math.max(...rows.map((r) => r.avg_score ?? 0), 1) },
      { key: 'best_score' as const, label: 'Điểm max', max: Math.max(...rows.map((r) => r.best_score ?? 0), 1) },
      { key: 'attendance_rate' as const, label: '% có mặt', max: 100 },
      { key: 'session_count' as const, label: 'Số buổi', max: Math.max(...rows.map((r) => r.session_count ?? 0), 1) },
    ];
    return keys.map(({ key, label, max }) => {
      const point: Record<string, string | number> = { metric: label };
      for (const r of rows) {
        const raw = r[key] ?? 0;
        point[r.full_name] = max > 0 ? Math.round((Number(raw) / max) * 100) : 0;
      }
      return point;
    });
  }, [rows]);

  const names = rows?.map((r) => r.full_name) ?? [];

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--text-muted)]">
        Chọn 2–4 VĐV để so sánh qua biểu đồ thành tích, điểm danh và số buổi tập.
      </p>

      <div className="flex flex-wrap gap-2">
        {members.map((m) => {
          const on = selected.includes(m.athlete_id);
          return (
            <button
              key={m.athlete_id}
              type="button"
              onClick={() => toggle(m.athlete_id)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
                on
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                  : 'border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--text)]',
              )}
            >
              {m.full_name}
            </button>
          );
        })}
      </div>

      {selected.length < 2 ? (
        <EmptyState title="Chọn ít nhất 2 VĐV" hint="Bấm tên VĐV để bắt đầu so sánh." />
      ) : isLoading ? (
        <Spinner />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
                So sánh chỉ số
              </h3>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={barData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e8edf5" />
                  <XAxis dataKey="metric" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {names.map((name, i) => (
                    <Bar key={name} dataKey={name} fill={COLORS[i % COLORS.length]} radius={[4, 4, 0, 0]} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </Card>

            <Card className="p-4">
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
                Radar (chuẩn hóa %)
              </h3>
              <ResponsiveContainer width="100%" height={280}>
                <RadarChart data={radarData}>
                  <PolarGrid stroke="#e8edf5" />
                  <PolarAngleAxis dataKey="metric" tick={{ fontSize: 10 }} />
                  <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 9 }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {names.map((name, i) => (
                    <Radar
                      key={name}
                      name={name}
                      dataKey={name}
                      stroke={COLORS[i % COLORS.length]}
                      fill={COLORS[i % COLORS.length]}
                      fillOpacity={0.2}
                    />
                  ))}
                </RadarChart>
              </ResponsiveContainer>
            </Card>
          </div>

          <Card className="overflow-x-auto p-4">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">Chi tiết số liệu</h3>
            <table className="w-full min-w-[480px] text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-left text-xs uppercase text-[var(--text-muted)]">
                  <th className="pb-2 font-semibold">VĐV</th>
                  <th className="pb-2 font-semibold">ĐTB</th>
                  <th className="pb-2 font-semibold">Cao nhất</th>
                  <th className="pb-2 font-semibold">% có mặt</th>
                  <th className="pb-2 font-semibold">Buổi</th>
                  <th className="pb-2 font-semibold">Nội dung mạnh</th>
                </tr>
              </thead>
              <tbody>
                {(rows ?? []).map((r, i) => (
                  <tr key={r.athlete_id} className="border-b border-[var(--border)] last:border-0">
                    <td className="py-2.5">
                      <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                      {r.full_name}
                      <Badge color={r.role === 'captain' ? 'amber' : 'blue'} className="ml-2">
                        {r.role === 'captain' ? 'Đội trưởng' : 'TV'}
                      </Badge>
                    </td>
                    <td className="py-2.5 tabular-nums">{r.avg_score ?? '—'}</td>
                    <td className="py-2.5 tabular-nums">{r.best_score ?? '—'}</td>
                    <td className="py-2.5 tabular-nums">{r.attendance_rate}%</td>
                    <td className="py-2.5 tabular-nums">{r.session_count}</td>
                    <td className="py-2.5 text-[var(--text-muted)]">{r.main_discipline ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}

      {selected.length > 0 && (
        <Button variant="ghost" onClick={() => setSelected([])}>Bỏ chọn</Button>
      )}
    </div>
  );
}
