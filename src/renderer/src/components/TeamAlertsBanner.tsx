import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertTriangle, HeartPulse, UserX } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import type { TeamAlert } from '@/lib/types';
import { cn } from '@/components/ui';

const ICON: Record<string, typeof AlertTriangle> = {
  injury: HeartPulse,
  inactive: UserX,
  low_attendance: AlertTriangle,
  absent_streak: AlertTriangle,
};

export function TeamAlertsBanner({ teamId }: { teamId: number }) {
  const { data: alerts = [] } = useQuery({
    queryKey: ['teams', 'alerts', teamId],
    queryFn: () => ipc<TeamAlert[]>('teams:alerts', teamId),
    enabled: teamId > 0,
    staleTime: 60_000,
  });

  if (!alerts.length) return null;

  return (
    <div className="mb-5 space-y-2">
      <div className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
        Cảnh báo ({alerts.length})
      </div>
      <div className="grid gap-2 md:grid-cols-2">
        {alerts.map((a, i) => {
          const Icon = ICON[a.type] ?? AlertTriangle;
          return (
            <div
              key={`${a.athlete_id}-${a.type}-${i}`}
              className={cn(
                'flex items-start gap-3 rounded-xl border px-4 py-3 text-sm',
                a.severity === 'danger'
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : 'border-amber-200 bg-amber-50 text-amber-900',
              )}
            >
              <Icon size={18} className="mt-0.5 shrink-0" />
              <div className="min-w-0">
                <Link
                  to={`/athletes/${a.athlete_id}`}
                  state={{ from: 'team', teamId, teamTab: 'members' }}
                  className="font-semibold hover:underline"
                >
                  {a.athlete_name}
                </Link>
                <p className="mt-0.5 opacity-90">{a.message}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
