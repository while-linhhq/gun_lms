// App shell: Notion-style sidebar + routed content.
import { NavLink, Route, Routes, Navigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Target,
  CalendarDays,
  BookOpen,
  Boxes,
  LineChart,
  NotebookPen,
  ClipboardList,
  Crosshair,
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
import { ResourcesPage } from '@/pages/ResourcesPage';
import { AnalyticsPage } from '@/pages/AnalyticsPage';
import { JournalPage } from '@/pages/JournalPage';
import { DisciplinesPage } from '@/pages/DisciplinesPage';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

const NAV: NavItem[] = [
  { to: '/dashboard', label: 'Tổng quan', icon: LayoutDashboard },
  { to: '/athletes', label: 'Vận động viên', icon: Users },
  { to: '/sessions', label: 'Buổi tập', icon: Target },
  { to: '/calendar', label: 'Lịch trình', icon: CalendarDays },
  { to: '/plans', label: 'Giáo án & Kế hoạch', icon: BookOpen },
  { to: '/disciplines', label: 'Nội dung bắn', icon: Crosshair },
  { to: '/resources', label: 'Tài nguyên', icon: Boxes },
  { to: '/analytics', label: 'Phân tích', icon: LineChart },
  { to: '/journal', label: 'Nhật ký HLV', icon: NotebookPen },
];

function Sidebar() {
  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--bg-subtle)]">
      <div className="flex items-center gap-2 px-4 py-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[var(--accent)] text-white">
          <ClipboardList size={18} />
        </div>
        <div>
          <div className="text-sm font-semibold leading-tight">Gun LMS</div>
          <div className="text-xs text-[var(--text-muted)]">Quản lý huấn luyện</div>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 px-2 py-2">
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2.5 rounded-md px-3 py-1.5 text-sm transition-colors',
                isActive
                  ? 'bg-[var(--bg-hover)] font-medium text-[var(--text)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]',
              )
            }
          >
            <item.icon size={16} />
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-[var(--border)] px-4 py-3 text-xs text-[var(--text-muted)]">
        Offline • Dữ liệu lưu cục bộ
      </div>
    </aside>
  );
}

export function App() {
  return (
    <div className="flex h-full">
      <Sidebar />
      <main className="h-full flex-1 overflow-auto">
        <div className="mx-auto max-w-6xl px-8 py-8">
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/athletes" element={<AthletesPage />} />
            <Route path="/athletes/:id" element={<AthleteDetailPage />} />
            <Route path="/sessions" element={<SessionsPage />} />
            <Route path="/sessions/:id" element={<SessionDetailPage />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/plans" element={<PlansPage />} />
            <Route path="/disciplines" element={<DisciplinesPage />} />
            <Route path="/resources" element={<ResourcesPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/journal" element={<JournalPage />} />
          </Routes>
        </div>
      </main>
    </div>
  );
}
