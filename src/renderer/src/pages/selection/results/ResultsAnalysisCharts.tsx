import { useMemo, type ReactElement, type ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ContentLeaderboardRow, ContentResultsSummary } from '@shared/selection-scoring/aggregate-results';
import { Card } from '@/components/ui';
import { RESULT_CHART, resultTooltipStyle } from './chart-theme';

function ChartShell({ title, sub, children, height = 240, empty }: {
  title: string;
  sub?: string;
  children: ReactElement | ReactNode;
  height?: number;
  empty?: boolean;
}) {
  return (
    <Card className="p-4">
      <h3 className="text-[13px] font-bold uppercase tracking-wide text-[var(--text)]">{title}</h3>
      {sub && <p className="mt-0.5 mb-3 text-xs text-[var(--text-muted)]">{sub}</p>}
      {!sub && <div className="mb-3" />}
      {empty ? (
        <div style={{ height }}>{children}</div>
      ) : (
        <ResponsiveContainer width="100%" height={height}>
          {children as ReactElement}
        </ResponsiveContainer>
      )}
    </Card>
  );
}

export function PassRatePie({
  summary,
}: {
  summary: ContentResultsSummary;
}) {
  const data = useMemo(() => [
    { name: 'Đạt', value: summary.passed_count, color: RESULT_CHART.green },
    { name: 'Không đạt', value: summary.athlete_count - summary.passed_count, color: RESULT_CHART.red },
    { name: 'Chưa chấm', value: summary.athlete_count - summary.scored_count, color: RESULT_CHART.muted },
  ].filter((d) => d.value > 0), [summary]);

  if (!summary.athlete_count) {
    return (
      <ChartShell title="Tỷ lệ đạt" sub="Theo điểm cao nhất" empty>
        <div className="flex h-full items-center justify-center text-sm text-[var(--text-muted)]">
          Chưa có dữ liệu
        </div>
      </ChartShell>
    );
  }

  return (
    <ChartShell title="Tỷ lệ đạt" sub="Theo điểm cao nhất mỗi VĐV">
      <PieChart>
        <Pie
          data={data}
          dataKey="value"
          nameKey="name"
          cx="50%"
          cy="50%"
          innerRadius={48}
          outerRadius={72}
          paddingAngle={2}
        >
          {data.map((d) => (
            <Cell key={d.name} fill={d.color} />
          ))}
        </Pie>
        <Tooltip contentStyle={resultTooltipStyle} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
      </PieChart>
    </ChartShell>
  );
}

