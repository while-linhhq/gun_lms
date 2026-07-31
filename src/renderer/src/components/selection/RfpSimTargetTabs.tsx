// RFP — one "Bia" cell; string tabs (BT, 81, 82…) inside the modal.
import { useState } from 'react';
import { Crosshair } from 'lucide-react';
import type { RfpRoundInput, RfpStringSlot, SimShotMark } from '@shared/selection-scoring/types';
import {
  defaultTargetForTemplate,
  sumSimShotScores,
  rescoreSimShots,
} from '@shared/selection-scoring/simulated-targets';
import { SimulatedTargetFace } from '@/components/selection/SimulatedTargetFace';
import { Badge, Button, Modal, cn } from '@/components/ui';

type StringKey =
  | 'trial'
  | 's8.l1' | 's8.l2'
  | 's6.l1' | 's6.l2'
  | 's4.l1' | 's4.l2';

const TAB_DEFS: { key: StringKey; label: string; tab: string; practice?: boolean }[] = [
  { key: 'trial', label: 'Bắn thử (8s)', tab: 'BT', practice: true },
  { key: 's8.l1', label: '8 giây · Loạt 1', tab: '8s- L1' },
  { key: 's8.l2', label: '8 giây · Loạt 2', tab: '8s- L2' },
  { key: 's6.l1', label: '6 giây · Loạt 1', tab: '6s- L1' },
  { key: 's6.l2', label: '6 giây · Loạt 2', tab: '6s- L2' },
  { key: 's4.l1', label: '4 giây · Loạt 1', tab: '4s- L1' },
  { key: 's4.l2', label: '4 giây · Loạt 2', tab: '4s- L2' },
];

function cloneRound(round: RfpRoundInput): RfpRoundInput {
  return JSON.parse(JSON.stringify(round)) as RfpRoundInput;
}

function getSlot(round: RfpRoundInput, key: StringKey): RfpStringSlot {
  switch (key) {
    case 'trial': return round.trial;
    case 's8.l1': return round.s8.l1;
    case 's8.l2': return round.s8.l2;
    case 's6.l1': return round.s6.l1;
    case 's6.l2': return round.s6.l2;
    case 's4.l1': return round.s4.l1;
    case 's4.l2': return round.s4.l2;
  }
}

function patchRound(round: RfpRoundInput, key: StringKey, slot: RfpStringSlot): RfpRoundInput {
  switch (key) {
    case 'trial': return { ...round, trial: slot };
    case 's8.l1': return { ...round, s8: { ...round.s8, l1: slot } };
    case 's8.l2': return { ...round, s8: { ...round.s8, l2: slot } };
    case 's6.l1': return { ...round, s6: { ...round.s6, l1: slot } };
    case 's6.l2': return { ...round, s6: { ...round.s6, l2: slot } };
    case 's4.l1': return { ...round, s4: { ...round.s4, l1: slot } };
    case 's4.l2': return { ...round, s4: { ...round.s4, l2: slot } };
  }
}

export function slotEffectiveScore(slot: RfpStringSlot): number | null {
  const fromSim = sumSimShotScores(slot.sim_shots);
  if (fromSim != null) return fromSim;
  return slot.score;
}

function countFilledStrings(round: RfpRoundInput): number {
  return TAB_DEFS.filter((t) => (getSlot(round, t.key).sim_shots?.length ?? 0) > 0).length;
}

export function RfpSimTargetTabs({
  round,
  roundLabel,
  onRoundChange,
  readOnly = false,
  onSaved,
}: {
  round: RfpRoundInput;
  roundLabel: string;
  onRoundChange: (round: RfpRoundInput) => void;
  readOnly?: boolean;
  onSaved?: () => void;
}) {
  const target = defaultTargetForTemplate('RFP');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<StringKey>('trial');
  const [draftRound, setDraftRound] = useState<RfpRoundInput>(round);

  const filled = countFilledStrings(round);
  const has = filled > 0;

  const activeTab = TAB_DEFS.find((t) => t.key === active) ?? TAB_DEFS[0];
  const activeSlot = getSlot(draftRound, active);
  const draftShots = activeSlot.sim_shots ?? [];

  const openModal = () => {
    setDraftRound(cloneRound(round));
    setActive('trial');
    setOpen(true);
  };

  const updateDraftShots = (shots: SimShotMark[]) => {
    const rescored = rescoreSimShots(target, shots.length ? shots : []) ?? [];
    const nextShots = rescored.length ? rescored : null;
    const score = sumSimShotScores(nextShots);
    setDraftRound((prev) => patchRound(prev, active, {
      sim_shots: nextShots,
      score,
    }));
  };

  const apply = () => {
    onRoundChange(draftRound);
    setOpen(false);
    onSaved?.();
  };

  return (
    <>
      <div className="flex justify-center">
        <button
          type="button"
          disabled={readOnly && !has}
          onClick={openModal}
          title={roundLabel}
          className={cn(
            'mx-auto flex h-10 w-14 flex-col items-center justify-center rounded border border-dashed text-[10px] font-medium transition',
            has
              ? 'border-[var(--primary)]/40 bg-[var(--primary)]/5 text-[var(--text)]'
              : 'border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)]',
            readOnly && 'cursor-default opacity-90',
          )}
        >
          <Crosshair size={14} className={has ? 'text-[var(--primary)]' : undefined} />
          {has ? (
            <span className="tabular-nums">{filled} loạt</span>
          ) : (
            <span>{readOnly ? '—' : 'Bia'}</span>
          )}
        </button>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`${target.nameVi} — ${roundLabel}`}
        xl2
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge color="gold">{target.code}</Badge>
            <span className="text-[var(--text-muted)]">{activeTab.label}</span>
            <span className="tabular-nums font-semibold">
              {draftShots.length} phát · Σ {draftShots.reduce((a, s) => a + s.score, 0)}
            </span>
            {activeTab.practice && (
              <Badge color="gray">Không tính tổng đợt</Badge>
            )}
          </div>

          <div
            className="flex flex-wrap gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-1"
            role="tablist"
            aria-label="Loạt bắn"
          >
            {TAB_DEFS.map((t) => {
              const s = getSlot(draftRound, t.key);
              const tabFilled = !!(s.sim_shots?.length);
              const isActive = active === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  title={t.label}
                  onClick={() => setActive(t.key)}
                  className={cn(
                    'min-w-[2.25rem] rounded-md px-2 py-1.5 text-xs font-bold tabular-nums transition',
                    isActive
                      ? 'bg-[var(--accent)] text-white shadow-sm'
                      : tabFilled
                        ? 'bg-[var(--primary)]/12 text-[var(--primary)] hover:bg-[var(--primary)]/20'
                        : 'text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]',
                  )}
                >
                  {t.tab}
                </button>
              );
            })}
          </div>

          <p className="text-xs text-[var(--text-muted)]">
            {readOnly
              ? 'Chỉ xem các phát đã chấm.'
              : 'Chọn loạt trên thanh tab · Click trên bia để đặt phát (tối đa 5 viên/loạt).'}
          </p>

          <SimulatedTargetFace
            target={target}
            shots={draftShots}
            onShotsChange={readOnly ? undefined : updateDraftShots}
            interactive={!readOnly}
            readOnly={readOnly}
            maxShots={5}
          />

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {readOnly ? 'Đóng' : 'Hủy'}
            </Button>
            {!readOnly && (
              <Button onClick={apply}>
                Áp dụng tất cả loạt
              </Button>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}
