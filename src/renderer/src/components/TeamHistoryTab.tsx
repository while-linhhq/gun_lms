import { useQuery } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { ipc } from '@/lib/ipc';
import type { TeamActivityLogRow } from '@/lib/types';
import { Badge, Card, EmptyState, Spinner } from '@/components/ui';
import { formatDisplayDate } from '@shared/date-utils';

const ACTION_LABEL: Record<string, string> = {
  updated: 'Cập nhật',
  member_added: 'Thêm thành viên',
  member_removed: 'Gỡ thành viên',
  captain_changed: 'Đổi đội trưởng',
  created: 'Tạo / sao chép',
};

const ACTION_COLOR: Record<string, 'blue' | 'green' | 'red' | 'amber' | 'gray'> = {
  updated: 'blue',
  member_added: 'green',
  member_removed: 'red',
  captain_changed: 'amber',
  created: 'gray',
};

function fmtTime(iso: string) {
  try { return `${formatDisplayDate(iso.slice(0, 10))} ${format(parseISO(iso.replace(' ', 'T')), 'HH:mm')}`; }
  catch { return iso; }
}

export function TeamHistoryTab({ teamId }: { teamId: number }) {
  const { data: logs, isLoading } = useQuery({
    queryKey: ['teams', 'activityLog', teamId],
    queryFn: () => ipc<TeamActivityLogRow[]>('teams:activityLog', teamId),
    enabled: teamId > 0,
  });

  if (isLoading) return <Spinner />;
  if (!logs?.length) {
    return <EmptyState title="Chưa có lịch sử" hint="Thay đổi thông tin đội, thành viên hoặc sao chép đội sẽ được ghi lại tại đây." />;
  }

  return (
    <Card className="divide-y divide-[var(--border)]">
      {logs.map((log) => (
        <div key={log.id} className="flex flex-wrap items-start gap-3 px-4 py-3 text-sm">
          <Badge color={ACTION_COLOR[log.action] ?? 'gray'}>
            {ACTION_LABEL[log.action] ?? log.action}
          </Badge>
          <div className="min-w-0 flex-1">
            <p className="text-[var(--text)]">{log.detail || '—'}</p>
            <p className="mt-0.5 text-xs text-[var(--text-faint)]">{fmtTime(log.created_at)}</p>
          </div>
        </div>
      ))}
    </Card>
  );
}
