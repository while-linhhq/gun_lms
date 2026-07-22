// Explorer layout: cây trái + nội dung phải.
import { SelectionTree } from './SelectionTree';
import { SelectionAthletesTab } from './SelectionAthletesTab';
import { SelectionCompetitionsTab } from './SelectionCompetitionsTab';
import { SelectionContentsTab } from './SelectionContentsTab';
import { SelectionContentPanel } from './SelectionContentPanel';
import { useSelectionNav } from './selection-context';
import { EmptyState } from '@/components/ui';

function SelectionExplorerPanel() {
  const nav = useSelectionNav();

  if (nav.contentId) {
    return <SelectionContentPanel />;
  }

  if (nav.competitionId) {
    return <SelectionContentsTab embedded />;
  }

  if (nav.seasonId) {
    return <SelectionCompetitionsTab embedded />;
  }

  // Gender node (Nam/Nữ) — manage selection pool for that specialty
  if (nav.gender && !nav.seasonId) {
    return <SelectionAthletesTab genderLock={nav.gender} />;
  }

  return (
    <EmptyState
      title="Chọn mục trên cây bên trái"
      hint="Nam/Nữ (thêm VĐV) → Năm → Giải → Nội dung. Tại nội dung bạn có thể xem Form điểm và Chấm điểm."
    />
  );
}

export function SelectionExplorerPage() {
  return (
    <div className="grid min-h-[520px] grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <SelectionTree />
      <div className="min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4">
        <SelectionExplorerPanel />
      </div>
    </div>
  );
}
