// Panel nội dung: 2 tab Form điểm | Chấm điểm (luôn hiện) + sub-form phiên chấm.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ipc } from '@/lib/ipc';
import { useAppDialog } from '@/lib/app-dialog';
import { useSelectionNav } from './selection-context';
import { SelectionFormsTab } from './SelectionFormsTab';
import { SelectionScoringTab } from './SelectionScoringTab';
import { cn } from '@/components/ui';

interface ContentContext {
  id: number;
  is_active: number;
}

function ContentViewTabs({
  activeView,
  onSwitch,
}: {
  activeView: 'form' | 'scoring';
  onSwitch: (view: 'form' | 'scoring') => void;
}) {
  return (
    <div className="mb-4 flex gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)]/60 p-1">
      {(['form', 'scoring'] as const).map((v) => (
        <button
          key={v}
          type="button"
          onClick={() => onSwitch(v)}
          className={cn(
            'flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition',
            activeView === v
              ? 'bg-[var(--bg)] text-[var(--text)] shadow-sm'
              : 'text-[var(--text-muted)] hover:text-[var(--text)]',
          )}
        >
          {v === 'form' ? 'Form điểm' : 'Chấm điểm'}
        </button>
      ))}
    </div>
  );
}

export function SelectionContentPanel() {
  const nav = useSelectionNav();
  const { confirm } = useAppDialog();
  const [searchParams] = useSearchParams();
  const [activeExamId, setActiveExamId] = useState<number | null>(null);
  const [configOpen, setConfigOpen] = useState(false);

  const { data: content } = useQuery({
    queryKey: ['selectionContents', 'getWithContext', nav.contentId],
    queryFn: () => ipc<ContentContext | null>('selectionContents:getWithContext', nav.contentId!),
    enabled: !!nav.contentId,
  });

  const formDisabled = content != null && !content.is_active;

  useEffect(() => {
    const raw = searchParams.get('examId');
    const n = raw ? Number(raw) : NaN;
    if (Number.isFinite(n) && n > 0) {
      setActiveExamId(n);
      nav.setView('scoring');
    } else {
      setActiveExamId(null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ reset khi đổi nội dung hoặc deep-link
  }, [nav.contentId, searchParams]);

  const promptEnableForm = async (): Promise<boolean> => {
    const ok = await confirm({
      message: 'Form điểm đã tắt - vui lòng thay đổi trạng thái để chấm',
      confirmLabel: 'Ok',
      cancelLabel: 'Hủy',
    });
    if (ok) {
      nav.setView('form');
      setConfigOpen(true);
    }
    return ok;
  };

  const guardScoringAction = async (action: () => void) => {
    if (formDisabled) {
      await promptEnableForm();
      return;
    }
    action();
  };

  const handleTabSwitch = async (view: 'form' | 'scoring') => {
    if (view === 'scoring' && formDisabled) {
      await promptEnableForm();
      return;
    }
    nav.setView(view);
  };

  return (
    <div>
      <ContentViewTabs activeView={nav.view} onSwitch={(v) => void handleTabSwitch(v)} />
      {nav.view === 'form' ? (
        <SelectionFormsTab
          embedded
          configOpen={configOpen}
          onConfigOpenChange={setConfigOpen}
          onGoScoring={() => void guardScoringAction(() => nav.setView('scoring'))}
        />
      ) : (
        <SelectionScoringTab
          embedded
          activeExamId={activeExamId}
          onOpenExam={(id) => void guardScoringAction(() => setActiveExamId(id))}
          onCloseExam={() => setActiveExamId(null)}
          onCreateExam={(id) => void guardScoringAction(() => setActiveExamId(id))}
          onRequestEnableForm={() => void promptEnableForm()}
          formDisabled={formDisabled}
        />
      )}
    </div>
  );
}
