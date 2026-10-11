// Chấm điểm: phiên thi theo Giải × Nội dung × Ngày (1 phiếu = 1 VĐV).
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidateEntityDomain } from '@/lib/query-invalidation';
import { Plus, ChevronRight } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { genderDisplay } from '@/lib/gender';
import { useSelectionNav } from './selection-context';
import { SelectionExamDetailView } from './SelectionExamDetailPage';
import { Avatar } from '@/components/ui';
import {
  Badge, Button, Card, EmptyState, Input, Label, Modal, Spinner, Textarea, cn,
} from '@/components/ui';
import { DatePicker } from '@/components/DatePicker';
import { formatDisplayDate } from '@shared/date-utils';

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
  scoring_template: string;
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
  const qc = useQueryClient();
  const nav = useSelectionNav();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    exam_date: new Date().toISOString().slice(0, 10),
    name: '',
    location: '',
    note: '',
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pairIds, setPairIds] = useState<number[]>([]);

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

  const { data: poolMembers } = useQuery({
    queryKey: ['selectionPool', 'listDetailed', content?.gender],
    queryFn: () => ipc<{ athlete_id: number; full_name: string; gender: string | null }[]>(
      'selectionPool:listDetailed',
      { gender: (content?.gender ?? 'all') as 'male' | 'female' | 'all' },
    ),
    enabled: !!content && content.scoring_template === 'PAIR',
  });

  const isPair = content?.scoring_template === 'PAIR';

  const tryOpenCreate = () => {
    if (formDisabled) {
      onRequestEnableForm?.();
      return;
    }
    setOpen(true);
    setErr(null);
    setPairIds([]);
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
    if (content?.scoring_template === 'PAIR') {
      if (pairIds.length !== 2) {
        setErr('Chọn đúng 2 thành viên cho phiên chấm cặp.');
        return;
      }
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
        athlete_ids: content?.scoring_template === 'PAIR' ? pairIds : undefined,
      });
      invalidateEntityDomain(qc, 'selectionExams');
      setOpen(false);
      setPairIds([]);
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
      <EmptyState title="Chưa chọn nội dung" />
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
                  {formatDisplayDate(ex.exam_date)} · {ex.participant_count} phiếu · {ex.scoring_template}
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
            <DatePicker value={form.exam_date} onChange={(exam_date) => setForm((f) => ({ ...f, exam_date }))} />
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
          {isPair ? (
            <div>
              <Label>Chọn 2 thành viên (bắn cặp) *</Label>
              {!poolMembers?.length ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Chưa có VĐV trong pool {content?.gender ? genderDisplay(content.gender) : ''}. Thêm VĐV vào pool trước.
                </p>
              ) : (
                <>
                  <ul className="max-h-52 space-y-1 overflow-y-auto rounded-lg border border-[var(--border)] p-2">
                    {poolMembers.map((m) => {
                      const sel = pairIds.includes(m.athlete_id);
                      return (
                        <li key={m.athlete_id}>
                          <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-[var(--bg-subtle)]">
                            <input
                              type="checkbox"
                              checked={sel}
                              disabled={!sel && pairIds.length >= 2}
                              onChange={(e) => {
                                setPairIds((prev) =>
                                  e.target.checked
                                    ? [...prev, m.athlete_id].slice(0, 2)
                                    : prev.filter((id) => id !== m.athlete_id),
                                );
                              }}
                            />
                            <Avatar name={m.full_name} size={24} />
                            <span className="text-sm">{m.full_name}</span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Đã chọn {pairIds.length}/2.
                  </p>
                </>
              )}
            </div>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">
              VĐV trong pool ({content?.gender ? genderDisplay(content.gender) : ''}) sẽ được thêm tự động — mỗi người một phiếu.
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Hủy</Button>
            <Button onClick={submit} disabled={saving || !form.exam_date}>{saving ? 'Đang tạo…' : 'Tạo'}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
