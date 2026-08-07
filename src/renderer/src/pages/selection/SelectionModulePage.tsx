// Thi tuyển module shell — tabs: Thiết lập | Kết quả | Bia giả lập.

import { NavLink, Outlet, Navigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Trophy } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { cn } from '@/components/ui';
import { genderDisplay } from '@/lib/gender';
import { SelectionNavProvider, useSelectionNav } from './selection-context';

type TabMode = 'setup' | 'results' | 'targets' | 'forms';

const PRIMARY_TABS: { to: string; label: string; mode: TabMode }[] = [
  { to: '/selection/setup', label: 'Thiết lập', mode: 'setup' },
  { to: '/selection/results', label: 'Kết quả', mode: 'results' },
  { to: '/selection/targets', label: 'Bia giả lập', mode: 'targets' },
  { to: '/selection/forms', label: 'Form điểm', mode: 'forms' },
];

function tabMode(pathname: string): TabMode {
  if (pathname.startsWith('/selection/results')) return 'results';
  if (pathname.startsWith('/selection/targets')) return 'targets';
  if (pathname.startsWith('/selection/forms')) return 'forms';
  return 'setup';
}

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

  const mode = tabMode(location.pathname);
  const showTreeBreadcrumb = mode === 'setup' || mode === 'results';

  const subtitle =
    mode === 'results'
      ? 'Xem kết quả chấm điểm theo nội dung — chọn trên cây bên trái'
      : mode === 'targets'
        ? 'Danh mục bia chuẩn ISSF — thử click chấm phát trên mặt bia'
        : mode === 'forms'
          ? 'Danh mục form điểm chuẩn — gán bia theo nội dung tại Thiết lập'
          : 'Thiết lập thi tuyển — Nam/Nữ (pool VĐV) → Năm → Giải → Nội dung';

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center gap-2">
          <Trophy size={24} className="text-[var(--gold)]" />
          <h1 className="text-2xl font-bold">Thi tuyển</h1>
        </div>
        <p className="mt-1 text-sm text-[var(--text-muted)]">{subtitle}</p>
        {showTreeBreadcrumb && <SelectionBreadcrumb />}
      </div>

      <nav
        aria-label="Màn hình thi tuyển"
        className="flex flex-wrap gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-1"
      >
        {PRIMARY_TABS.map((t) => (
          <NavLink
            key={t.to}
            to={{
              pathname: t.to,
              // Tree context only for setup/results; targets/forms are standalone catalogs
              search: t.mode === 'targets' || t.mode === 'forms' ? '' : location.search,
            }}
            className={() => {
              const active = mode === t.mode;
              return cn(
                'rounded-md border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
                active
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-sm'
                  : 'border-transparent text-[var(--text-muted)] hover:border-[var(--border)] hover:bg-[var(--surface)] hover:text-[var(--text)]',
              );
            }}
            aria-current={mode === t.mode ? 'page' : undefined}
          >
            {t.label}
          </NavLink>
        ))}
      </nav>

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
