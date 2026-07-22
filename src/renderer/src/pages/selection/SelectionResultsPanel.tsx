// Tab Kết quả — danh sách phiên + xem phiếu (read-only) theo nội dung.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { genderDisplay } from '@/lib/gender';
import { useSelectionNav } from './selection-context';
import { SelectionExamDetailView } from './SelectionExamDetailPage';
import { Badge, Card, EmptyState, Spinner, cn } from '@/components/ui';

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

export function SelectionResultsPanel() {
  const nav = useSelectionNav();
  const [searchParams] = useSearchParams();
  const [activeExamId, setActiveExamId] = useState<number | null>(null);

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
    if (Number.isFinite(n) && n > 0) setActiveExamId(n);
    else setActiveExamId(null);
  }, [nav.contentId, searchParams]);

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
              onClick={() => setActiveExamId(ex.id)}
            >
              <div>
                <h3 className="font-semibold">{ex.name}</h3>
                <p className="text-sm text-[var(--text-muted)]">
                  {ex.exam_date} · {ex.participant_count} phiếu · {ex.scoring_template}
                </p>
              </div>
              <ChevronRight size={18} className="text-[var(--text-muted)]" />
            </Card>
          ))}
        </div>
      )}

      {activeExamId != null && (
        <div className="border-t border-[var(--border)] pt-4">
          <SelectionExamDetailView
            examId={activeExamId}
            embedded
            readOnly
            onBack={() => setActiveExamId(null)}
          />
        </div>
      )}
    </div>
  );
}
