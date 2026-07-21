// Chấm điểm: phiên thi theo Giải × Nội dung × Ngày (1 phiếu = 1 VĐV).
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ChevronRight } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { genderDisplay } from '@/lib/gender';
import { useSelectionNav } from './selection-context';
import { SelectionExamDetailView } from './SelectionExamDetailPage';
import {
  Badge, Button, Card, EmptyState, Input, Label, Modal, Spinner, Textarea, cn,
} from '@/components/ui';

interface ExamListRow {
  id: number;
  name: string;
  exam_date: string;
  event_name: string;
  scoring_template: string;
  participant_count: number;
  competition_name: string | null;
}

interface ContentContext {
  id: number;
  name: string;
  competition_name: string;
  gender: string;
  year: number;
  is_active: number;
}

export function SelectionScoringTab({
  embedded,
  activeExamId = null,
  onOpenExam,
  onCloseExam,
  onCreateExam,
  onRequestEnableForm,
  formDisabled = false,
}: {
  embedded?: boolean;
  activeExamId?: number | null;
  onOpenExam?: (examId: number) => void;
  onCloseExam?: () => void;
  onCreateExam?: (examId: number) => void;
  onRequestEnableForm?: () => void;
  formDisabled?: boolean;
} = {}) {
  const nav = useSelectionNav();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    exam_date: new Date().toISOString().slice(0, 10),
    name: '',
    location: '',
    note: '',
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const { data: content } = useQuery({
    queryKey: ['selectionContents', 'getWithContext', nav.contentId],
    queryFn: () => ipc<ContentContext | null>('selectionContents:getWithContext', nav.contentId!),
    enabled: !!nav.contentId,
  });

  const { data: exams, isLoading } = useQuery({
    queryKey: ['selectionExams', 'listDetailed', nav.contentId],
    queryFn: () => ipc<ExamListRow[]>('selectionExams:listDetailed', { content_id: nav.contentId! }),
    enabled: !!nav.contentId,
  });

  const tryOpenCreate = () => {
    if (formDisabled) {
      onRequestEnableForm?.();
      return;
    }
    setOpen(true);
    setErr(null);
  };

  const tryOpenExam = (examId: number) => {
    if (embedded && onOpenExam) {
      onOpenExam(examId);
      return;
    }
    onOpenExam?.(examId);
  };

  const submit = async () => {
    if (!nav.contentId) return;
    if (formDisabled) {
      onRequestEnableForm?.();
      return;
    }
    setErr(null);
    setSaving(true);
    try {
      const detail = await ipc<{ exam: { id: number } }>('selectionExams:createForContent', {
        content_id: nav.contentId,
        exam_date: form.exam_date,
        name: form.name.trim() || null,
        location: form.location.trim() || null,
        note: form.note.trim() || null,
      });
      await qc.invalidateQueries({ queryKey: ['selectionExams'] });
      setOpen(false);
      if (embedded && onCreateExam) onCreateExam(detail.exam.id);
      else tryOpenExam(detail.exam.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Không tạo được phiên chấm');
    } finally {
      setSaving(false);
    }
  };

  if (!nav.contentId) {
    if (embedded) return null;
    return (
      <EmptyState
        title="Chọn nội dung trước"
        hint="Một phiên chấm = Giải × Nội dung × Ngày. Mỗi VĐV có một phiếu điểm riêng."
      />
    );
  }

  if (isLoading) return <Spinner />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <Badge color="gold">Chấm điểm</Badge>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {content?.competition_name} · {content?.name}
            {content?.gender ? ` · ${genderDisplay(content.gender)} ${content.year}` : ''}
          </p>
          <p className="text-xs text-[var(--text-muted)]">1 phiếu = 1 VĐV × Giải × Nội dung × Ngày</p>
        </div>
        <Button onClick={tryOpenCreate}>
          <Plus size={16} /> Tạo phiên chấm
        </Button>
      </div>

      {!exams?.length ? (
        <EmptyState
          title="Chưa có phiên chấm"
          hint="Tạo phiên mới — VĐV lấy từ pool thi tuyển cùng giới tính."
        />
      ) : (
        <div className="space-y-2">
          {exams.map((ex) => (
            <Card
              key={ex.id}
              className={cn(
                'flex cursor-pointer items-center justify-between p-4 transition hover:border-[var(--primary)]',
                activeExamId === ex.id && 'border-[var(--primary)] ring-1 ring-[var(--primary)]/30',
              )}
              onClick={() => tryOpenExam(ex.id)}
            >
              <div>
                <h3 className="font-semibold">{ex.name}</h3>
                <p className="text-sm text-[var(--text-muted)]">
                  {ex.exam_date} · {ex.participant_count} phiếu · {ex.scoring_template}
                </p>
              </div>
              <ChevronRight size={18} className="text-[var(--text-muted)]" />
            </Card>
          ))}
        </div>
      )}

      {embedded && activeExamId != null && (
        <div className="border-t border-[var(--border)] pt-4">
          <SelectionExamDetailView
            examId={activeExamId}
            embedded
            onBack={() => onCloseExam?.()}
            onDeleted={() => onCloseExam?.()}
          />
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Tạo phiên chấm điểm">
        <div className="space-y-3">
          {err && <p className="text-sm text-red-500">{err}</p>}
          <div>
            <Label>Ngày thi *</Label>
            <Input type="date" value={form.exam_date} onChange={(e) => setForm((f) => ({ ...f, exam_date: e.target.value }))} />
          </div>
          <div>
            <Label>Tên phiên (tuỳ chọn)</Label>
            <Input
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Để trống = tự đặt theo giải · nội dung · ngày"
            />
          </div>
          <div>
            <Label>Địa điểm</Label>
            <Input value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))} />
          </div>
          <div>
            <Label>Ghi chú</Label>
            <Textarea value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} rows={2} />
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            VĐV trong pool ({content?.gender ? genderDisplay(content.gender) : ''}) sẽ được thêm tự động — mỗi người một phiếu.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Hủy</Button>
            <Button onClick={submit} disabled={saving || !form.exam_date}>{saving ? 'Đang tạo…' : 'Tạo'}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
