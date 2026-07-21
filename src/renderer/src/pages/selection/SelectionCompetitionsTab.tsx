// Giải thi tuyển — quản lý giải trong năm đã chọn.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trophy, Trash2 } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useAppDialog } from '@/lib/app-dialog';
import { genderDisplay } from '@/lib/gender';
import { buildSelectionSearch, useSelectionNav } from './selection-context';
import {
  Badge, Button, Card, EmptyState, Input, Label, Modal, Spinner, cn,
} from '@/components/ui';

interface CompetitionRow {
  id: number;
  season_id: number;
  name: string;
  sort_order: number;
  is_active: number;
  content_count: number;
  exam_count: number;
}

export function SelectionCompetitionsTab({ embedded }: { embedded?: boolean } = {}) {
  const nav = useSelectionNav();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { confirm, alert } = useAppDialog();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const { data: competitions, isLoading } = useQuery({
    queryKey: ['selectionCompetitions', 'listBySeason', nav.seasonId],
    queryFn: () => ipc<CompetitionRow[]>('selectionCompetitions:listBySeason', nav.seasonId!),
    enabled: !!nav.seasonId,
  });

  const pickCompetition = (c: CompetitionRow) => {
    nav.setCompetition(c.id);
    if (!embedded) {
      navigate(`/selection/setup${buildSelectionSearch({
        gender: nav.gender,
        year: nav.year,
        seasonId: nav.seasonId,
        competitionId: c.id,
      })}`);
    }
  };

  const createComp = async () => {
    if (!nav.seasonId || !name.trim()) return;
    setSaving(true);
    setErr(null);
    try {
      const row = await ipc<CompetitionRow>('selectionCompetitions:create', {
        season_id: nav.seasonId,
        name: name.trim(),
        sort_order: (competitions?.length ?? 0),
        is_active: 1,
      });
      await qc.invalidateQueries({ queryKey: ['selectionNav', 'getTree'] });
      await qc.invalidateQueries({ queryKey: ['selectionCompetitions'] });
      await qc.invalidateQueries({ queryKey: ['selectionSeasons'] });
      setOpen(false);
      setName('');
      pickCompetition(row);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Lỗi tạo giải');
    } finally {
      setSaving(false);
    }
  };

  const deleteComp = async (c: CompetitionRow) => {
    const parts = [`Xóa giải "${c.name}"?`];
    if (c.content_count > 0) parts.push(`• ${c.content_count} nội dung`);
    if (c.exam_count > 0) parts.push(`• ${c.exam_count} phiên chấm`);
    if (c.content_count > 0 || c.exam_count > 0) {
      parts.push('Dữ liệu liên quan cũng sẽ bị xóa.');
    }

    if (!(await confirm({
      message: parts.join('\n'),
      danger: true,
      confirmLabel: 'Xóa',
    }))) return;

    try {
      await ipc('selectionCompetitions:delete', c.id);
      if (nav.competitionId === c.id) nav.setCompetition(null);
      await qc.invalidateQueries({ queryKey: ['selectionNav', 'getTree'] });
      await qc.invalidateQueries({ queryKey: ['selectionCompetitions'] });
      await qc.invalidateQueries({ queryKey: ['selectionSeasons'] });
      await qc.invalidateQueries({ queryKey: ['selectionContents'] });
      await qc.invalidateQueries({ queryKey: ['selectionExams'] });
    } catch (e) {
      await alert(e instanceof Error ? e.message : 'Không xóa được giải');
    }
  };

  if (!nav.gender || !nav.seasonId) {
    if (embedded) return null;
    return (
      <EmptyState
        title="Chọn năm trước"
        hint="Click vào một năm trên cây bên trái (Nam hoặc Nữ)."
      />
    );
  }

  if (isLoading) return <Spinner />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <Badge color="gold">Giải</Badge>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {genderDisplay(nav.gender)} · {nav.year} — quản lý giải cho năm này
          </p>
        </div>
        <Button onClick={() => { setOpen(true); setErr(null); }}>
          <Plus size={16} /> Thêm giải
        </Button>
      </div>

      {!competitions?.length ? (
        <EmptyState title="Chưa có giải" hint="Tạo giải A, B, C… cho năm này." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {competitions.map((c) => (
            <Card
              key={c.id}
              className={cn(
                'p-4 transition',
                !embedded && 'cursor-pointer hover:border-[var(--primary)] hover:shadow-sm',
                nav.competitionId === c.id && 'border-[var(--primary)] ring-1 ring-[var(--primary)]/30',
              )}
              onClick={!embedded ? () => pickCompetition(c) : undefined}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Trophy size={18} className="shrink-0 text-[var(--gold)]" />
                    <h3 className="truncate font-semibold">{c.name}</h3>
                  </div>
                  <p className="mt-2 text-xs text-[var(--text-muted)]">
                    {c.content_count} nội dung
                    {c.exam_count > 0 ? ` · ${c.exam_count} phiên chấm` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  className="shrink-0 rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ring-red)]"
                  title="Xóa giải"
                  onClick={(e) => {
                    e.stopPropagation();
                    void deleteComp(c);
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Thêm giải">
        <div className="space-y-3">
          {err && <p className="text-sm text-red-500">{err}</p>}
          <div>
            <Label>Tên giải</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: Giải A" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Hủy</Button>
            <Button onClick={createComp} disabled={saving || !name.trim()}>{saving ? 'Đang lưu…' : 'Tạo'}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
