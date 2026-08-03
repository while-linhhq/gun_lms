// Scores hub: Huấn luyện (placeholder) | Biểu mẫu cũ.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { Plus, FileSpreadsheet, Pencil, Trash2, ChevronRight, Construction } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useAppDialog } from '@/lib/app-dialog';
import { useList } from '@/lib/hooks';
import {
  Badge, Button, Card, EmptyState, Input, Label, Modal, PageHeader, Select, Spinner, Textarea, cn,
} from '@/components/ui';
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
    <div>
      <PageHeader
        title="Điểm"
        subtitle="Huấn luyện và biểu mẫu đánh giá cũ. Thi tuyển → menu Thi tuyển."
      />

      <div role="tablist" aria-label="Điểm" className="mb-5 flex gap-1 border-b border-[var(--border)]">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            id={`scores-tab-${t.id}`}
            role="tab"
            aria-selected={tab === t.id}
            aria-controls="scores-tabpanel"
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            onKeyDown={(event) => {
              const index = TABS.findIndex((item) => item.id === t.id);
              const nextIndex = event.key === 'ArrowRight' ? (index + 1) % TABS.length
                : event.key === 'ArrowLeft' ? (index - 1 + TABS.length) % TABS.length
                  : event.key === 'Home' ? 0
                    : event.key === 'End' ? TABS.length - 1 : null;
              if (nextIndex == null) return;
              event.preventDefault();
              const next = TABS[nextIndex];
              setTab(next.id);
              document.getElementById(`scores-tab-${next.id}`)?.focus();
            }}
            className={cn(
              'border-b-2 px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
              tab === t.id
                ? 'border-[var(--accent)] text-[var(--text)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div id="scores-tabpanel" role="tabpanel" aria-labelledby={`scores-tab-${tab}`}>
        {tab === 'training' && <TrainingPlaceholder />}
        {tab === 'legacy' && <LegacyScoreFormsTab />}
      </div>
    </div>
  );
}

function TrainingPlaceholder() {
  return (
    <Card className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--accent)]/10 text-[var(--accent)]">
        <Construction size={24} />
      </div>
      <h2 className="text-lg font-bold text-[var(--text)]">Điểm huấn luyện</h2>
      <p className="mt-1 max-w-md text-sm text-[var(--text-muted)]">
        Đang phát triển. Chấm điểm buổi tập vẫn dùng trong chi tiết buổi tập (SessionEvaluation).
      </p>
    </Card>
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
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['scoreForms'] }),
      qc.invalidateQueries({ queryKey: ['scoreForms:listDetailed'] }),
    ]);
    setOpen(false);
    resetForm();
  };

  const remove = async (id: number) => {
    if (!(await confirm({ message: 'Xóa form điểm này?', danger: true, confirmLabel: 'Xóa' }))) return;
    await ipc('scoreForms:delete', id);
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['scoreForms'] }),
      qc.invalidateQueries({ queryKey: ['scoreForms:listDetailed'] }),
    ]);
  };

  if (isLoading) return <Spinner />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Badge color="gray">Biểu mẫu cũ</Badge>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Form cột điểm Excel — giữ song song trong Phase 1, sẽ chuyển đổi sau.
          </p>
        </div>
        <Button variant="primary" onClick={openCreate}><Plus size={16} /> Thêm form</Button>
      </div>

      {allForms?.length === 0 && (
        <EmptyState title="Chưa có biểu mẫu cũ" hint="Nhấn Thêm form để tạo biểu mẫu điểm đầu tiên." />
      )}

      {allForms && allForms.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {allForms.map((f) => (
            <Card key={f.id} className="group p-4 transition hover:border-[var(--accent)] hover:shadow-[var(--shadow-sm)] focus-within:border-[var(--accent)]">
              <div className="mb-3 flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)]/10 text-[var(--accent)]">
                    <FileSpreadsheet size={19} />
                  </span>
                  <h3 className="truncate font-semibold text-[var(--text)]">{f.title}</h3>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                    onClick={() => openEdit(f)}
                    title={`Sửa ${f.title}`}
                    aria-label={`Sửa ${f.title}`}
                  ><Pencil size={14} /></button>
                  <button
                    type="button"
                    className="rounded-md p-1.5 text-[var(--ring-red)] hover:bg-[var(--ring-red)]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-red)]"
                    onClick={() => { void remove(f.id); }}
                    title={`Xóa ${f.title}`}
                    aria-label={`Xóa ${f.title}`}
                  ><Trash2 size={14} /></button>
                </div>
              </div>
              <div className="space-y-1 text-xs text-[var(--text-muted)]">
                <p>Đội: <span className="font-medium text-[var(--text)]">{f.team_name}</span></p>
                <p>Cột: {f.column_count} · VĐV: {f.athlete_count}</p>
              </div>
              {f.note && <p className="mt-2 line-clamp-2 text-xs italic text-[var(--text-muted)]">{f.note}</p>}
              <button
                type="button"
                className="mt-3 flex w-full items-center justify-end gap-1 rounded-md py-1 text-xs font-medium text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                onClick={() => nav(`/scores/legacy/${f.id}`)}
              >
                Mở biểu mẫu <ChevronRight size={15} />
              </button>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => { setOpen(false); resetForm(); }} title={editForm ? 'Sửa form điểm' : 'Thêm form điểm'}>
        <div className="space-y-4">
          <div>
            <Label htmlFor="score-form-title">Tên form</Label>
            <Input id="score-form-title" value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="VD: Đánh giá tháng 7" autoFocus />
          </div>
          <div>
            <Label htmlFor="score-form-team">Đội</Label>
            <Select id="score-form-team" value={formTeam} onChange={(e) => setFormTeam(Number(e.target.value))}>
              <option value={0}>— Chọn đội —</option>
              {teams?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </div>
          <div>
            <Label htmlFor="score-form-note">Ghi chú</Label>
            <Textarea id="score-form-note" value={formNote} onChange={(e) => setFormNote(e.target.value)} rows={3} />
          </div>
          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
            <Button onClick={() => { setOpen(false); resetForm(); }}>Hủy</Button>
            <Button variant="primary" onClick={() => { void save(); }} disabled={!formTitle.trim() || !formTeam}>
              {editForm ? 'Lưu thay đổi' : 'Tạo form'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