export function TopScoresBar({
  leaderboard,
  passThreshold,
  limit = 8,
}: {
  leaderboard: ContentLeaderboardRow[];
  passThreshold: number;
  limit?: number;
}) {
  const data = useMemo(
    () => leaderboard
      .filter((r) => r.best_score > 0)
      .slice(0, limit)
      .map((r) => ({
        name: r.full_name.split(' ').slice(-1)[0] || r.full_name,
        fullName: r.full_name,
        score: r.best_score,
        passed: r.best_passed,
      })),
    [leaderboard, limit],
  );

  if (!data.length) {
    return (
      <ChartShell title="Top điểm" sub={`Top ${limit} VĐV`} empty>
        <div className="flex h-full items-center justify-center text-sm text-[var(--text-muted)]">
          Chưa có điểm
        </div>
      </ChartShell>
    );
  }

  return (
    <ChartShell title="Top điểm" sub={`Top ${limit} VĐV · điểm cao nhất`}>
      <BarChart data={data} layout="vertical" margin={{ left: 4, right: 12, top: 4, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={RESULT_CHART.border} horizontal={false} />
        <XAxis type="number" domain={[0, 'auto']} tick={{ fontSize: 11 }} />
        <YAxis type="category" dataKey="name" width={56} tick={{ fontSize: 11 }} />
        <Tooltip
          contentStyle={resultTooltipStyle}
          formatter={(v: number) => [`${v} đ`, 'Điểm']}
          labelFormatter={(_, payload) => payload?.[0]?.payload?.fullName ?? ''}
        />
        <ReferenceLine x={passThreshold} stroke={RESULT_CHART.gold} strokeDasharray="4 4" label={{ value: 'Ngưỡng', fontSize: 10, fill: RESULT_CHART.gold }} />
        <Bar dataKey="score" radius={[0, 4, 4, 0]}>
          {data.map((d) => (
            <Cell key={d.fullName} fill={d.passed ? RESULT_CHART.green : RESULT_CHART.blue} />
          ))}
        </Bar>
      </BarChart>
    </ChartShell>
  );
}

export function ScoreHistogram({
  scores,
  passThreshold,
}: {
  scores: number[];
  passThreshold: number;
}) {
  const data = useMemo(() => {
    if (!scores.length) return [];
    const min = Math.min(...scores);
    const max = Math.max(...scores);
    const span = Math.max(max - min, 1);
    const step = span <= 20 ? 5 : span <= 100 ? 10 : 20;
    const start = Math.floor(min / step) * step;
    const end = Math.ceil(max / step) * step;
    const out: { range: string; count: number; passed: boolean }[] = [];
    for (let b = start; b < end; b += step) {
      const count = scores.filter((s) => s >= b && s < b + step).length;
      if (count > 0) {
        out.push({
          range: `${b}-${b + step - 1}`,
          count,
          passed: b + step > passThreshold,
        });
      }
    }
    return out;
  }, [scores, passThreshold]);

  if (!data.length) {
    return (
      <ChartShell title="Phân bố điểm" sub="Histogram điểm cao nhất" empty>
        <div className="flex h-full items-center justify-center text-sm text-[var(--text-muted)]">
          Chưa có dữ liệu
        </div>
      </ChartShell>
    );
  }

  return (
    <ChartShell title="Phân bố điểm" sub="Histogram điểm cao nhất">
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={RESULT_CHART.border} vertical={false} />
        <XAxis dataKey="range" tick={{ fontSize: 10 }} />
        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={28} />
        <Tooltip contentStyle={resultTooltipStyle} />
        <Bar dataKey="count" name="Số VĐV" radius={[4, 4, 0, 0]}>
          {data.map((d) => (
            <Cell key={d.range} fill={d.passed ? RESULT_CHART.green : RESULT_CHART.blue} />
          ))}
        </Bar>
      </BarChart>
    </ChartShell>
  );
}

const COMPARE_COLORS = [RESULT_CHART.blue, RESULT_CHART.gold, RESULT_CHART.green];

export function CompareProgressChart({
  series,
}: {
  series: { athleteId: number; name: string; points: { date: string; score: number }[] }[];
}) {
  const { data, keys } = useMemo(() => {
    const dateSet = new Set<string>();
    for (const s of series) {
      for (const p of s.points) dateSet.add(p.date);
    }
    const dates = [...dateSet].sort();
    const keys = series.map((s) => `a${s.athleteId}`);
    const data = dates.map((date) => {
      const row: Record<string, string | number> = { date };
      series.forEach((s, i) => {
        const pt = s.points.find((p) => p.date === date);
        if (pt) row[keys[i]] = pt.score;
      });
      return row;
    });
    return { data, keys };
  }, [series]);

  if (!series.length || !data.length) {
    return (
      <div className="flex h-[200px] items-center justify-center rounded-md border border-dashed border-[var(--border)] text-sm text-[var(--text-muted)]">
        {series.length ? 'VĐV đã chọn chưa có điểm phiên nào' : 'Chọn VĐV trong bảng phía trên'}
      </div>
    );
  }

  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={RESULT_CHART.border} />
        <XAxis dataKey="date" tick={{ fontSize: 10 }} />
        <YAxis tick={{ fontSize: 11 }} width={36} domain={['auto', 'auto']} />
        <Tooltip contentStyle={resultTooltipStyle} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {series.map((s, i) => (
          <Line
            key={s.athleteId}
            type="monotone"
            dataKey={keys[i]}
            name={s.name.split(' ').slice(-2).join(' ') || s.name}
            stroke={COMPARE_COLORS[i % COMPARE_COLORS.length]}
            strokeWidth={2}
            dot={{ r: 3 }}
            connectNulls
          />
        ))}
      </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
