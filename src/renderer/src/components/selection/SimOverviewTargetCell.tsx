/** Read-only aggregated target face — all scored series (excludes trial). */
import { useState } from 'react';
import { LayoutGrid } from 'lucide-react';
import type { ScoringTemplateId, SimShotMark } from '@shared/selection-scoring/types';
import {
  scoreShotOnTarget,
  sumSimShotScores,
} from '@shared/selection-scoring/simulated-targets';
import { SimulatedTargetFace } from '@/components/selection/SimulatedTargetFace';
import { useSimTargetAssignment } from '@/lib/sim-target-assignment';
import { Badge, Button, Modal, cn } from '@/components/ui';

interface Props {
  templateId: ScoringTemplateId;
  shots: SimShotMark[];
  label?: string;
  className?: string;
}

export function SimOverviewTargetCell({
  templateId,
  shots,
  label = 'Bia tổng quát',
  className,
}: Props) {
  const [open, setOpen] = useState(false);
  const target = useSimTargetAssignment(templateId);
  const has = shots.length > 0;
  const sum = sumSimShotScores(shots) ?? 0;
  const innerTens = shots.filter((s) => scoreShotOnTarget(target, s.nx, s.ny).innerTen).length;

  return (
    <>
      <button
        type="button"
        disabled={!has}
        onClick={() => has && setOpen(true)}
        title={label}
        className={cn(
          'mx-auto flex h-10 w-14 flex-col items-center justify-center rounded border border-dashed text-[10px] font-medium transition',
          has
            ? 'border-[var(--gold)]/50 bg-[var(--gold)]/10 text-[var(--text)] hover:border-[var(--gold)]'
            : 'border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-faint)] cursor-default',
          className,
        )}
      >
        <LayoutGrid size={14} className={has ? 'text-[var(--gold-deep,var(--gold))]' : undefined} />
        {has ? (
          <span className="tabular-nums">{shots.length}p · {sum}</span>
        ) : (
          <span className="leading-tight">Tổng quát</span>
        )}
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`${target.nameVi} — ${label}`}
        xl2
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge color="gold">{target.code}</Badge>
            <span className="text-[var(--text-muted)]">Tổng hợp các loạt tính điểm (không gồm bắn thử)</span>
            <span className="tabular-nums font-semibold">
              {shots.length} phát · Σ {sum}
              {innerTens > 0 ? ` · X ${innerTens}` : ''}
            </span>
          </div>
          <SimulatedTargetFace
            target={target}
            shots={shots}
            readOnly
            interactive={false}
          />
          <div className="flex justify-end">
            <Button variant="ghost" onClick={() => setOpen(false)}>Đóng</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
