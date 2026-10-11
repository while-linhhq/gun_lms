// Coach journal: free-form notes after sessions.
import { useState } from 'react';
import { Plus, NotebookPen, Pencil, Trash2 } from 'lucide-react';
import { useList, useCreate, useUpdate, useRemove } from '@/lib/hooks';
import type { CoachJournalRow } from '@/lib/types';
import {
  Card, PageHeader, Button, Textarea, Select, Label, Modal, Badge, Spinner, EmptyState,
} from '@/components/ui';
import { DatePicker } from '@/components/DatePicker';
import { formatDisplayDate } from '@shared/date-utils';
import { useAppDialog } from '@/lib/app-dialog';

const MOODS: Record<string, { label: string; color: 'green' | 'gray' | 'red' }> = {
  positive: { label: 'Tích cực', color: 'green' },
  neutral: { label: 'Bình thường', color: 'gray' },
  negative: { label: 'Cần cải thiện', color: 'red' },
};

const emptyForm = { journal_date: '', content: '', mood: 'positive' };

export function JournalPage() {
  const { confirm } = useAppDialog();
  const { data, isLoading } = useList<CoachJournalRow>('coachJournal');
  const create = useCreate<CoachJournalRow>('coachJournal');
  const update = useUpdate<CoachJournalRow>('coachJournal');
  const remove = useRemove('coachJournal');

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CoachJournalRow | null>(null);
  const [f, setF] = useState(emptyForm);
  const [pending, setPending] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setF(emptyForm);
    setOpen(true);
  };

  const openEdit = (row: CoachJournalRow) => {
    setEditing(row);
    setF({
      journal_date: row.journal_date ?? '',
      content: row.content ?? '',
      mood: row.mood || 'positive',
    });
    setOpen(true);
  };

  const closeModal = () => {
    setOpen(false);
    setEditing(null);
    setF(emptyForm);
  };

  const submit = async () => {
    if (!f.content.trim() || pending) return;
    setPending(true);
    try {
      const payload = {
        journal_date: f.journal_date || new Date().toISOString().slice(0, 10),
        content: f.content.trim(),
        mood: f.mood,
      };
      if (editing) {
        await update.mutateAsync({ id: editing.id, payload });
      } else {
        await create.mutateAsync(payload);
      }
      closeModal();
    } finally {
      setPending(false);
    }
  };

  const removeNote = async (row: CoachJournalRow) => {
    if (!(await confirm({
      message: `Xóa ghi chú ngày ${formatDisplayDate(row.journal_date)}?`,
      danger: true,
      confirmLabel: 'Xóa',
    }))) return;
    await remove.mutateAsync(row.id);
  };

  return (
    <div>
      <PageHeader
        title="Nhật ký HLV"
        subtitle="Ghi nhận sau mỗi buổi tập"
        actions={(
          <Button variant="primary" onClick={openCreate}>
            <Plus size={16} />
            {' '}
            Ghi chú mới
          </Button>
        )}
      />
      {isLoading ? (
        <Spinner />
      ) : !data || data.length === 0 ? (
        <EmptyState title="Chưa có nhật ký" hint="Bắt đầu ghi lại nhận xét buổi tập" />
      ) : (
        <div className="space-y-3">
          {data.map((j) => (
            <Card key={j.id} className="p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2 text-sm font-medium">
                  <NotebookPen size={15} className="shrink-0 text-[var(--text-muted)]" />
                  <span className="truncate">{formatDisplayDate(j.journal_date)}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {j.mood && (
                    <Badge color={MOODS[j.mood]?.color ?? 'gray'}>
                      {MOODS[j.mood]?.label ?? j.mood}
                    </Badge>
                  )}
                  <button
                    type="button"
                    className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                    title="Sửa ghi chú"
                    aria-label="Sửa ghi chú"
                    onClick={() => openEdit(j)}
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    className="rounded-md p-1.5 text-[var(--ring-red)] hover:bg-[var(--ring-red)]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-red)]"
                    title="Xóa ghi chú"
                    aria-label="Xóa ghi chú"
                    onClick={() => { void removeNote(j); }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <p className="whitespace-pre-wrap text-sm text-[var(--text)]">{j.content}</p>
            </Card>
          ))}
        </div>
      )}
      <Modal
        open={open}
        onClose={closeModal}
        title={editing ? 'Sửa ghi chú' : 'Ghi chú nhật ký'}
      >
        <div className="space-y-3">
          <div>
            <Label>Ngày</Label>
            <DatePicker value={f.journal_date} onChange={(journal_date) => setF({ ...f, journal_date })} />
          </div>
          <div>
            <Label>Trạng thái</Label>
            <Select value={f.mood} onChange={(e) => setF({ ...f, mood: e.target.value })}>
              <option value="positive">Tích cực</option>
              <option value="neutral">Bình thường</option>
              <option value="negative">Cần cải thiện</option>
            </Select>
          </div>
          <div>
            <Label>Nội dung</Label>
            <Textarea
              rows={5}
              value={f.content}
              onChange={(e) => setF({ ...f, content: e.target.value })}
              placeholder="Nhận xét buổi tập..."
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={closeModal}>Hủy</Button>
            <Button variant="primary" onClick={() => { void submit(); }} disabled={pending || !f.content.trim()}>
              {editing ? 'Lưu thay đổi' : 'Lưu'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
