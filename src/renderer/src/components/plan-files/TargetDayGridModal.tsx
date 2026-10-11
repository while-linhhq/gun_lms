import { useEffect, useRef, useState } from 'react';
import { Camera, Trash2, ZoomIn } from 'lucide-react';
import { Badge, Button, Modal, Select, Textarea } from '@/components/ui';
import { useAppDialog } from '@/lib/app-dialog';
import { formatShortDate } from '@shared/date-utils';
import type { AthleteTargetResult, PlanBoardAthlete, PlanBoardStage } from '@/lib/types';
import type { SimShotMark } from '@shared/selection-scoring/types';
import {
  getSimulatedTarget,
  scoreShotOnTarget,
} from '@shared/selection-scoring/simulated-targets';
import { SimulatedTargetFace } from '@/components/selection/SimulatedTargetFace';
import { usePickerTargets } from '@/lib/sim-target-assignment';
import {
  fileToResultPhotoDataUrl,
  persistResultPhotos,
} from '@/lib/image';
import { MAX_RESULT_PHOTOS, parseConfirmPhotos } from '@/lib/session-photos';
import { TargetResultPhotos } from './TargetResultPhotos';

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
  athleteName,
  busy,
  onUpdate,
  onDelete,
}: {
  result: AthleteTargetResult;
  athleteName: string;
  busy: boolean;
  onUpdate: (
    id: number,
    targetId: string,
    shots: SimShotMark[],
    notes: string,
    photos: string[],
  ) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}) {
  const { confirm } = useAppDialog();
  const target = getSimulatedTarget(result.target_id);
  const [draftShots, setDraftShots] = useState<SimShotMark[] | null>(null);
  const [draftNotes, setDraftNotes] = useState<string | null>(null);
  const [draftPhotos, setDraftPhotos] = useState<string[] | null>(null);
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
  const photos = draftPhotos ?? parseConfirmPhotos(result.photo_path);
  const { total, innerTens } = liveTotals(target, shots);
  const dirty = draftShots !== null || draftNotes !== null || draftPhotos !== null;

  const save = async () => {
    if (!dirty) return;
    setSaving(true);
    try {
      await onUpdate(result.id, result.target_id, shots, notes, photos);
      setDraftShots(null);
      setDraftNotes(null);
      setDraftPhotos(null);
    } finally {
      setSaving(false);
    }
  };

  const persistPhotos = async (next: string[]) => {
    setDraftPhotos(next);
    setSaving(true);
    try {
      await onUpdate(result.id, result.target_id, shots, notes, next);
      setDraftShots(null);
      setDraftNotes(null);
      setDraftPhotos(null);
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
        {photos.length > 0 ? (
          <Badge color="blue" className="text-[10px]">{photos.length} ảnh</Badge>
        ) : null}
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

      <div className="mt-2">
        <TargetResultPhotos
          photos={photos}
          label={`Ảnh chụp · ${athleteName}`}
          disabled={busy || saving}
          onChange={(next) => void persistPhotos(next)}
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
  onCreate: (targetId: string, photos?: string[]) => Promise<void>;
  onUpdate: (
    id: number,
    targetId: string,
    shots: SimShotMark[],
    notes: string,
    photos: string[],
  ) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}) {
  const { alert } = useAppDialog();
  const pickerTargets = usePickerTargets();
  const [addTargetId, setAddTargetId] = useState(pickerTargets[0]?.id ?? '');
  const [adding, setAdding] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!pickerTargets.some((t) => t.id === addTargetId)) {
      setAddTargetId(pickerTargets[0]?.id ?? '');
    }
  }, [pickerTargets, addTargetId]);

  const addTarget = async () => {
    if (!addTargetId || busy) return;
    setAdding(true);
    try {
      await onCreate(addTargetId);
    } finally {
      setAdding(false);
    }
  };

  const uploadPhotos = async (files: File[]) => {
    if (!addTargetId || busy || !files.length) return;
    setAdding(true);
    try {
      const room = Math.min(MAX_RESULT_PHOTOS, files.length);
      const dataUrls: string[] = [];
      for (const file of files.slice(0, room)) {
        dataUrls.push(await fileToResultPhotoDataUrl(file));
      }
      const photos = await persistResultPhotos(dataUrls, {
        max: MAX_RESULT_PHOTOS,
        fileName: 'plan-target.jpg',
        sub: 'plan-targets',
      });
      await onCreate(addTargetId, photos);
    } catch (err) {
      await alert({
        title: 'Không tải được ảnh',
        message: err instanceof Error ? err.message : 'Lỗi tải ảnh bia',
      });
    } finally {
      setAdding(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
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
          <div className="flex flex-wrap items-center gap-2">
            <Select className="min-w-0 max-w-[220px] text-xs" value={addTargetId} onChange={(e) => setAddTargetId(e.target.value)}>
              {pickerTargets.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </Select>
            <Button variant="primary" className="shrink-0 whitespace-nowrap" disabled={busy || adding} onClick={() => void addTarget()}>
              Thêm bia giả lập
            </Button>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              multiple
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? []);
                if (picked.length) void uploadPhotos(picked);
              }}
            />
            <Button
              variant="ghost"
              className="shrink-0 whitespace-nowrap"
              disabled={busy || adding || !addTargetId}
              onClick={() => photoInputRef.current?.click()}
            >
              <Camera size={14} className="mr-1" />
              Tải ảnh bia
            </Button>
          </div>
        </div>

        {error && <p className="shrink-0 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

        {results.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--border)] p-8 text-sm text-[var(--text-muted)]">
            <p>Chưa có bia đạn trong ngày này.</p>
            <p className="text-xs text-[var(--text-faint)]">
              Chấm trên bia giả lập hoặc tải ảnh chụp bia thật.
            </p>
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-2 items-start gap-3 overflow-y-auto pr-1">
            {results.map((r) => (
              <GridTargetCell
                key={r.id}
                result={r}
                athleteName={athlete.full_name}
                busy={busy}
                onUpdate={onUpdate}
                onDelete={onDelete}
              />
            ))}
          </div>
        )}

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
          <span className="text-xs text-[var(--text-muted)]">
            {results.length} bia · chấm giả lập và/hoặc ảnh chụp · tối đa {MAX_RESULT_PHOTOS} ảnh / bia
            {results.some((r) => parseConfirmPhotos(r.photo_path).length)
              ? ` · ${results.reduce((n, r) => n + parseConfirmPhotos(r.photo_path).length, 0)} ảnh`
              : ''}
          </span>
          <Button disabled={busy} onClick={onClose}>Đóng</Button>
        </div>
      </div>
    </Modal>
  );
}
