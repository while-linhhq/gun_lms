// Analytics: progress chart per athlete+discipline, trend table, decline alerts.
import { useState } from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { AlertTriangle, TrendingUp, TrendingDown } from 'lucide-react';
import { useList } from '@/lib/hooks';
import { ipc } from '@/lib/ipc';
import { useQuery } from '@tanstack/react-query';
import type { DisciplineRow, TrendRow } from '@/lib/types';
import { Card, PageHeader, Select, Label, Badge, Spinner, EmptyState } from '@/components/ui';

export function AnalyticsPage() {
  const { data: disciplines } = useList<DisciplineRow>('disciplines');
  const [discId, setDiscId] = useState<number>(0);
  const activeDisc = discId || disciplines?.[0]?.id || 0;

  const { data: trends, isLoading } = useQuery({
    queryKey: ['analytics', 'trends', activeDisc],
    queryFn: () => ipc<TrendRow[]>('analytics:trends', activeDisc),
    enabled: activeDisc > 0,
  });

  const declining = (trends ?? []).filter((t) => t.declining3);

  return (
    <div>
      <PageHeader title="Phân tích" subtitle="Biểu đồ tiến bộ, trung bình 10 buổi, cảnh báo sa sút" />

      <div className="mb-4 max-w-xs">
        <Label>Nội dung bắn</Label>
        <Select value={activeDisc} onChange={(e) => setDiscId(Number(e.target.value))}>
          {disciplines?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </Select>
      </div>

      {declining.length > 0 && (
        <Card className="mb-4 border-red-200 bg-red-50 p-4">
          <div className="mb-2 flex items-center gap-2 font-medium text-red-700">
            <AlertTriangle size={16} /> Cảnh báo sa sút (giảm 3 buổi liên tục)
          </div>
          <div className="flex flex-wrap gap-2">
            {declining.map((t) => <Badge key={t.athlete_id} color="red">{t.full_name}</Badge>)}
          </div>
        </Card>
      )}

      {isLoading ? (
        <Spinner />
      ) : !trends || trends.length === 0 ? (
        <EmptyState title="Chưa có dữ liệu" hint="Nhập kết quả buổi tập để xem phân tích" />
      ) : (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="mb-3 text-sm font-medium">Biểu đồ tiến bộ</div>
            <ResponsiveContainer width="100%" height={300}>
              <LineChart>
                <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
                <XAxis dataKey="session_date" type="category" allowDuplicatedCategory={false} tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
                <Tooltip />
                {trends.map((t, i) => (
                  <Line
                    key={t.athlete_id}
                    data={t.points}
                    dataKey="score"
                    name={t.full_name}
                    stroke={COLORS[i % COLORS.length]}
                    strokeWidth={2}
                    dot={{ r: 2 }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </Card>

          <Card className="p-4">
            <div className="mb-3 text-sm font-medium">Bảng xu hướng</div>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-left text-xs text-[var(--text-muted)]">
                  <th className="py-2">VĐV</th>
                  <th className="py-2 text-right">Điểm đầu</th>
                  <th className="py-2 text-right">Điểm gần nhất</th>
                  <th className="py-2 text-right">Thay đổi</th>
                  <th className="py-2 text-right">TB 10 buổi</th>
                  <th className="py-2 text-center">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {trends.map((t) => (
                  <tr key={t.athlete_id} className="border-b border-[var(--border)] last:border-0">
                    <td className="py-2 font-medium">{t.full_name}</td>
                    <td className="py-2 text-right">{t.first_score}</td>
                    <td className="py-2 text-right">{t.last_score}</td>
                    <td className={`py-2 text-right font-medium ${t.delta > 0 ? 'text-green-600' : t.delta < 0 ? 'text-red-600' : ''}`}>
                      <span className="inline-flex items-center gap-1 justify-end">
                        {t.delta > 0 ? <TrendingUp size={13} /> : t.delta < 0 ? <TrendingDown size={13} /> : null}
                        {t.delta > 0 ? '+' : ''}{t.delta}
                      </span>
                    </td>
                    <td className="py-2 text-right">{t.avg_last10}</td>
                    <td className="py-2 text-center">
                      {t.declining3 ? <Badge color="red">Sa sút</Badge> : t.delta > 0 ? <Badge color="green">Tiến bộ</Badge> : <Badge>Ổn định</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </div>
  );
}

const COLORS = ['#2563eb', '#dc2626', '#16a34a', '#d97706', '#7c3aed', '#0891b2', '#db2777', '#65a30d'];
