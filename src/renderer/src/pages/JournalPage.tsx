// Coach journal: free-form notes after sessions.
import { useState } from 'react';
import { Plus, NotebookPen } from 'lucide-react';
import { useList, useCreate } from '@/lib/hooks';
import type { CoachJournalRow } from '@/lib/types';
import {
  Card, PageHeader, Button, Textarea, Select, Label, Modal, Badge, Spinner, EmptyState,
} from '@/components/ui';
import { DatePicker } from '@/components/DatePicker';
import { formatDisplayDate } from '@shared/date-utils';

const MOODS: Record<string, { label: string; color: 'green' | 'gray' | 'red' }> = {
  positive: { label: 'Tích cực', color: 'green' },
  neutral: { label: 'Bình thường', color: 'gray' },
  negative: { label: 'Cần cải thiện', color: 'red' },
};

export function JournalPage() {
  const { data, isLoading } = useList<CoachJournalRow>('coachJournal');
  const create = useCreate<CoachJournalRow>('coachJournal');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ journal_date: '', content: '', mood: 'positive' });

  const submit = async () => {
    if (!f.content.trim()) return;
    await create.mutateAsync({ ...f, journal_date: f.journal_date || new Date().toISOString().slice(0, 10) });
    setF({ journal_date: '', content: '', mood: 'positive' });
    setOpen(false);
  };

  return (
    <div>
      <PageHeader
        title="Nhật ký HLV"
        subtitle="Ghi nhận sau mỗi buổi tập"
        actions={<Button variant="primary" onClick={() => setOpen(true)}><Plus size={16} /> Ghi chú mới</Button>}
      />
      {isLoading ? (
        <Spinner />
      ) : !data || data.length === 0 ? (
        <EmptyState title="Chưa có nhật ký" hint="Bắt đầu ghi lại nhận xét buổi tập" />
      ) : (
        <div className="space-y-3">
          {data.map((j) => (
            <Card key={j.id} className="p-4">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <NotebookPen size={15} className="text-[var(--text-muted)]" />
                  {formatDisplayDate(j.journal_date)}
                </div>
                {j.mood && <Badge color={MOODS[j.mood]?.color ?? 'gray'}>{MOODS[j.mood]?.label ?? j.mood}</Badge>}
              </div>
              <p className="whitespace-pre-wrap text-sm text-[var(--text)]">{j.content}</p>
            </Card>
          ))}
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Ghi chú nhật ký">
        <div className="space-y-3">
          <div><Label>Ngày</Label><DatePicker value={f.journal_date} onChange={(journal_date) => setF({ ...f, journal_date })} /></div>
          <div>
            <Label>Trạng thái</Label>
            <Select value={f.mood} onChange={(e) => setF({ ...f, mood: e.target.value })}>
              <option value="positive">Tích cực</option>
              <option value="neutral">Bình thường</option>
              <option value="negative">Cần cải thiện</option>
            </Select>
          </div>
          <div><Label>Nội dung</Label><Textarea rows={5} value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} placeholder="Nhận xét buổi tập..." /></div>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setOpen(false)}>Hủy</Button>
            <Button variant="primary" onClick={submit}>Lưu</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
