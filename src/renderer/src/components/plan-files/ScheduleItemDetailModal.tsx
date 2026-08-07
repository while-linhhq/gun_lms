import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Input, Label, Modal, Select, Textarea } from '@/components/ui';
import { DatePicker } from '@/components/DatePicker';
import type { ResourceRow, TrainingPlanRow } from '@/lib/types';
import type { SimShotMark } from '@shared/selection-scoring/types';
import { SIMULATED_TARGETS, getSimulatedTarget } from '@shared/selection-scoring/simulated-targets';
import { SimulatedTargetFace } from '@/components/selection/SimulatedTargetFace';
import { TimeSelect } from './TimeSelect';

export type ScheduleDraft =
  | {
      kind: 'lesson';
      planId: number;
      start: string;
      end: string;
      startTime: string;
      endTime: string;
      weekdays: number[];
      id?: number;
    }
  | {
      kind: 'ammo';
      templateId: number;
      name: string;
      lines: Array<{ resource_id: number; quantity: string }>;
      start: string;
      end: string;
      startTime: string;
      endTime: string;
      note: string;
      weekdays: number[];
      id?: number;
    }
  | {
      kind: 'target';
      targetDate: string;
      targetId: string;
      shots: SimShotMark[];
      notes: string;
      id?: number;
    };

const WEEKDAY_CHIP_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

type ScheduleItemDetailModalProps = {
  draft: ScheduleDraft | null;
  onClose: () => void;
  onChange: (draft: ScheduleDraft) => void;
  stageStart: string;
  stageEnd: string;
  availablePlans: Array<TrainingPlanRow & { tags?: string | null }>;
  ammoResources: ResourceRow[];
  busy: boolean;
  error?: string;
  onSave: () => void;
  onDelete?: () => void;
  onOpenPlan?: () => void;
};

