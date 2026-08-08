import { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, RefreshCw, Settings, TrendingDown, TrendingUp } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidateEntityDomain } from '@/lib/query-invalidation';
import { useList } from '@/lib/hooks';
import { ipc } from '@/lib/ipc';
import { genderDisplay } from '@/lib/gender';
import type {
  AnalyticsAlertSettings,
  AnalyticsAthleteOption,
  AthleteAnalyticsProfile,
  AthleteComparisonRow,
  AthleteRow,
  AthleteOptionsResponse,
} from '@/lib/types';
import { AlertSettingsModal } from '@/components/analytics/AlertSettingsModal';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Label,
  PageHeader,
  Select,
  Spinner,
} from '@/components/ui';
import { formatDisplayDate } from '@shared/date-utils';

const CHART_COLORS = {
  training: '#2563eb',
  selection: '#d97706',
};

const SKILL_GROUP_LABELS: Record<string, string> = {
  group_1: 'Nhóm 1',
  group_2: 'Nhóm 2',
  group_3: 'Nhóm 3',
  unclassified: 'Chưa phân cấp',
};

function skillGroupLabel(value: string | null | undefined): string {
  return SKILL_GROUP_LABELS[value ?? 'unclassified'] ?? 'Chưa phân cấp';
}

function displayNumber(value: number | null | undefined, suffix = ''): string {
  return value == null || !Number.isFinite(value) ? '—' : `${value}${suffix}`;
}

function formatScore(score: number | null, maxScore: number | null): string {
  if (score == null || maxScore == null) return '—';
  return `${score}/${maxScore}`;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function RetryState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700" role="alert">
      <p>{message}</p>
      <Button className="mt-3" size="sm" onClick={onRetry}>
        <RefreshCw size={14} /> Thử lại
      </Button>
    </div>
  );
}

