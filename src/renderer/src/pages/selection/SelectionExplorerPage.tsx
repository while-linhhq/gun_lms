// Explorer layout: cây trái + nội dung phải (setup hoặc results).
import { useState } from 'react';
import { SelectionTree } from './SelectionTree';
import { SelectionAthletesTab } from './SelectionAthletesTab';
import { SelectionCompetitionsTab } from './SelectionCompetitionsTab';
import { SelectionContentsTab } from './SelectionContentsTab';
import { SelectionContentPanel } from './SelectionContentPanel';
import { SelectionResultsPanel } from './SelectionResultsPanel';
import { useSelectionNav } from './selection-context';
import { EmptyState, cn } from '@/components/ui';

export type SelectionExplorerMode = 'setup' | 'results';

function SelectionExplorerPanel({ mode }: { mode: SelectionExplorerMode }) {
  const nav = useSelectionNav();

  if (mode === 'results') {
    if (nav.contentId) {
      return <SelectionResultsPanel />;
    }
    return (
      <EmptyState title="Chưa chọn nội dung" />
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

  return <EmptyState title="Chưa chọn mục" />;
}

export function SelectionExplorerPage({ mode = 'setup' }: { mode?: SelectionExplorerMode }) {
  const [treeCollapsed, setTreeCollapsed] = useState(false);

  return (
    <div
      className={cn(
        'grid h-[calc(100vh-13.5rem)] min-h-[520px] grid-cols-1 gap-4 overflow-hidden transition-[grid-template-columns] duration-200',
        treeCollapsed
          ? 'lg:grid-cols-[48px_minmax(0,1fr)]'
          : 'lg:grid-cols-[260px_minmax(0,1fr)]',
      )}
    >
      <SelectionTree
        collapsed={treeCollapsed}
        onToggle={() => setTreeCollapsed((v) => !v)}
      />
      <div className="selection-scroll min-h-0 min-w-0 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4">
        <SelectionExplorerPanel mode={mode} />
      </div>
    </div>
  );
}