export function ScheduleItemDetailModal({
  draft,
  onClose,
  onChange,
  stageStart,
  stageEnd,
  availablePlans,
  ammoResources,
  busy,
  error,
  onSave,
  onDelete,
  onOpenPlan,
}: ScheduleItemDetailModalProps) {
  if (!draft) return null;

  const update = (patch: Partial<ScheduleDraft>) => onChange({ ...draft, ...patch } as ScheduleDraft);
  const isNew = !draft.id;
  const title = draft.kind === 'lesson'
    ? (isNew ? 'Thêm giáo án vào lịch' : 'Chi tiết giáo án')
    : draft.kind === 'ammo'
      ? (isNew ? 'Thêm kế hoạch đạn' : draft.name)
      : (isNew ? 'Thêm bia đạn' : 'Kết quả bia đạn');

  const badgeColor = draft.kind === 'lesson' ? 'blue' : draft.kind === 'ammo' ? 'gold' : 'green';
  const badgeLabel = draft.kind === 'lesson' ? 'Giáo án' : draft.kind === 'ammo' ? 'Kế hoạch đạn' : 'Bia đạn';

  return (
    <Modal open onClose={onClose} title={title} wide={draft.kind !== 'target'} xl={draft.kind === 'target'} fit={draft.kind === 'target'} elevated>
      {draft.kind === 'target' ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
          {error && <p className="shrink-0 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
          <TargetDraftBody draft={draft} onChange={onChange} stageStart={stageStart} stageEnd={stageEnd} />
          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
            <div className="flex gap-2">
              {onDelete && <Button variant="danger" disabled={busy} onClick={onDelete}>Xóa</Button>}
            </div>
            <div className="flex gap-2">
              <Button disabled={busy} onClick={onClose}>Hủy</Button>
              <Button variant="primary" disabled={busy} onClick={onSave}>Lưu</Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Badge color={badgeColor}>
              {badgeLabel}
            </Badge>
            {draft.kind === 'ammo' && !isNew && (
              <span className="text-sm font-medium text-[var(--text)]">{draft.name}</span>
            )}
          </div>

          {error && <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Ngày bắt đầu</Label>
                <DatePicker
                  min={stageStart}
                  max={stageEnd}
                  value={draft.start}
                  onChange={(start) => update({ start })}
                />
              </div>
              <div>
                <Label>Ngày kết thúc</Label>
                <DatePicker
                  min={stageStart}
                  max={stageEnd}
                  value={draft.end}
                  onChange={(end) => update({ end })}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <TimeSelect label="Giờ bắt đầu (ngày đầu)" value={draft.startTime} onChange={(startTime) => update({ startTime })} />
              <TimeSelect label="Giờ kết thúc (ngày cuối)" value={draft.endTime} onChange={(endTime) => update({ endTime })} />
            </div>

            <div>
              <Label>Thứ trong tuần áp dụng</Label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_CHIP_LABELS.map((label, index) => {
                  const on = draft.weekdays.includes(index);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => update({ weekdays: on ? draft.weekdays.filter((d) => d !== index) : [...draft.weekdays, index] })}
                      className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
                        on
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                          : 'border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                {draft.weekdays.length ? 'Chỉ áp dụng đúng các thứ đã chọn trong khoảng ngày.' : 'Chưa chọn: áp dụng mọi ngày trong khoảng.'}
              </p>
            </div>

            {draft.kind === 'lesson' ? (
              <div>
                <Label>Giáo án</Label>
                <Select
                  value={draft.planId}
                  disabled={!!draft.id}
                  onChange={(e) => update({ planId: Number(e.target.value) })}
                >
                  {availablePlans.map((plan) => (
                    <option key={plan.id} value={plan.id}>{plan.title}</option>
                  ))}
                </Select>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="overflow-hidden rounded border border-[var(--border)]">
                  <div className="grid grid-cols-[minmax(0,1fr)_100px_32px] gap-2 border-b bg-[var(--bg-subtle)] px-3 py-2 text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                    <span>Loại đạn</span>
                    <span className="text-right">Số lượng</span>
                    <span />
                  </div>
                  {draft.lines.map((line, index) => (
                    <div key={`${line.resource_id}-${index}`} className="grid grid-cols-[minmax(0,1fr)_100px_32px] items-center gap-2 border-t px-3 py-2">
                      <Select
                        value={line.resource_id}
                        onChange={(e) => update({
                          lines: draft.lines.map((l, i) => (i === index ? { ...l, resource_id: Number(e.target.value) } : l)),
                        })}
                      >
                        {ammoResources.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </Select>
                      <Input
                        type="number"
                        min={1}
                        className="text-right"
                        value={line.quantity}
                        onChange={(e) => update({
                          lines: draft.lines.map((l, i) => (i === index ? { ...l, quantity: e.target.value } : l)),
                        })}
                      />
                      <Button
                        variant="ghost"
                        disabled={draft.lines.length <= 1}
                        onClick={() => update({ lines: draft.lines.filter((_, i) => i !== index) })}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  ))}
                </div>
                <Button
                  variant="ghost"
                  disabled={draft.lines.length >= ammoResources.length}
                  onClick={() => {
                    const used = new Set(draft.lines.map((l) => l.resource_id));
                    const next = ammoResources.find((r) => !used.has(r.id));
                    if (next) update({ lines: [...draft.lines, { resource_id: next.id, quantity: '1' }] });
                  }}
                >
                  <Plus size={14} /> Thêm loại đạn
                </Button>
                <div>
                  <Label>Ghi chú</Label>
                  <Textarea rows={2} value={draft.note} onChange={(e) => update({ note: e.target.value })} />
                </div>
              </div>
            )}
          </>

          <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] pt-4">
            <div className="flex gap-2">
              {onDelete && <Button variant="danger" disabled={busy} onClick={onDelete}>Xóa</Button>}
              {onOpenPlan && <Button disabled={busy} onClick={onOpenPlan}>Xem giáo án</Button>}
            </div>
            <div className="flex gap-2">
              <Button disabled={busy} onClick={onClose}>Hủy</Button>
              <Button variant="primary" disabled={busy} onClick={onSave}>Lưu</Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

/* --- Target draft body --- */

function TargetDraftBody({
  draft,
  onChange,
  stageStart,
  stageEnd,
}: {
  draft: Extract<ScheduleDraft, { kind: 'target' }>;
  onChange: (d: ScheduleDraft) => void;
  stageStart: string;
  stageEnd: string;
}) {
  const update = (patch: Partial<typeof draft>) => onChange({ ...draft, ...patch });
  const target = getSimulatedTarget(draft.targetId);
  const footerRef = useRef<HTMLDivElement>(null);
  const [showNotes, setShowNotes] = useState(false);
  const [faceMaxH, setFaceMaxH] = useState(280);
  useEffect(() => {
    const el = footerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setFaceMaxH(Math.max(160, Math.round(el.getBoundingClientRect().height)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="grid shrink-0 gap-3 sm:grid-cols-2">
        <div>
          <Label>Ngày tập bắn</Label>
          <DatePicker
            min={stageStart}
            max={stageEnd}
            value={draft.targetDate}
            onChange={(targetDate) => update({ targetDate })}
          />
        </div>
        <div>
          <Label>Loại bia</Label>
          <Select
            value={draft.targetId}
            onChange={(e) => update({ targetId: e.target.value, shots: [] })}
          >
            {SIMULATED_TARGETS.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </Select>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col items-center overflow-hidden py-1">
        {target && (
          <SimulatedTargetFace
            target={target}
            shots={draft.shots}
            onShotsChange={(shots) => update({ shots })}
            interactive
            fill
            maxHeight={faceMaxH}
          />
        )}
      </div>

      <div ref={footerRef} className="flex shrink-0 items-center justify-between gap-2 pt-2">
        <span className="text-xs text-[var(--text-muted)]">
          {draft.shots.length} phát · {draft.shots.filter((s) => s.innerTen).length} X ·{' '}
          Tổng {draft.shots.reduce((s, sh) => s + sh.score, 0).toFixed(1)}
        </span>
        <Button variant="ghost" onClick={() => setShowNotes((v) => !v)}>
          {showNotes ? 'Ẩn ghi chú' : 'Ghi chú'}
        </Button>
      </div>

      {showNotes && (
        <Textarea
          className="shrink-0"
          rows={2}
          value={draft.notes}
          onChange={(e) => update({ notes: e.target.value })}
        />
      )}
    </div>
  );
}
