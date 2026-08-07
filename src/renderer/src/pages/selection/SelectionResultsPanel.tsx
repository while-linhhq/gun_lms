// Tab Kết quả — tổng hợp + danh sách phiên (read-only).
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { genderDisplay } from '@/lib/gender';
import { useSelectionNav } from './selection-context';
import { SelectionExamDetailView } from './SelectionExamDetailPage';
import { SelectionResultsSummary } from './SelectionResultsSummary';
import { Badge, Card, EmptyState, Spinner, cn } from '@/components/ui';
import { formatDisplayDate } from '@shared/date-utils';

type ResultsView = 'summary' | 'sessions';

interface ExamListRow {
  id: number;
  name: string;
  exam_date: string;
  event_name: string;
  scoring_template: string;
  participant_count: number;
  competition_name: string | null;
}

interface ContentContext {
  id: number;
  name: string;
  competition_name: string;
  gender: string;
  year: number;
}

const SUB_TABS: { id: ResultsView; label: string }[] = [
  { id: 'summary', label: 'Tổng hợp' },
  { id: 'sessions', label: 'Theo phiên' },
];

export function SelectionResultsPanel() {
  const nav = useSelectionNav();
  const [searchParams, setSearchParams] = useSearchParams();
  const [view, setView] = useState<ResultsView>('summary');
  const [activeExamId, setActiveExamId] = useState<number | null>(null);
  const [examReturnTo, setExamReturnTo] = useState<ResultsView>('sessions');

  const { data: content } = useQuery({
    queryKey: ['selectionContents', 'getWithContext', nav.contentId],
    queryFn: () => ipc<ContentContext | null>('selectionContents:getWithContext', nav.contentId!),
    enabled: !!nav.contentId,
  });

  const { data: exams, isLoading } = useQuery({
    queryKey: ['selectionExams', 'listDetailed', nav.contentId],
    queryFn: () => ipc<ExamListRow[]>('selectionExams:listDetailed', { content_id: nav.contentId! }),
    enabled: !!nav.contentId,
  });

  useEffect(() => {
    const raw = searchParams.get('examId');
    const n = raw ? Number(raw) : NaN;
    if (Number.isFinite(n) && n > 0) {
      setActiveExamId(n);
      const fromSummary = searchParams.get('from') === 'summary';
      setExamReturnTo(fromSummary ? 'summary' : 'sessions');
      setView(fromSummary ? 'summary' : 'sessions');
    } else {
      setActiveExamId(null);
    }
  }, [nav.contentId, searchParams]);

  const openExam = (examId: number, returnTo: ResultsView = 'sessions') => {
    setExamReturnTo(returnTo);
    setView(returnTo);
    setActiveExamId(examId);
    const sp = new URLSearchParams(searchParams);
    sp.set('examId', String(examId));
    if (returnTo === 'summary') sp.set('from', 'summary');
    else sp.delete('from');
    setSearchParams(sp, { replace: true });
  };

  const closeExam = () => {
    setActiveExamId(null);
    const sp = new URLSearchParams(searchParams);
    sp.delete('examId');
    sp.delete('from');
    setSearchParams(sp, { replace: true });
  };

  const backFromExam = () => {
    closeExam();
  };

  if (!nav.contentId) return null;
  if (isLoading) return <Spinner />;

  return (
    <div className="space-y-4">
      <div>
        <Badge color="gold">Kết quả</Badge>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          {content?.competition_name} · {content?.name}
          {content?.gender ? ` · ${genderDisplay(content.gender)} ${content.year}` : ''}
        </p>
        <p className="text-xs text-[var(--text-muted)]">Chỉ xem — chỉnh sửa ở tab Thiết lập → Chấm điểm</p>
      </div>

      <nav className="flex gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-1 w-fit">
        {SUB_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              closeExam();
              setView(t.id);
            }}
            className={cn(
              'rounded-md px-4 py-1.5 text-sm font-semibold transition',
              view === t.id
                ? 'bg-[var(--accent)] text-white shadow-sm'
                : 'text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]',
            )}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {view === 'summary' && activeExamId != null && examReturnTo === 'summary' ? (
        <SelectionExamDetailView
          examId={activeExamId}
          embedded
          readOnly
          backLabel="Tổng hợp"
          onBack={backFromExam}
        />
      ) : view === 'summary' ? (
        <SelectionResultsSummary
          contentId={nav.contentId}
          onOpenExam={(examId) => openExam(examId, 'summary')}
        />
      ) : null}

      {view === 'sessions' && (
        <>
          {!exams?.length ? (
            <EmptyState
              title="Chưa có phiên chấm"
              hint="Tạo phiên chấm ở tab Thiết lập (nội dung → Chấm điểm)."
            />
          ) : (
            <div className="space-y-2">
              {exams.map((ex) => (
                <Card
                  key={ex.id}
                  className={cn(
                    'flex cursor-pointer items-center justify-between p-4 transition hover:border-[var(--primary)]',
                    activeExamId === ex.id && 'border-[var(--primary)] ring-1 ring-[var(--primary)]/30',
                  )}
                  onClick={() => openExam(ex.id, 'sessions')}
                >
                  <div>
                    <h3 className="font-semibold">{ex.name}</h3>
                    <p className="text-sm text-[var(--text-muted)]">
                      {formatDisplayDate(ex.exam_date)} · {ex.participant_count} phiếu · {ex.scoring_template}
                    </p>
                  </div>
                  <ChevronRight size={18} className="text-[var(--text-muted)]" />
                </Card>
              ))}
            </div>
          )}

          {activeExamId != null && examReturnTo === 'sessions' && (
            <div className="border-t border-[var(--border)] pt-4">
              <SelectionExamDetailView
                examId={activeExamId}
                embedded
                readOnly
                backLabel="Danh sách phiên"
                onBack={backFromExam}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
