// Explorer layout: cây trái + nội dung phải (setup hoặc results).
import { SelectionTree } from './SelectionTree';
import { SelectionAthletesTab } from './SelectionAthletesTab';
import { SelectionCompetitionsTab } from './SelectionCompetitionsTab';
import { SelectionContentsTab } from './SelectionContentsTab';
import { SelectionContentPanel } from './SelectionContentPanel';
import { SelectionResultsPanel } from './SelectionResultsPanel';
import { useSelectionNav } from './selection-context';
import { EmptyState } from '@/components/ui';

export type SelectionExplorerMode = 'setup' | 'results';

function SelectionExplorerPanel({ mode }: { mode: SelectionExplorerMode }) {
  const nav = useSelectionNav();

  if (mode === 'results') {
    if (nav.contentId) {
      return <SelectionResultsPanel />;
    }
    return (
      <EmptyState
        title="Chọn nội dung trên cây"
        hint="Nam/Nữ → Năm → Giải → Nội dung để xem kết quả chấm điểm (phiên và phiếu)."
      />
    );
  }

  if (nav.contentId) {
    return <SelectionContentPanel />;
  }

  if (nav.competitionId) {
    return <SelectionContentsTab embedded />;
  }

  if (nav.seasonId) {
    return <SelectionCompetitionsTab embedded />;
  }

  if (nav.gender && !nav.seasonId) {
    return <SelectionAthletesTab genderLock={nav.gender} />;
  }

  return (
    <EmptyState
      title="Chọn mục trên cây bên trái"
      hint="Nam/Nữ (thêm VĐV) → Năm → Giải → Nội dung. Tại nội dung: Form điểm và Chấm điểm."
    />
  );
}

export function SelectionExplorerPage({ mode = 'setup' }: { mode?: SelectionExplorerMode }) {
  return (
    <div className="grid min-h-[520px] grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <SelectionTree />
      <div className="min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4">
        <SelectionExplorerPanel mode={mode} />
      </div>
    </div>
  );
}
