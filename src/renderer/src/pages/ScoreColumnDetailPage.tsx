// Detail of one score form: spreadsheet with athletes × columns + add/remove columns + export.
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { Spinner } from '@/components/ui';
import { TeamScoreSheet } from '@/components/TeamScoreSheet';

interface ScoreFormDetail {
  id: number;
  team_id: number;
  title: string;
  note: string | null;
  team_name: string;
}

export function ScoreColumnDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const formId = Number(id);

  const { data: form, isLoading } = useQuery<ScoreFormDetail | null>({
    queryKey: ['scoreForms', 'getDetail', id],
    queryFn: () => ipc('scoreForms:getDetail', formId),
    enabled: Number.isFinite(formId),
  });

  if (isLoading) return <Spinner />;
  if (!form) return <div className="py-12 text-center text-[var(--text-muted)]">Không tìm thấy form điểm</div>;

  return (
    <div className="space-y-4">
      <button
        type="button"
        className="flex items-center gap-1 rounded p-1 text-sm text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
        onClick={() => nav('/scores')}
      >
        <ArrowLeft size={18} /> Danh sách cột điểm
      </button>
      <TeamScoreSheet
        formId={form.id}
        teamId={form.team_id}
        formTitle={form.title}
        teamName={form.team_name}
      />
    </div>
  );
}
