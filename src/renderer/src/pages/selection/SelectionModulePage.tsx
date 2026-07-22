// Thi tuyển module shell — thiết lập (Explorer: Nam/Nữ → năm → giải → nội dung).

import { Outlet, Navigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Trophy } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { genderDisplay } from '@/lib/gender';
import { SelectionNavProvider, useSelectionNav } from './selection-context';

function SelectionBreadcrumb() {
  const nav = useSelectionNav();
  const { data: labels } = useQuery({
    queryKey: ['selectionNav', 'getContextLabels', nav.seasonId, nav.competitionId, nav.contentId],
    queryFn: () => ipc<{
      season?: { gender: string; year: number } | null;
      competition?: { name: string } | null;
      content?: { name: string; scoring_template: string } | null;
    }>('selectionNav:getContextLabels', {
      seasonId: nav.seasonId,
      competitionId: nav.competitionId,
      contentId: nav.contentId,
    }),
    enabled: !!(nav.seasonId || nav.competitionId || nav.contentId),
  });

  const parts: string[] = [];
  const season = labels?.season;
  if (season) parts.push(`${genderDisplay(season.gender)} · ${season.year}`);
  else if (nav.gender) parts.push(genderDisplay(nav.gender));
  else if (nav.year) parts.push(String(nav.year));

  if (labels?.competition?.name) parts.push(labels.competition.name);
  else if (nav.competitionId) parts.push(`Giải #${nav.competitionId}`);

  if (labels?.content?.name) parts.push(`${labels.content.name} (${labels.content.scoring_template})`);
  else if (nav.contentId) parts.push(`Nội dung #${nav.contentId}`);

  if (parts.length === 0) return null;

  return (
    <p className="text-xs text-[var(--text-muted)]">
      Đang chọn: {parts.join(' → ')}
    </p>
  );
}

function SelectionModuleInner() {
  const location = useLocation();
  if (location.pathname === '/selection' || location.pathname === '/selection/') {
    return <Navigate to="/selection/setup" replace />;
  }

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center gap-2">
          <Trophy size={24} className="text-[var(--gold)]" />
          <h1 className="text-2xl font-bold">Thi tuyển</h1>
        </div>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Thiết lập thi tuyển — chọn Nam/Nữ để thêm VĐV, rồi Năm → Giải → Nội dung
        </p>
        <SelectionBreadcrumb />
      </div>

      <Outlet />
    </div>
  );
}

export function SelectionModulePage() {
  return (
    <SelectionNavProvider>
      <SelectionModuleInner />
    </SelectionNavProvider>
  );
}
