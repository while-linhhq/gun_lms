import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TemplateChartData } from '@shared/selection-scoring/result-charts';
import type { AthleteResultProfile } from '@shared/selection-scoring/athlete-result-profile';
import { Card } from '@/components/ui';
import { formatDisplayDate } from '@shared/date-utils';
import { RESULT_CHART, resultTooltipStyle } from './chart-theme';

function BreakdownChart({ chart }: { chart: TemplateChartData }) {
  if (!chart) {
    return (
      <p className="py-8 text-center text-sm text-[var(--text-muted)]">Chưa có dữ liệu phân tích loạt</p>
    );
  }

  if (chart.type === 'APM') {
    return (
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={chart.series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={RESULT_CHART.border} vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} width={32} />
          <Tooltip contentStyle={resultTooltipStyle} />
          <ReferenceLine y={100} stroke={RESULT_CHART.muted} strokeDasharray="3 3" />
          <Bar dataKey="value" name="Điểm loạt" fill={RESULT_CHART.blue} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  if (chart.type === 'RFP') {
    const flat = chart.rounds.flatMap((r) =>
      r.strings.map((s) => ({ label: `${r.label} ${s.label}`, value: s.value })),
    );
    return (
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={flat} margin={{ top: 8, right: 8, left: 0, bottom: 24 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={RESULT_CHART.border} vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 9 }} angle={-35} textAnchor="end" height={56} />
          <YAxis tick={{ fontSize: 11 }} width={32} domain={[0, 50]} />
          <Tooltip contentStyle={resultTooltipStyle} />
          <Bar dataKey="value" name="Điểm loạt" fill={RESULT_CHART.gold} radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  if (chart.type === 'SPP') {
    const data = chart.stages.map((s) => ({ label: s.label, total: s.total }));
    return (
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke={RESULT_CHART.border} vertical={false} />
          <XAxis dataKey="label" />
          <YAxis width={32} />
          <Tooltip contentStyle={resultTooltipStyle} />
          <Bar dataKey="total" name="Tổng stage" fill={RESULT_CHART.blue} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  if (chart.type === 'STP') {
    return (
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={chart.phases} margin={{ bottom: 24 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={RESULT_CHART.border} vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 9 }} angle={-30} textAnchor="end" height={48} />
          <YAxis width={32} />
          <Tooltip contentStyle={resultTooltipStyle} />
          <Bar dataKey="value" name="Điểm" fill={RESULT_CHART.blue} radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  return null;
}

export function AthleteProfileCharts({ profile }: { profile: AthleteResultProfile }) {
  const { progress, best_attempt, content } = profile;

  return (
    <div className="space-y-4">
      {progress.length > 0 && (
        <Card className="p-4">
          <h3 className="text-[13px] font-bold uppercase tracking-wide">Tiến bộ qua các phiên</h3>
          <p className="mb-3 text-xs text-[var(--text-muted)]">Điểm mỗi lần thi · {content.scoring_template}</p>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={progress} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={RESULT_CHART.border} />
              <XAxis dataKey="date" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 11 }} width={36} domain={['auto', 'auto']} />
              <Tooltip contentStyle={resultTooltipStyle} formatter={(v: number) => [`${v} đ`, 'Điểm']} />
              <ReferenceLine
                y={content.pass_threshold}
                stroke={RESULT_CHART.gold}
                strokeDasharray="4 4"
                label={{ value: 'Ngưỡng', fontSize: 10, fill: RESULT_CHART.gold }}
              />
              <Line type="monotone" dataKey="score" stroke={RESULT_CHART.blue} strokeWidth={2} dot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      )}

      {best_attempt?.chart && (
        <Card className="p-4">
          <h3 className="text-[13px] font-bold uppercase tracking-wide">Phân tích phiên tốt nhất</h3>
          <p className="mb-3 text-xs text-[var(--text-muted)]">
            {best_attempt.exam_name} · {formatDisplayDate(best_attempt.exam_date)} · {best_attempt.score} đ
            {best_attempt.chart.type === 'APM' && ` · ${best_attempt.chart.totalInnerTens} viên 10x`}
            {best_attempt.chart.type === 'STP' && ` · ${best_attempt.chart.totalInnerTens} viên 10x`}
          </p>
          <BreakdownChart chart={best_attempt.chart} />
        </Card>
      )}

      {profile.attempts.length > 1 && (
        <Card className="p-4">
          <h3 className="mb-2 text-[13px] font-bold uppercase tracking-wide">Lịch sử phiên</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-[var(--text-muted)]">
                  <th className="py-1 text-left font-medium">Ngày</th>
                  <th className="py-1 text-left font-medium">Phiên</th>
                  <th className="py-1 text-center font-medium">Điểm</th>
                  <th className="py-1 text-center font-medium">Hạng</th>
                  <th className="py-1 text-center font-medium">Đ/K</th>
                </tr>
              </thead>
              <tbody>
                {profile.attempts.map((a) => (
                  <tr key={a.participant_id} className="border-t border-[var(--border)]">
                    <td className="py-1.5">{formatDisplayDate(a.exam_date)}</td>
                    <td className="py-1.5">{a.exam_name}</td>
                    <td className="py-1.5 text-center tabular-nums font-semibold">{a.score > 0 ? a.score : '—'}</td>
                    <td className="py-1.5 text-center tabular-nums">{a.rank ?? '—'}</td>
                    <td className="py-1.5 text-center">{a.score > 0 ? (a.passed ? 'Đạt' : 'Không') : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
