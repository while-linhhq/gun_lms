// Compact cell + modal: place shots on simulated target → auto score.
import { useState } from 'react';
import { Crosshair } from 'lucide-react';
import type { ScoringTemplateId, SimShotMark } from '@shared/selection-scoring/types';
import type { TargetAssignmentMap } from '@shared/selection-target-assignments';
import {
  sumSimShotScores,
  countSimInnerTens,
  scoreShotOnTarget,
  rescoreSimShots,
} from '@shared/selection-scoring/simulated-targets';
import { SimulatedTargetFace } from '@/components/selection/SimulatedTargetFace';
import { useSimTargetAssignment } from '@/lib/sim-target-assignment';
import { Badge, Button, Modal, cn } from '@/components/ui';

interface SimTargetCellProps {
  templateId: ScoringTemplateId;
  /** SPP: stage 0/1 chọn bia gán riêng. */
  stage?: 0 | 1;
  /** Per-content target overrides (config_json.sim_targets). */
  simTargets?: TargetAssignmentMap | null;
  shots: SimShotMark[] | null | undefined;
  onChange: (shots: SimShotMark[] | null, derived: { score: number | null; innerTens: number | null }) => void;
  /** Trial series: no series score required. */
  trial?: boolean;
  /** Auto-fill inner tens (APM). */
  withInnerTens?: boolean;
  maxShots?: number;
  readOnly?: boolean;
  onSaved?: () => void;
  cell?: boolean;
  label?: string;
}

export function SimTargetCell({
  templateId,
  stage,
  simTargets,
  shots,
  onChange,
  trial = false,
  withInnerTens = false,
  maxShots = 0,
  readOnly = false,
  onSaved,
  cell = false,
  label,
}: SimTargetCellProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<SimShotMark[]>([]);
  const target = useSimTargetAssignment(templateId, stage, simTargets);
  const list = shots ?? [];
  const sum = sumSimShotScores(list);
  const has = list.length > 0;

  const openModal = () => {
    setDraft(rescoreSimShots(target, list) ?? []);
    setOpen(true);
  };

  const draftSum = draft.reduce(
    (a, s) => a + scoreShotOnTarget(target, s.nx, s.ny).score,
    0,
  );
  const decimal = target.kind === 'rifle50' || target.kind === 'rifle50v1' || target.kind === 'ar10';
  const formatSum = (n: number | null | undefined) => {
    if (n == null) return '';
    return decimal ? n.toFixed(1) : String(n);
  };

  const apply = () => {
    const rescored = rescoreSimShots(target, draft) ?? [];
    const next = rescored.length ? rescored : null;
    onChange(next, {
      score: trial ? null : sumSimShotScores(next),
      innerTens: withInnerTens ? countSimInnerTens(next) : null,
    });
    setOpen(false);
    onSaved?.();
  };

  const thumb = (
    <button
      type="button"
      disabled={readOnly && !has}
      onClick={openModal}
      title={label ?? target.code}
      className={cn(
        cell
          ? 'mx-auto flex h-10 w-14 flex-col items-center justify-center rounded border border-dashed text-[10px] font-medium transition'
          : 'flex h-16 w-full items-center justify-center gap-2 rounded-lg border border-dashed text-xs font-medium transition',
        has
          ? 'border-[var(--primary)]/40 bg-[var(--primary)]/5 text-[var(--text)]'
          : 'border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)]',
        readOnly && 'cursor-default opacity-90',
      )}
    >
      <Crosshair size={cell ? 14 : 16} className={has ? 'text-[var(--primary)]' : undefined} />
      {has ? (
        <span className="tabular-nums">
          {list.length}p{!trial && sum != null ? ` · ${formatSum(sum)}` : ''}
        </span>
      ) : (
        <span>{readOnly ? '—' : 'Bia'}</span>
      )}
    </button>
  );

  return (
    <>
      {thumb}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`${target.nameVi} — ${label ?? 'Chấm trên bia'}`}
        xl2
        fit
      >
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
          <div className="flex shrink-0 flex-wrap items-center gap-2 text-sm">
            <Badge color="gold">{target.code}</Badge>
            <span className="truncate text-[var(--text-muted)]">{target.name}</span>
            <span className="tabular-nums font-semibold">
              {draft.length} phát · Σ {formatSum(draftSum)}
              {withInnerTens ? ` · X ${draft.filter((s) => scoreShotOnTarget(target, s.nx, s.ny).innerTen).length}` : ''}
            </span>
          </div>
          <p className="shrink-0 text-xs text-[var(--text-muted)]">
            {readOnly
              ? 'Chỉ xem các phát đã chấm.'
              : decimal
                ? 'Kéo để đặt phát, hoặc nhập điểm (vd. 9.3) → vòng dẫn → chọn hướng / click. Đè hết tâm (tâm trong lỗ đạn) = 10.9 · chỉ đè một phần tâm = 10.0.'
                : 'Click/kéo trên bia để đặt phát. Chấm ISSF theo đường kính đạn (chạm vòng cao hơn = điểm cao hơn).'}
          </p>
          <SimulatedTargetFace
            className="min-h-0 flex-1"
            fill
            target={target}
            shots={draft}
            onShotsChange={readOnly ? undefined : (next) => setDraft(rescoreSimShots(target, next) ?? [])}
            interactive={!readOnly}
            readOnly={readOnly}
            maxShots={maxShots}
          />
          <div className="flex shrink-0 justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {readOnly ? 'Đóng' : 'Hủy'}
            </Button>
            {!readOnly && (
              <Button onClick={apply}>
                Áp dụng{!trial ? ` · ${formatSum(draftSum)} đ` : ''}
              </Button>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}
