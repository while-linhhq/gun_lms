// App shell: Olympic-themed dark sidebar + routed content.
import { useState, useCallback } from 'react';
import { NavLink, Route, Routes, Navigate, useLocation, useParams } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  CalendarDays,
  BookOpen,
  Boxes,
  LineChart,
  NotebookPen,
  Crosshair,
  UsersRound,
  ClipboardList,
  Trophy,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/components/ui';
import { DashboardPage } from '@/pages/DashboardPage';
import { AthletesPage } from '@/pages/AthletesPage';
import { AthleteDetailPage } from '@/pages/AthleteDetailPage';
import { SessionsPage } from '@/pages/SessionsPage';
import { SessionDetailPage } from '@/pages/SessionDetailPage';
import { CalendarPage } from '@/pages/CalendarPage';
import { PlansPage } from '@/pages/PlansPage';
import { TrainingYearsPage } from '@/pages/TrainingYearsPage';
import { ResourcesPage } from '@/pages/ResourcesPage';
import { AnalyticsPage } from '@/pages/AnalyticsPage';
import { PlanFormPage } from '@/pages/PlanFormPage';
import { PeriodFormPage } from '@/pages/PeriodFormPage';
import { JournalPage } from '@/pages/JournalPage';
import { DisciplinesPage } from '@/pages/DisciplinesPage';
import { TeamsPage } from '@/pages/TeamsPage';
import { TeamDetailPage } from '@/pages/TeamDetailPage';
import { ScoresPage } from '@/pages/ScoresPage';
import { ScoreColumnDetailPage } from '@/pages/ScoreColumnDetailPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { SelectionModulePage } from '@/pages/selection/SelectionModulePage';
import { SelectionExplorerPage } from '@/pages/selection/SelectionExplorerPage';
import { SelectionExamDetailPage } from '@/pages/selection/SelectionExamDetailPage';
import { SelectionTargetsTab } from '@/pages/selection/SelectionTargetsTab';
import { SelectionFormsCatalogTab } from '@/pages/selection/SelectionFormsCatalogTab';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

const NAV: NavItem[] = [
  { to: '/dashboard', label: 'Tổng quan', icon: LayoutDashboard },
  { to: '/athletes', label: 'Vận động viên', icon: Users },
  { to: '/teams', label: 'Quản lý đội', icon: UsersRound },
  // Buổi tập — tạm ẩn Phase 1 (route vẫn hoạt động qua Quản lý đội)
  { to: '/disciplines', label: 'Nội dung bắn', icon: Crosshair },
  { to: '/calendar', label: 'Lịch trình', icon: CalendarDays },
  { to: '/plans', label: 'Giáo án & Kế hoạch', icon: BookOpen },
  { to: '/resources', label: 'Trang thiết bị', icon: Boxes },
  { to: '/selection', label: 'Thi tuyển', icon: Trophy },
  { to: '/scores', label: 'Điểm', icon: ClipboardList },
  { to: '/analytics', label: 'Phân tích', icon: LineChart },
  { to: '/journal', label: 'Nhật ký HLV', icon: NotebookPen },
];

/** Five Olympic rings, rendered compactly as a brand mark. */
function OlympicRings({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 88 40" className={className} aria-hidden="true">
      <g fill="none" strokeWidth="4">
        <circle cx="16" cy="16" r="12" stroke="#0081c8" />
        <circle cx="44" cy="16" r="12" stroke="#fcb131" />
        <circle cx="72" cy="16" r="12" stroke="#009f3d" />
        <circle cx="30" cy="28" r="12" stroke="#ee334e" />
        <circle cx="58" cy="28" r="12" stroke="#ffffff" />
      </g>
    </svg>
  );
}

