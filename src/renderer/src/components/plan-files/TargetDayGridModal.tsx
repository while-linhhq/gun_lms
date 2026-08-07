import { useState } from 'react';
import { Trash2, ZoomIn } from 'lucide-react';
import { Badge, Button, Modal, Select, Textarea } from '@/components/ui';
import { useAppDialog } from '@/lib/app-dialog';
import { formatShortDate } from '@shared/date-utils';
import type { AthleteTargetResult, PlanBoardAthlete, PlanBoardStage } from '@/lib/types';
import type { SimShotMark } from '@shared/selection-scoring/types';
import {
  SIMULATED_TARGETS,
  getSimulatedTarget,
  scoreShotOnTarget,
} from '@shared/selection-scoring/simulated-targets';
import { SimulatedTargetFace } from '@/components/selection/SimulatedTargetFace';

function liveTotals(target: NonNullable<ReturnType<typeof getSimulatedTarget>>, shots: SimShotMark[]) {
  let total = 0;
  let innerTens = 0;
  for (const s of shots) {
    const { score, innerTen } = scoreShotOnTarget(target, s.nx, s.ny);
    total += score;
    if (innerTen) innerTens++;
  }
  return { total, innerTens };
}

function GridTargetCell({
  result,
  busy,
  onUpdate,
  onDelete,
}: {
  result: AthleteTargetResult;
  busy: boolean;
  onUpdate: (id: number, targetId: string, shots: SimShotMark[], notes: string) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}) {
  const { confirm } = useAppDialog();
  const target = getSimulatedTarget(result.target_id);
  const [draftShots, setDraftShots] = useState<SimShotMark[] | null>(null);
  const [draftNotes, setDraftNotes] = useState<string | null>(null);
  const [showNotes, setShowNotes] = useState(false);
  const [saving, setSaving] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  if (!target) {
    return (
      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-sm text-red-600">
        Không tìm thấy loại bia {result.target_id}
      </div>
    );
  }

  const shots = draftShots ?? result.shots;
  const notes = draftNotes ?? result.notes ?? '';
  const { total, innerTens } = liveTotals(target, shots);
  const dirty = draftShots !== null || draftNotes !== null;

  const save = async () => {
    if (!dirty) return;
    setSaving(true);
    try {
      await onUpdate(result.id, result.target_id, shots, notes);
      setDraftShots(null);
      setDraftNotes(null);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (busy) return;
    const ok = await confirm({
      title: 'Xóa bia đạn',
      message: `Xóa kết quả ${target.nameVi} ngày này?`,
      confirmLabel: 'Xóa',
      danger: true,
    });
    if (ok) await onDelete(result.id);
  };

  return (
    <div className="flex min-h-0 flex-col rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
      <div className="mb-2 flex items-center gap-2">
        <Badge color="green">{target.code}</Badge>
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-[var(--text)]" title={target.nameVi}>
          {target.nameVi}
        </span>
        <button
          type="button"
          title="Phóng to"
          onClick={() => setZoomed(true)}
          className="rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
        >
          <ZoomIn size={14} />
        </button>
        <button
          type="button"
          title="Xóa bia"
          disabled={busy}
          onClick={() => void remove()}
          className="rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
        >
          <Trash2 size={14} />
        </button>
      </div>

      <div className="flex min-h-0 flex-col items-center">
        <SimulatedTargetFace
          target={target}
          shots={shots}
          onShotsChange={setDraftShots}
          interactive
          size={300}
        />
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 text-xs">
        <span className="text-[var(--text-muted)]">
          {shots.length} phát · {innerTens} X · <b className="text-[var(--text)]">Σ {total.toFixed(1)}</b>
        </span>
        <div className="flex gap-1">
          <Button variant="ghost" onClick={() => setShowNotes((v) => !v)}>
            {showNotes ? 'Ẩn ghi chú' : 'Ghi chú'}
          </Button>
          <Button variant="primary" disabled={!dirty || busy || saving} onClick={() => void save()}>
            Lưu
          </Button>
        </div>
      </div>

      {showNotes && (
        <Textarea
          className="mt-2"
          rows={2}
          placeholder="Ghi chú kết quả…"
          value={notes}
          onChange={(e) => setDraftNotes(e.target.value)}
        />
      )}

      <Modal
        open={zoomed}
        onClose={() => setZoomed(false)}
        title={`${target.nameVi} · Phóng to`}
        full
        fit
        elevated
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[var(--text-muted)]">
              {shots.length} phát · {innerTens} X ·{' '}
              <b className="text-[var(--text)]">Σ {total.toFixed(1)}</b>
            </span>
            <div className="flex gap-2">
              <Button disabled={busy || saving} onClick={() => setZoomed(false)}>Đóng</Button>
              <Button variant="primary" disabled={!dirty || busy || saving} onClick={() => void save()}>
                Lưu
              </Button>
            </div>
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden py-1">
            <SimulatedTargetFace
              target={target}
              shots={shots}
              onShotsChange={setDraftShots}
              interactive
              fill
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function TargetDayGridModal({
  open,
  date,
  results,
  stage,
  athlete,
  busy,
  error,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: {
  open: boolean;
  date: string;
  results: AthleteTargetResult[];
  stage: PlanBoardStage;
  athlete: PlanBoardAthlete;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onCreate: (targetId: string) => Promise<void>;
  onUpdate: (id: number, targetId: string, shots: SimShotMark[], notes: string) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}) {
  const [addTargetId, setAddTargetId] = useState(SIMULATED_TARGETS[0]?.id ?? '');
  const [adding, setAdding] = useState(false);

  const addTarget = async () => {
    if (!addTargetId || busy) return;
    setAdding(true);
    try {
      await onCreate(addTargetId);
    } finally {
      setAdding(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Bia đạn · ${formatShortDate(date)} · ${athlete.full_name}`}
      xl2
      fit
      elevated
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Badge color="green">{stage.name}</Badge>
            <span className="text-sm font-semibold text-[var(--text)]">{formatShortDate(date)}</span>
          </div>
          <div className="flex items-center gap-2">
            <Select className="min-w-0 max-w-[240px] text-xs" value={addTargetId} onChange={(e) => setAddTargetId(e.target.value)}>
              {SIMULATED_TARGETS.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </Select>
            <Button variant="primary" className="shrink-0 whitespace-nowrap" disabled={busy || adding} onClick={() => void addTarget()}>
              Thêm bia
            </Button>
          </div>
        </div>

        {error && <p className="shrink-0 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

        {results.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-[var(--border)] p-8 text-sm text-[var(--text-muted)]">
            Chưa có bia đạn trong ngày này.
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-2 items-start gap-3 overflow-y-auto pr-1">
            {results.map((r) => (
              <GridTargetCell
                key={r.id}
                result={r}
                busy={busy}
                onUpdate={onUpdate}
                onDelete={onDelete}
              />
            ))}
          </div>
        )}

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
          <span className="text-xs text-[var(--text-muted)]">
            {results.length} bia · chấm điểm trực tiếp trên từng bia rồi Lưu
          </span>
          <Button disabled={busy} onClick={onClose}>Đóng</Button>
        </div>
      </div>
    </Modal>
  );
}
