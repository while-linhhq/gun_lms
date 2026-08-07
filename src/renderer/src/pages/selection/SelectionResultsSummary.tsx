import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, TrendingUp, Users, Trophy, Target, BarChart3, X } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import type { ContentResultsAggregate, ContentLeaderboardRow } from '@shared/selection-scoring/aggregate-results';
import { Avatar, Badge, EmptyState, Spinner, cn } from '@/components/ui';
import { formatDisplayDate } from '@shared/date-utils';
import {
  CompareProgressChart,
  PassRatePie,
  ScoreHistogram,
  TopScoresBar,
} from './results/ResultsAnalysisCharts';
import { AthleteResultProfilePanel } from './results/AthleteResultProfilePanel';

function StatCard({
  label,
  value,
  sub,
  icon,
}: {
  label: string;
  value: string;
  sub?: string;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs font-medium text-[var(--text-muted)]">{label}</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-[var(--text)]">{value}</div>
          {sub && <div className="mt-0.5 text-xs text-[var(--text-faint)]">{sub}</div>}
        </div>
        <div className="rounded-md bg-[var(--accent)]/10 p-2 text-[var(--accent)]">{icon}</div>
      </div>
    </div>
  );
}

function LeaderboardRow({
  row,
  passThreshold,
  showCompare,
  compareSelected,
  onToggleCompare,
  onOpenProfile,
  onOpenExam,
}: {
  row: ContentLeaderboardRow;
  passThreshold: number;
  showCompare: boolean;
  compareSelected: boolean;
  onToggleCompare: () => void;
  onOpenProfile: () => void;
  onOpenExam: (examId: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const canCompare = row.best_score > 0;
  const colCount = showCompare ? 8 : 7;

  return (
    <>
      <tr className={cn('border-b border-[var(--border)] hover:bg-[var(--bg-subtle)]/50', compareSelected && 'bg-[var(--accent)]/5')}>
        {showCompare && (
        <td className="px-2 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
          {canCompare ? (
            <input
              type="checkbox"
              checked={compareSelected}
              onChange={onToggleCompare}
              title="Thêm vào biểu đồ so sánh (tối đa 3)"
              className="h-4 w-4 cursor-pointer rounded border-[var(--border)] accent-[var(--accent)]"
              aria-label={`So sánh ${row.full_name}`}
            />
          ) : (
            <span className="text-[var(--text-faint)]" title="Chưa có điểm">—</span>
          )}
        </td>
        )}
        <td className="px-3 py-2.5 text-center tabular-nums font-semibold">
          {row.aggregate_rank ?? '—'}
        </td>
        <td className="px-3 py-2.5">
          <button
            type="button"
            className="flex w-full items-center gap-2 text-left hover:text-[var(--accent)]"
            onClick={onOpenProfile}
          >
            <Avatar name={row.full_name} src={row.avatar_path} size={32} />
            <div className="min-w-0">
              <div className="truncate font-medium underline-offset-2 hover:underline">{row.full_name}</div>
              <div className="text-xs text-[var(--text-muted)]">
                {row.athlete_code ?? `VDV-${row.athlete_id}`}
              </div>
            </div>
          </button>
        </td>
        <td className="px-3 py-2.5 text-center">
          <span className="text-lg font-bold tabular-nums text-[var(--accent)]">
            {row.best_score > 0 ? row.best_score : '—'}
          </span>
        </td>
        <td className="px-3 py-2.5 text-center">
          {row.best_score > 0 ? (
            <Badge color={row.best_passed ? 'green' : 'red'}>
              {row.best_passed ? 'Đạt' : 'Không'}
            </Badge>
          ) : (
            <span className="text-xs text-[var(--text-faint)]">Chưa chấm</span>
          )}
        </td>
        <td className="px-3 py-2.5 text-center tabular-nums text-sm">{row.attempt_count}</td>
        <td className="px-3 py-2.5 text-sm text-[var(--text-muted)]">
          {row.last_exam_date ? (
            <div>
              <div>{formatDisplayDate(row.last_exam_date)}</div>
              <div className="truncate text-xs text-[var(--text-faint)]">{row.last_exam_name}</div>
            </div>
          ) : '—'}
        </td>
        <td className="px-2 py-2.5 text-center">
          {row.attempt_count > 0 && (
            <button
              type="button"
              className="inline-flex items-center gap-0.5 rounded px-1.5 py-1 text-xs text-[var(--accent)] hover:bg-[var(--accent)]/10"
              onClick={() => setOpen((v) => !v)}
            >
              {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              Phiên
            </button>
          )}
        </td>
      </tr>
      {open && (
        <tr className="bg-[var(--bg-subtle)]/60">
          <td colSpan={colCount} className="px-4 py-3">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-xs">
                <thead>
                  <tr className="text-[var(--text-faint)]">
                    <th className="py-1 text-left font-medium">Phiên</th>
                    <th className="py-1 text-left font-medium">Ngày</th>
                    <th className="py-1 text-center font-medium">Điểm</th>
                    <th className="py-1 text-center font-medium">Hạng</th>
                    <th className="py-1 text-center font-medium">Đ/K</th>
                    <th className="py-1 text-right font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {row.attempts.map((a) => (
                    <tr key={a.participant_id} className="border-t border-[var(--border)]/60">
                      <td className="py-1.5 pr-2">{a.exam_name}</td>
                      <td className="py-1.5">{formatDisplayDate(a.exam_date)}</td>
                      <td className="py-1.5 text-center tabular-nums font-medium">
                        {a.score > 0 ? a.score : '—'}
                      </td>
                      <td className="py-1.5 text-center tabular-nums">{a.rank ?? '—'}</td>
                      <td className="py-1.5 text-center">
                        {a.score > 0 ? (
                          <Badge color={a.passed ? 'green' : 'red'}>{a.passed ? 'Đạt' : 'Không'}</Badge>
                        ) : '—'}
                      </td>
                      <td className="py-1.5 text-right">
                        <button
                          type="button"
                          className="text-[var(--accent)] hover:underline"
                          onClick={() => onOpenExam(a.exam_id)}
                        >
                          Xem phiếu
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[10px] text-[var(--text-faint)]">
              Ngưỡng {passThreshold} đ · click tên VĐV để mở hồ sơ phân tích
            </p>
          </td>
        </tr>
      )}
    </>
  );
}

function CompareSelectionBar({
  selected,
  maxReached,
  onRemove,
  onClear,
}: {
  selected: { athleteId: number; name: string }[];
  maxReached: boolean;
  onRemove: (id: number) => void;
  onClear: () => void;
}) {
  if (!selected.length) {
    return (
      <p className="text-xs text-[var(--text-muted)]">
        Tick cột <strong>Chọn</strong> trong bảng (tối đa 3 VĐV) để vẽ biểu đồ bên dưới.
      </p>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-semibold text-[var(--text-muted)]">
        Đang so sánh ({selected.length}/3):
      </span>
      {selected.map((s) => (
        <span
          key={s.athleteId}
          className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)]/10 px-2.5 py-1 text-xs font-medium text-[var(--accent)]"
        >
          {s.name}
          <button
            type="button"
            className="rounded-full p-0.5 hover:bg-[var(--accent)]/20"
            onClick={() => onRemove(s.athleteId)}
            aria-label={`Bỏ ${s.name}`}
          >
            <X size={12} />
          </button>
        </span>
      ))}
      <button type="button" className="text-xs text-[var(--text-muted)] underline hover:text-[var(--text)]" onClick={onClear}>
        Bỏ hết
      </button>
      {maxReached && (
        <span className="text-xs text-[var(--text-faint)]">Đã đủ 3 — bỏ bớt để chọn VĐV khác</span>
      )}
    </div>
  );
}

interface Props {
  contentId: number;
  onOpenExam: (examId: number) => void;
}

export function SelectionResultsSummary({ contentId, onOpenExam }: Props) {
  const [profileAthleteId, setProfileAthleteId] = useState<number | null>(null);
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [compareLimitHint, setCompareLimitHint] = useState(false);
  const compareSectionRef = useRef<HTMLDivElement>(null);

  const { data, isPending, error } = useQuery({
    queryKey: ['selectionResults', 'aggregateByContent', contentId],
    queryFn: () => ipc<ContentResultsAggregate>('selectionResults:aggregateByContent', contentId),
    enabled: contentId > 0,
  });

  const compareSeries = useMemo(() => {
    if (!data) return [];
    return compareIds
      .map((id) => data.leaderboard.find((r) => r.athlete_id === id))
      .filter((r): r is ContentLeaderboardRow => !!r && r.best_score > 0)
      .map((r) => ({
        athleteId: r.athlete_id,
        name: r.full_name,
        points: [...r.attempts]
          .filter((a) => a.score > 0)
          .sort((a, b) => a.exam_date.localeCompare(b.exam_date))
          .map((a) => ({ date: a.exam_date, score: a.score })),
      }));
  }, [data, compareIds]);

  const toggleCompare = (athleteId: number) => {
    setCompareLimitHint(false);
    setCompareIds((prev) => {
      if (prev.includes(athleteId)) return prev.filter((id) => id !== athleteId);
      if (prev.length >= 3) {
        setCompareLimitHint(true);
        return prev;
      }
      return [...prev, athleteId];
    });
    requestAnimationFrame(() => {
      compareSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  const selectedForBar = useMemo(() => {
    if (!data) return [];
    return compareIds
      .map((id) => data.leaderboard.find((r) => r.athlete_id === id))
      .filter((r): r is ContentLeaderboardRow => !!r)
      .map((r) => ({ athleteId: r.athlete_id, name: r.full_name }));
  }, [data, compareIds]);

  if (isPending) return <Spinner />;
  if (error || !data) {
    return <EmptyState title="Không tải được tổng hợp kết quả" hint="Thử chọn lại nội dung." />;
  }

  const { content, summary, leaderboard } = data;
  const scores = leaderboard.map((r) => r.best_score).filter((s) => s > 0);
  /** Chỉ hữu ích khi có ≥2 phiên chấm trong cùng nội dung */
  const showCompare = summary.exam_count >= 2;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge color="gold">{content.scoring_template}</Badge>
        <span className="text-sm text-[var(--text-muted)]">
          Ngưỡng đạt: <strong className="text-[var(--text)]">{content.pass_threshold}</strong> đ
          {' · '}Tối đa: {content.max_score_hint}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="VĐV tham gia"
          value={String(summary.athlete_count)}
          sub={`${summary.scored_count} đã có điểm`}
          icon={<Users size={18} />}
        />
        <StatCard
          label="Phiên chấm"
          value={String(summary.exam_count)}
          icon={<Target size={18} />}
        />
        <StatCard
          label="Tỷ lệ đạt"
          value={summary.pass_rate != null ? `${summary.pass_rate}%` : '—'}
          sub={`${summary.passed_count}/${summary.athlete_count} VĐV`}
          icon={<Trophy size={18} />}
        />
        <StatCard
          label="Điểm TB / Cao / Thấp"
          value={summary.avg_score != null ? String(summary.avg_score) : '—'}
          sub={summary.max_score != null ? `${summary.max_score} / ${summary.min_score}` : undefined}
          icon={<TrendingUp size={18} />}
        />
      </div>

      <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-muted)]">
        <BarChart3 size={16} />
        Phân tích biểu đồ
      </div>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <PassRatePie summary={summary} />
        <TopScoresBar leaderboard={leaderboard} passThreshold={content.pass_threshold} />
        <ScoreHistogram scores={scores} passThreshold={content.pass_threshold} />
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--border)]">
        <div className="border-b border-[var(--border)] bg-[var(--gold)]/20 px-4 py-2">
          <h3 className="text-sm font-bold">Bảng xếp hạng tổng hợp</h3>
        </div>
        {leaderboard.length === 0 ? (
          <EmptyState title="Chưa có dữ liệu" hint="Tạo phiên chấm và nhập điểm ở tab Thiết lập." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-xs font-semibold uppercase text-[var(--text-muted)]">
                  {showCompare && (
                    <th className="px-2 py-2 w-10 text-center" title="So sánh tiến bộ">Chọn</th>
                  )}
                  <th className="px-3 py-2 text-center w-12">Hạng</th>
                  <th className="px-3 py-2 text-left">VĐV</th>
                  <th className="px-3 py-2 text-center w-20">Điểm</th>
                  <th className="px-3 py-2 text-center w-20">Đ/K</th>
                  <th className="px-3 py-2 text-center w-16">Lần</th>
                  <th className="px-3 py-2 text-left">Gần nhất</th>
                  <th className="px-3 py-2 w-16" />
                </tr>
              </thead>
              <tbody>
                {leaderboard.map((row) => (
                  <LeaderboardRow
                    key={row.athlete_id}
                    row={row}
                    passThreshold={content.pass_threshold}
                    showCompare={showCompare}
                    compareSelected={compareIds.includes(row.athlete_id)}
                    onToggleCompare={() => toggleCompare(row.athlete_id)}
                    onOpenProfile={() => setProfileAthleteId(row.athlete_id)}
                    onOpenExam={onOpenExam}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showCompare && (
        <div ref={compareSectionRef} className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <div>
            <h3 className="text-sm font-bold">So sánh tiến bộ qua các phiên</h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Tiêu chí: <strong>điểm tổng</strong> mỗi lần thi (cùng nội dung {content.scoring_template}),
              trục ngang = ngày phiên chấm. Không so hạng tổng hợp hay viên 10x.
            </p>
          </div>
          <CompareSelectionBar
            selected={selectedForBar}
            maxReached={compareLimitHint || compareIds.length >= 3}
            onRemove={(id) => setCompareIds((prev) => prev.filter((x) => x !== id))}
            onClear={() => setCompareIds([])}
          />
          <CompareProgressChart series={compareSeries} />
        </div>
      )}

      <AthleteResultProfilePanel
        contentId={contentId}
        athleteId={profileAthleteId}
        onClose={() => setProfileAthleteId(null)}
        onOpenExam={onOpenExam}
      />
    </div>
  );
}