function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  return (
    <aside className="relative flex h-full shrink-0 flex-col overflow-hidden bg-[var(--navy)] text-white/90 transition-all duration-200" style={{ width: collapsed ? 64 : 256 }}>
      {/* subtle ambient glow */}
      <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[var(--ring-blue)]/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-20 -left-16 h-56 w-56 rounded-full bg-[var(--gold)]/10 blur-3xl" />

      {/* Brand + Toggle */}
      <div className={cn('relative flex pt-5 pb-4', collapsed ? 'flex-col items-center gap-2 px-2' : 'items-center gap-3 px-4')}>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15 backdrop-blur">
          <Crosshair size={18} className="text-[var(--gold)]" />
        </div>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[15px] font-bold leading-tight tracking-tight">
              Gun<span className="text-[var(--gold)]">LMS</span>
            </div>
            <div className="truncate text-[11px] font-medium uppercase tracking-[0.14em] text-white/45">
              Shooting Team
            </div>
          </div>
        )}
        <button
          onClick={onToggle}
          className={cn('shrink-0 rounded-md p-1.5 text-white/50 transition-colors hover:bg-white/10 hover:text-white', !collapsed && 'ml-auto')}
          title={collapsed ? 'Mở sidebar' : 'Ẩn sidebar'}
        >
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
      </div>

      {/* Olympic ring strip */}
      {!collapsed && <div className="ring-strip mx-5 h-1 rounded-full opacity-90" />}

      <nav className="relative mt-4 flex-1 space-y-1 overflow-y-auto px-3 pb-2">
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            title={collapsed ? item.label : undefined}
            className={({ isActive }) =>
              cn(
                'group relative flex items-center gap-3 rounded-lg border px-3 transition-colors',
                collapsed ? 'justify-center py-2' : 'py-2',
                'text-sm',
                isActive
                  ? 'border-white/20 bg-white/15 font-bold text-white shadow-[inset_3px_0_0_var(--gold)]'
                  : 'border-transparent font-medium text-white/60 hover:bg-white/5 hover:text-white',
              )
            }
          >
            {({ isActive }) => (
              <>
                {!collapsed && (
                  <span
                    className={cn(
                      'absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-[var(--gold)] transition-opacity',
                      isActive ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                )}
                <item.icon
                  size={18}
                  className={cn(
                    'shrink-0 transition-colors',
                    isActive ? 'text-[var(--gold)]' : 'text-white/50 group-hover:text-white/80',
                  )}
                />
                {!collapsed && item.label}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="relative border-t border-white/10 px-3 py-2">
        <NavLink
          to="/settings"
          title={collapsed ? 'Cài đặt' : undefined}
          className={({ isActive }) =>
            cn(
              'group relative flex items-center gap-3 rounded-lg border px-3 transition-colors',
              collapsed ? 'justify-center py-2' : 'py-2',
              'text-sm',
              isActive
                ? 'border-white/20 bg-white/15 font-bold text-white shadow-[inset_3px_0_0_var(--gold)]'
                : 'border-transparent font-medium text-white/60 hover:bg-white/5 hover:text-white',
            )
          }
        >
          {({ isActive }) => (
            <>
              {!collapsed && (
                <span
                  className={cn(
                    'absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-[var(--gold)] transition-opacity',
                    isActive ? 'opacity-100' : 'opacity-0',
                  )}
                />
              )}
              <Settings
                size={18}
                className={cn(
                  'shrink-0 transition-colors',
                  isActive ? 'text-[var(--gold)]' : 'text-white/50 group-hover:text-white/80',
                )}
              />
              {!collapsed && 'Cài đặt'}
            </>
          )}
        </NavLink>
      </div>

      {!collapsed && (
        <div className="relative border-t border-white/10 px-5 py-3">
          <div className="flex items-center gap-2 text-[11px] font-medium text-white/45">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--ring-green)] shadow-[0_0_8px] shadow-[var(--ring-green)]" />
            Offline • Dữ liệu lưu cục bộ
          </div>
        </div>
      )}
    </aside>
  );
}

function RedirectToSetup() {
  const location = useLocation();
  return <Navigate to={{ pathname: '/selection/setup', search: location.search }} replace />;
}

function RedirectScoringDetail() {
  const { id } = useParams();
  const location = useLocation();
  const sp = new URLSearchParams(location.search);
  sp.set('view', 'scoring');
  if (id) sp.set('examId', id);
  const qs = sp.toString();
  return <Navigate to={{ pathname: '/selection/setup', search: qs ? `?${qs}` : '' }} replace />;
}

export function App() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const toggleSidebar = useCallback(() => setSidebarCollapsed((v) => !v), []);

  return (
    <div className="flex h-full">
      <Sidebar collapsed={sidebarCollapsed} onToggle={toggleSidebar} />
      <main className="h-full min-w-0 flex-1 overflow-auto">
        <div className="mx-auto w-full max-w-[1800px] px-4 py-6 sm:px-5 sm:py-8 lg:px-8">
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/athletes" element={<AthletesPage />} />
            <Route path="/athletes/:id" element={<AthleteDetailPage />} />
            <Route path="/teams" element={<TeamsPage />} />
            <Route path="/teams/:id" element={<TeamDetailPage />} />
            <Route path="/sessions" element={<SessionsPage />} />
            <Route path="/sessions/:id" element={<SessionDetailPage />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/plans" element={<TrainingYearsPage />} />
            <Route path="/plans/year/:yearId" element={<PlansPage />} />
            <Route path="/plans/library/create" element={<PlanFormPage />} />
            <Route path="/plans/library/:id" element={<PlanFormPage />} />
            <Route path="/plans/period/create" element={<PeriodFormPage />} />
            <Route path="/plans/period/:id" element={<PeriodFormPage />} />
            <Route path="/disciplines" element={<DisciplinesPage />} />
            <Route path="/resources" element={<ResourcesPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/journal" element={<JournalPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/selection" element={<SelectionModulePage />}>
              <Route path="athletes" element={<RedirectToSetup />} />
              <Route path="setup/scoring/:id" element={<RedirectScoringDetail />} />
              <Route path="setup" element={<SelectionExplorerPage mode="setup" />} />
              <Route path="results" element={<SelectionExplorerPage mode="results" />} />
              <Route path="targets" element={<SelectionTargetsTab />} />
              <Route path="forms" element={<SelectionFormsCatalogTab />} />
              <Route path="specialty" element={<RedirectToSetup />} />
              <Route path="competitions" element={<RedirectToSetup />} />
              <Route path="contents" element={<RedirectToSetup />} />
              <Route path="scoring" element={<RedirectToSetup />} />
              <Route path="scoring/:id" element={<RedirectScoringDetail />} />
            </Route>
            <Route path="/scores" element={<ScoresPage />} />
            <Route path="/scores/selection/:id" element={<SelectionExamDetailPage />} />
            <Route path="/scores/legacy/:id" element={<ScoreColumnDetailPage />} />
            <Route path="/scores/:id" element={<ScoreColumnDetailPage />} />
          </Routes>
        </div>
      </main>
    </div>
  );
}
