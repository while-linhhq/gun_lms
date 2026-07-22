// Scores hub: Huấn luyện (placeholder) | Biểu mẫu cũ.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { Plus, FileSpreadsheet, Pencil, Trash2, ChevronRight, Construction } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useAppDialog } from '@/lib/app-dialog';
import { useList } from '@/lib/hooks';
import { Button, Modal, Spinner, cn, Badge } from '@/components/ui';
import type { ScoreFormRow, TeamRow } from '@/lib/types';

interface ScoreFormDetailedRow extends ScoreFormRow {
  team_name: string;
  column_count: number;
  athlete_count: number;
}

type ScoresTab = 'training' | 'legacy';

const TABS: { id: ScoresTab; label: string }[] = [
  { id: 'training', label: 'Huấn luyện' },
  { id: 'legacy', label: 'Biểu mẫu cũ' },
];

export function ScoresPage() {
  const [tab, setTab] = useState<ScoresTab>('legacy');

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Điểm</h1>
        <p className="text-sm text-[var(--text-muted)]">Huấn luyện và biểu mẫu đánh giá cũ. Thi tuyển → menu Thi tuyển.</p>
      </div>

      <div className="flex gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              'flex-1 rounded-md px-3 py-2 text-sm font-medium transition',
              tab === t.id
                ? 'bg-[var(--bg)] text-[var(--text)] shadow-sm'
                : 'text-[var(--text-muted)] hover:text-[var(--text)]',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'training' && <TrainingPlaceholder />}
      {tab === 'legacy' && <LegacyScoreFormsTab />}
    </div>
  );
}

function TrainingPlaceholder() {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] py-10 text-center">
      <Construction size={24} className="mb-2 text-[var(--text-faint)]" />
      <h2 className="text-lg font-semibold">Điểm huấn luyện</h2>
      <p className="mt-1 max-w-md text-sm text-[var(--text-muted)]">
        Đang phát triển. Chấm điểm buổi tập vẫn dùng trong chi tiết buổi tập (SessionEvaluation).
      </p>
    </div>
  );
}

function LegacyScoreFormsTab() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { confirm } = useAppDialog();
  const [open, setOpen] = useState(false);
  const [editForm, setEditForm] = useState<ScoreFormRow | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formTeam, setFormTeam] = useState(0);
  const [formNote, setFormNote] = useState('');

  const { data: teams } = useList<TeamRow>('teams');
  const { data: allForms, isLoading } = useQuery<ScoreFormDetailedRow[]>({
    queryKey: ['scoreForms:listDetailed'],
    queryFn: () => ipc('scoreForms:listDetailed'),
  });

  const resetForm = () => {
    setFormTitle('');
    setFormTeam(0);
    setFormNote('');
    setEditForm(null);
  };

  const openCreate = () => {
    resetForm();
    setOpen(true);
  };

  const openEdit = (f: ScoreFormRow) => {
    setEditForm(f);
    setFormTitle(f.title);
    setFormTeam(f.team_id);
    setFormNote(f.note ?? '');
    setOpen(true);
  };

  const save = async () => {
    if (!formTitle.trim() || !formTeam) return;
    if (editForm) {
      await ipc('scoreForms:update', editForm.id, { title: formTitle.trim(), team_id: formTeam, note: formNote.trim() || null });
    } else {
      await ipc('scoreForms:create', { title: formTitle.trim(), team_id: formTeam, note: formNote.trim() || null });
    }
    await qc.invalidateQueries({ queryKey: ['scoreForms'] });
    setOpen(false);
    resetForm();
  };

  const remove = async (id: number) => {
    if (!(await confirm({ message: 'Xóa form điểm này?', danger: true, confirmLabel: 'Xóa' }))) return;
    await ipc('scoreForms:delete', id);
    await qc.invalidateQueries({ queryKey: ['scoreForms'] });
  };

  if (isLoading) return <Spinner />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <Badge color="gray">Biểu mẫu cũ</Badge>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Form cột điểm Excel — giữ song song trong Phase 1, sẽ chuyển đổi sau.
          </p>
        </div>
        <Button onClick={openCreate}><Plus size={16} /> Thêm form</Button>
      </div>

      {allForms?.length === 0 && (
        <div className="py-12 text-center text-[var(--text-muted)]">
          <FileSpreadsheet size={48} className="mx-auto mb-3 opacity-30" />
          <p>Chưa có biểu mẫu cũ.</p>
        </div>
      )}

      {allForms && allForms.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {allForms.map((f) => (
            <div
              key={f.id}
              className="group cursor-pointer rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 transition hover:border-[var(--primary)] hover:shadow-sm"
              onClick={() => nav(`/scores/legacy/${f.id}`)}
            >
              <div className="mb-2 flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet size={20} className="shrink-0 text-[var(--primary)]" />
                  <h3 className="font-semibold">{f.title}</h3>
                </div>
                <div className="flex gap-1 opacity-0 group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
                  <button className="rounded p-1 hover:bg-[var(--bg-hover)]" onClick={() => openEdit(f)}><Pencil size={14} /></button>
                  <button className="rounded p-1 hover:bg-[var(--bg-hover)] text-red-500" onClick={() => remove(f.id)}><Trash2 size={14} /></button>
                </div>
              </div>
              <div className="space-y-1 text-xs text-[var(--text-muted)]">
                <p>Đội: {f.team_name}</p>
                <p>Cột: {f.column_count} · VĐV: {f.athlete_count}</p>
              </div>
              {f.note && <p className="mt-1 text-xs italic text-[var(--text-muted)]">{f.note}</p>}
              <div className="mt-2 flex justify-end">
                <ChevronRight size={16} className="text-[var(--text-muted)]" />
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => { setOpen(false); resetForm(); }} title={editForm ? 'Sửa form điểm' : 'Thêm form điểm'}>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-sm font-medium">Tên form</label>
            <input className="w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)]" value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="VD: Đánh giá tháng 7" />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Đội</label>
            <select
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)]"
              value={formTeam}
              onChange={(e) => setFormTeam(Number(e.target.value))}
            >
              <option value={0}>— Chọn đội —</option>
              {teams?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Ghi chú</label>
            <textarea
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)]"
              value={formNote}
              onChange={(e) => setFormNote(e.target.value)}
              rows={2}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => { setOpen(false); resetForm(); }}>Hủy</Button>
            <Button variant="primary" onClick={save} disabled={!formTitle.trim() || !formTeam}>
              {editForm ? 'Lưu' : 'Tạo form'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