function AlertList({ profile }: { profile: AthleteAnalyticsProfile }) {
  if (!profile.alerts.length) {
    return <p className="text-sm text-[var(--text-muted)]">Không có cảnh báo đang hoạt động.</p>;
  }

  return (
    <div className="space-y-2">
      {profile.alerts.map((alert, index) => {
        const serious = alert.code === 'training_decline' || alert.code === 'selection_decline';
        return (
          <div
            key={`${alert.code}-${index}`}
            className={`flex items-start gap-2 rounded-md border p-3 text-sm ${
              serious ? 'border-red-200 bg-red-50 text-red-700' : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span>{alert.message}</span>
          </div>
        );
      })}
    </div>
  );
}

function SelectionTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload?: unknown }> }) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload as AthleteAnalyticsProfile['selection_trend'][number] | undefined;
  if (!point) return null;
  return (
    <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3 text-xs shadow-lg">
      <p className="font-semibold text-[var(--text)]">{point.exam_name}</p>
      <p className="mt-1 text-[var(--text-muted)]">Ngày thi: {formatDisplayDate(point.exam_date)}</p>
      <p className="text-[var(--text-muted)]">Tỷ lệ: {displayNumber(point.percentage, '%')}</p>
      <p className="text-[var(--text-muted)]">Điểm: {formatScore(point.score, point.max_score)}</p>
      <p className={`mt-1 font-semibold ${point.passed ? 'text-emerald-700' : 'text-red-700'}`}>
        {point.passed ? 'Đạt' : 'Chưa đạt'}
      </p>
    </div>
  );
}

function TrendLabel({ trend }: { trend: AthleteComparisonRow['trend'] }) {
  if (trend === 'up') {
    return <span className="inline-flex items-center gap-1 text-emerald-700"><TrendingUp size={14} /> Tăng</span>;
  }
  if (trend === 'down') {
    return <span className="inline-flex items-center gap-1 text-red-700"><TrendingDown size={14} /> Giảm</span>;
  }
  if (trend === 'flat') return <span className="text-[var(--text-muted)]">Ổn định</span>;
  return <span className="text-[var(--text-muted)]">—</span>;
}

function MetricCard({ label, value, tone }: { label: string; value: string; tone?: 'red' | 'amber' }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">{label}</p>
      <p className={`mt-2 text-2xl font-bold tabular-nums ${tone === 'red' ? 'text-red-700' : tone === 'amber' ? 'text-amber-700' : 'text-[var(--text)]'}`}>
        {value}
      </p>
    </Card>
  );
}

export function AnalyticsPage() {
  const queryClient = useQueryClient();
  const [athleteId, setAthleteId] = useState<number>(0);
  const [contentId, setContentId] = useState<number>(0);
  const [compareAthleteIds, setCompareAthleteIds] = useState<number[]>([]);
  const [alertSettingsOpen, setAlertSettingsOpen] = useState(false);

  const athletesQuery = useList<AthleteRow>('athletes');
  const activeAthletes = useMemo(
    () => (athletesQuery.data ?? []).filter((athlete) => athlete.status === 'active'),
    [athletesQuery.data],
  );

  const optionsQuery = useQuery({
    queryKey: ['analytics', 'athleteOptions', athleteId, contentId],
    queryFn: () => ipc<AthleteOptionsResponse>('analytics:athleteOptions', athleteId, contentId > 0 ? contentId : undefined),
    enabled: athleteId > 0,
    staleTime: 30_000,
  });

  const sortedCompareAthleteIds = useMemo(
    () => [...compareAthleteIds].sort((a, b) => a - b),
    [compareAthleteIds],
  );
  const profileQueryKey = ['analytics', 'athleteProfile', athleteId, contentId, sortedCompareAthleteIds];
  const profileQuery = useQuery({
    queryKey: profileQueryKey,
    queryFn: () => ipc<AthleteAnalyticsProfile>('analytics:athleteProfile', {
      athlete_id: athleteId,
      content_id: contentId,
      compare_athlete_ids: sortedCompareAthleteIds,
    }),
    enabled: athleteId > 0 && contentId > 0,
    staleTime: 30_000,
  });

  const settingsQuery = useQuery({
    queryKey: ['analytics', 'alertSettings'],
    queryFn: () => ipc<AnalyticsAlertSettings[]>('analytics:alertSettings:get'),
    staleTime: 30_000,
  });

  const selectedAthlete = activeAthletes.find((athlete) => athlete.id === athleteId);
  const options = optionsQuery.data;
  const validContent = options?.contents.some((content) => content.id === contentId) ?? false;

  useEffect(() => {
    if (athleteId > 0 && !selectedAthlete) {
      setAthleteId(0);
      setContentId(0);
      setCompareAthleteIds([]);
    }
  }, [athleteId, selectedAthlete]);

  useEffect(() => {
    if (!optionsQuery.data || !athleteId) return;
    const firstContentId = optionsQuery.data.contents[0]?.id ?? 0;
    setContentId((current) => optionsQuery.data?.contents.some((content) => content.id === current) ? current : firstContentId);
    setCompareAthleteIds((current) => current.filter((id) => optionsQuery.data?.compare_athletes.some((athlete) => athlete.id === id)).slice(0, 5));
  }, [athleteId, optionsQuery.data]);

  const chooseAthlete = (nextAthleteId: number) => {
    setAthleteId(nextAthleteId);
    setContentId(0);
    setCompareAthleteIds([]);
  };

  const chooseContent = (nextContentId: number) => {
    setContentId(nextContentId);
    setCompareAthleteIds([]);
  };

  const togglePeer = (peerId: number) => {
    setCompareAthleteIds((current) => current.includes(peerId)
      ? current.filter((id) => id !== peerId)
      : current.length < 5 ? [...current, peerId] : current);
  };

  const retryProfile = () => void profileQuery.refetch();
  const handleAlertSettingsSaved = (settings: AnalyticsAlertSettings[]) => {
    queryClient.setQueryData(['analytics', 'alertSettings'], settings);
    invalidateEntityDomain(queryClient, 'athletes');
  };

  return (
    <div>
      <PageHeader
        title="Phân tích VĐV"
        subtitle="Hồ sơ thi tuyển, tiến bộ tập luyện và đối chiếu nhóm"
        actions={(
          <div className="flex flex-wrap items-center justify-end gap-2">
            {settingsQuery.isError && (
              <div className="flex items-center gap-2 text-xs text-red-700" role="alert">
                <span>{errorMessage(settingsQuery.error, 'Không tải được cấu hình cảnh báo.')}</span>
                <Button size="sm" onClick={() => void settingsQuery.refetch()}>
                  <RefreshCw size={14} /> Thử lại
                </Button>
              </div>
            )}
            <Button variant="primary" onClick={() => setAlertSettingsOpen(true)} disabled={settingsQuery.isLoading || (settingsQuery.data ?? []).length !== 4}>
              <Settings size={15} /> Cấu hình cảnh báo
            </Button>
          </div>
        )}
      />
      {settingsQuery.isError && (
        <p className="mb-4 text-sm text-red-700" role="alert">
          Cấu hình cảnh báo chưa tải được. Chọn “Thử lại” để khôi phục.
        </p>
      )}

      <AlertSettingsModal
        open={alertSettingsOpen}
        settings={settingsQuery.data ?? []}
        onClose={() => setAlertSettingsOpen(false)}
        onSaved={handleAlertSettingsSaved}
      />

      <div className="grid gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className="h-fit rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="space-y-4">
            <div>
              <Label htmlFor="analytics-athlete">VĐV trọng tâm</Label>
              <Select id="analytics-athlete" value={athleteId} onChange={(event) => chooseAthlete(Number(event.target.value))}>
                <option value={0}>Chọn VĐV</option>
                {activeAthletes.map((athlete) => <option key={athlete.id} value={athlete.id}>{athlete.full_name}</option>)}
              </Select>
            </div>

            {selectedAthlete && (
              <div className="rounded-md bg-[var(--bg-subtle)] p-3 text-xs text-[var(--text-muted)]">
                <p>Nhóm kỹ năng: <span className="font-semibold text-[var(--text)]">{skillGroupLabel(selectedAthlete.skill_group)}</span></p>
                <p className="mt-1">Giới tính: <span className="font-semibold text-[var(--text)]">{genderDisplay(selectedAthlete.gender)}</span></p>
              </div>
            )}

            <div>
              <Label htmlFor="analytics-content">Nội dung</Label>
              <Select id="analytics-content" value={contentId} onChange={(event) => chooseContent(Number(event.target.value))} disabled={!athleteId || optionsQuery.isLoading || !options?.contents.length}>
                <option value={0}>Chọn nội dung</option>
                {(options?.contents ?? []).map((content) => <option key={content.id} value={content.id}>{content.name}</option>)}
              </Select>
            </div>

            {athleteId > 0 && options && options.compare_athletes.length > 0 && (
              <fieldset>
                <legend className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Đối chiếu ({compareAthleteIds.length}/5)
                </legend>
                <div className="space-y-2">
                  {options.compare_athletes.map((peer: AnalyticsAthleteOption) => (
                    <label key={peer.id} className="flex items-center gap-2 text-sm text-[var(--text)]">
                      <input
                        type="checkbox"
                        checked={compareAthleteIds.includes(peer.id)}
                        onChange={() => togglePeer(peer.id)}
                        disabled={!compareAthleteIds.includes(peer.id) && compareAthleteIds.length >= 5}
                        className="h-4 w-4 accent-[var(--accent)]"
                      />
                      <span>{peer.full_name}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            {athletesQuery.isLoading && <p className="text-xs text-[var(--text-muted)]">Đang tải danh sách VĐV…</p>}
            {athletesQuery.isError && <RetryState message={errorMessage(athletesQuery.error, 'Không tải được danh sách VĐV.')} onRetry={() => void athletesQuery.refetch()} />}
          </div>
        </aside>

        <main className="min-w-0 space-y-5">
          {!athleteId && <EmptyState title="Hãy chọn VĐV để xem phân tích" />}
          {athleteId > 0 && optionsQuery.isError && <RetryState message={errorMessage(optionsQuery.error, 'Không tải được lựa chọn phân tích.')} onRetry={() => void optionsQuery.refetch()} />}
          {athleteId > 0 && optionsQuery.isLoading && <Spinner />}
          {athleteId > 0 && !optionsQuery.isLoading && !optionsQuery.isError && options && !options.contents.length && <EmptyState title="VĐV chưa có kết quả thi tuyển hợp lệ" />}
          {athleteId > 0 && options && options.contents.length > 0 && !validContent && <EmptyState title="VĐV chưa có kết quả thi tuyển hợp lệ" />}
          {athleteId > 0 && contentId > 0 && profileQuery.isError && <RetryState message={errorMessage(profileQuery.error, 'Không tải được hồ sơ phân tích.')} onRetry={retryProfile} />}
          {athleteId > 0 && contentId > 0 && profileQuery.isLoading && <Spinner />}
          {profileQuery.data && !profileQuery.isLoading && !profileQuery.isError && <ProfileContent profile={profileQuery.data} />}
        </main>
      </div>
    </div>
  );
}

function ProfileContent({ profile }: { profile: AthleteAnalyticsProfile }) {
  const comparisons = [
    profile.comparisons.find((row) => row.athlete_id === profile.athlete.id),
    ...profile.comparisons.filter((row) => row.athlete_id !== profile.athlete.id),
  ].filter((row): row is AthleteComparisonRow => Boolean(row));

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="TB thi tuyển" value={displayNumber(profile.metrics.average_percentage, '%')} />
        <MetricCard label="Điểm gần nhất" value={formatScore(profile.metrics.latest_raw_score, profile.metrics.latest_max_score)} />
        <MetricCard label="Chuyên cần" value={displayNumber(profile.metrics.attendance_rate, '%')} />
        <MetricCard label="Tỷ lệ đạt" value={displayNumber(profile.metrics.pass_rate, '%')} />
        <MetricCard label="Số cảnh báo" value={String(profile.metrics.active_alert_count)} tone={profile.metrics.active_alert_count > 0 ? 'red' : undefined} />
      </div>

      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">Cảnh báo từ hệ thống</h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">{profile.athlete.full_name} · {profile.content.name}</p>
          </div>
          {profile.group_size >= 2 && profile.group_median_percentage != null && <Badge color="amber">Trung vị nhóm: {profile.group_median_percentage}%</Badge>}
        </div>
        <AlertList profile={profile} />
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-semibold">Xu hướng tập luyện</h2>
        {profile.training_state === 'unlinked_content' ? (
          <p className="py-10 text-center text-sm text-[var(--text-muted)]">Chưa liên kết nội dung tập luyện</p>
        ) : profile.training_state === 'no_training_data' || profile.training_trend.length === 0 ? (
          <p className="py-10 text-center text-sm text-[var(--text-muted)]">Chưa có dữ liệu tập luyện</p>
        ) : (
          <>
            <div
              className="mt-3 h-72"
              role="img"
              aria-label={`Biểu đồ xu hướng tập luyện của ${profile.athlete.full_name}`}
              aria-describedby={`training-chart-summary-${profile.athlete.id}-${profile.content.id}`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={profile.training_trend} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                  <XAxis dataKey="session_date" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="score" tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
                  <Tooltip formatter={(value: number) => [value, 'Điểm']} labelFormatter={(label) => `Ngày: ${label}`} />
                  <Line type="monotone" dataKey="score" name="Điểm tập luyện" stroke={CHART_COLORS.training} strokeWidth={2} dot={{ r: 3, strokeWidth: 2, fill: 'var(--surface)' }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <ul id={`training-chart-summary-${profile.athlete.id}-${profile.content.id}`} className="sr-only">
              {profile.training_trend.map((point) => <li key={`${point.session_id}-${point.session_date}`}>{formatDisplayDate(point.session_date)}: {point.score} điểm</li>)}
            </ul>
          </>
        )}
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-semibold">Xu hướng thi tuyển</h2>
        {profile.selection_trend.length === 0 ? (
          <p className="py-10 text-center text-sm text-[var(--text-muted)]">Chưa có dữ liệu thi tuyển</p>
        ) : (
          <>
            <div
              className="mt-3 h-72"
              role="img"
              aria-label={`Biểu đồ xu hướng thi tuyển của ${profile.athlete.full_name}`}
              aria-describedby={`selection-chart-summary-${profile.athlete.id}-${profile.content.id}`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={profile.selection_trend} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                  <XAxis dataKey="exam_date" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="percentage" tick={{ fontSize: 11 }} domain={[0, 100]} tickFormatter={(value) => `${value}%`} />
                  <Tooltip content={<SelectionTooltip />} />
                  <Line type="monotone" dataKey="percentage" name="Tỷ lệ" stroke={CHART_COLORS.selection} strokeWidth={2} dot={{ r: 3, strokeWidth: 2, fill: 'var(--surface)' }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <ul id={`selection-chart-summary-${profile.athlete.id}-${profile.content.id}`} className="sr-only">
              {profile.selection_trend.map((point) => <li key={point.participant_id}>{point.exam_name}, {formatDisplayDate(point.exam_date)}: {point.percentage}%, {formatScore(point.score, point.max_score)}, {point.passed ? 'Đạt' : 'Chưa đạt'}</li>)}
            </ul>
          </>
        )}
      </Card>

      <Card className="p-4">
        <h2 className="mb-3 text-sm font-semibold">Đối chiếu VĐV</h2>
        {comparisons.length < 2 ? (
          <p className="py-6 text-sm text-[var(--text-muted)]">Chưa có VĐV phù hợp để đối chiếu</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-sm">
              <caption className="sr-only">Bảng đối chiếu chỉ số giữa VĐV trọng tâm và VĐV được chọn</caption>
              <thead>
                <tr className="border-b border-[var(--border)] text-left text-xs text-[var(--text-muted)]">
                  <th scope="col" className="py-2 pr-3">VĐV</th>
                  <th scope="col" className="py-2 pr-3 text-right">TB thi tuyển</th>
                  <th scope="col" className="py-2 pr-3 text-right">Điểm gần nhất</th>
                  <th scope="col" className="py-2 pr-3">Xu hướng</th>
                  <th scope="col" className="py-2 pr-3 text-right">Chuyên cần</th>
                  <th scope="col" className="py-2 text-right">Cảnh báo</th>
                </tr>
              </thead>
              <tbody>
                {comparisons.map((row) => (
                  <tr key={row.athlete_id} className={`border-b border-[var(--border)] last:border-0 ${row.athlete_id === profile.athlete.id ? 'bg-[var(--bg-subtle)]' : ''}`}>
                    <td className="py-2 pr-3 font-semibold">{row.full_name}{row.athlete_id === profile.athlete.id && <Badge className="ml-2" color="blue">Trọng tâm</Badge>}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{displayNumber(row.average_percentage, '%')}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatScore(row.latest_raw_score, row.latest_max_score)}</td>
                    <td className="py-2 pr-3"><TrendLabel trend={row.trend} /></td>
                    <td className="py-2 pr-3 text-right tabular-nums">{displayNumber(row.attendance_rate, '%')}</td>
                    <td className="py-2 text-right tabular-nums">{row.active_alert_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
