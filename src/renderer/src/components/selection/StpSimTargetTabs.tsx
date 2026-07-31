// STP — tabbed simulated target editor (trial + 12 scored series).
import { useState } from 'react';
import { Crosshair } from 'lucide-react';
import type { StpScorePayload, StpSeriesInput } from '@shared/selection-scoring/types';
import {
  defaultTargetForTemplate,
  rescoreSimShots,
  sumSimShotScores,
} from '@shared/selection-scoring/simulated-targets';
import { withScoresFromSimShots } from '@shared/selection-scoring/templates/stp';
import { SimulatedTargetFace } from '@/components/selection/SimulatedTargetFace';
import { Button, Modal, cn } from '@/components/ui';

type SeriesKey =
  | 'trial'
  | 'phase1.0' | 'phase1.1' | 'phase1.2' | 'phase1.3'
  | 'phase2.0' | 'phase2.1' | 'phase2.2' | 'phase2.3'
  | 'phase3.0' | 'phase3.1' | 'phase3.2' | 'phase3.3';

const TAB_DEFS: { key: SeriesKey; label: string; tab: string; practice?: boolean }[] = [
  { key: 'trial', label: 'Bắn thử (150s)', tab: 'BT', practice: true },
  { key: 'phase1.0', label: 'GĐ1 · Loạt 1 (150s)', tab: '150-1' },
  { key: 'phase1.1', label: 'GĐ1 · Loạt 2 (150s)', tab: '150-2' },
  { key: 'phase1.2', label: 'GĐ1 · Loạt 3 (150s)', tab: '150-3' },
  { key: 'phase1.3', label: 'GĐ1 · Loạt 4 (150s)', tab: '150-4' },
  { key: 'phase2.0', label: 'GĐ2 · Loạt 1 (20s)', tab: '20-1' },
  { key: 'phase2.1', label: 'GĐ2 · Loạt 2 (20s)', tab: '20-2' },
  { key: 'phase2.2', label: 'GĐ2 · Loạt 3 (20s)', tab: '20-3' },
  { key: 'phase2.3', label: 'GĐ2 · Loạt 4 (20s)', tab: '20-4' },
  { key: 'phase3.0', label: 'GĐ3 · Loạt 1 (10s)', tab: '10-1' },
  { key: 'phase3.1', label: 'GĐ3 · Loạt 2 (10s)', tab: '10-2' },
  { key: 'phase3.2', label: 'GĐ3 · Loạt 3 (10s)', tab: '10-3' },
  { key: 'phase3.3', label: 'GĐ3 · Loạt 4 (10s)', tab: '10-4' },
];

function clonePayload(payload: StpScorePayload): StpScorePayload {
  return JSON.parse(JSON.stringify(payload)) as StpScorePayload;
}

function getSeries(payload: StpScorePayload, key: SeriesKey): StpSeriesInput {
  if (key === 'trial') {
    return {
      score: payload.trial.score,
      inner_tens: null,
      sim_shots: payload.trial.sim_shots ?? null,
      decimal_total: payload.trial.decimal_total ?? null,
    };
  }
  const [phase, idxStr] = key.split('.') as ['phase1' | 'phase2' | 'phase3', string];
  return payload[phase][Number(idxStr)];
}

function patchPayload(payload: StpScorePayload, key: SeriesKey, series: StpSeriesInput): StpScorePayload {
  const next = clonePayload(payload);
  const normalized = withScoresFromSimShots(series);
  if (key === 'trial') {
    next.trial = {
      score: normalized.score,
      sim_shots: normalized.sim_shots ?? null,
      decimal_total: normalized.decimal_total ?? null,
    };
    return next;
  }
  const [phase, idxStr] = key.split('.') as ['phase1' | 'phase2' | 'phase3', string];
  next[phase] = next[phase].map((s, i) => (i === Number(idxStr) ? normalized : s));
  return next;
}

export function seriesEffectiveScore(series: StpSeriesInput): number | null {
  const fromSim = sumSimShotScores(series.sim_shots);
  if (fromSim != null) return fromSim;
  return series.score;
}

function countFilledSeries(payload: StpScorePayload): number {
  return TAB_DEFS.filter((t) => (getSeries(payload, t.key).sim_shots?.length ?? 0) > 0).length;
}

export function StpSimTargetTabs({
  payload,
  onChange,
  readOnly = false,
}: {
  payload: StpScorePayload;
  onChange: (payload: StpScorePayload) => void;
  readOnly?: boolean;
}) {
  const target = defaultTargetForTemplate('STP');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<SeriesKey>('phase1.0');
  const [draft, setDraft] = useState<StpScorePayload>(() => clonePayload(payload));

  const activeSeries = getSeries(draft, active);
  const filled = countFilledSeries(payload);

  const openModal = () => {
    setDraft(clonePayload(payload));
    setOpen(true);
  };

  const apply = () => {
    onChange(clonePayload(draft));
    setOpen(false);
  };

  const updateActiveShots = (shots: typeof activeSeries.sim_shots) => {
    const rescored = shots ? rescoreSimShots(target, shots) : null;
    const nextSeries = withScoresFromSimShots({
      ...activeSeries,
      sim_shots: rescored,
    });
    setDraft(patchPayload(draft, active, nextSeries));
  };

  return (
    <>
      <Button
        type="button"
        variant="primary"
        size="md"
        className="shrink-0 gap-2 shadow-sm"
        disabled={readOnly && filled === 0}
        onClick={openModal}
      >
        <Crosshair className="size-4" />
        Bia mô phỏng
        {filled > 0 && (
          <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs font-bold tabular-nums">
            {filled}
          </span>
        )}
      </Button>

      <Modal open={open} onClose={() => setOpen(false)} title="STP · Bia 25m Precision (PP25)" wide>
        <div className="flex flex-wrap gap-1 border-b border-[var(--border)] pb-2">
          {TAB_DEFS.map((tab) => {
            const score = seriesEffectiveScore(getSeries(draft, tab.key));
            const shots = getSeries(draft, tab.key).sim_shots?.length ?? 0;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActive(tab.key)}
                className={cn(
                  'rounded-md px-2 py-1 text-xs font-medium transition',
                  active === tab.key
                    ? 'bg-[var(--gold)]/25 text-[var(--text)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]',
                  tab.practice && 'italic',
                )}
              >
                {tab.tab}
                {score != null && <span className="ml-1 tabular-nums text-[var(--text-faint)]">{score}</span>}
                {shots > 0 && <span className="ml-0.5 text-[10px] text-[var(--text-faint)]">({shots})</span>}
              </button>
            );
          })}
        </div>

        <p className="py-2 text-xs text-[var(--text-muted)]">
          {TAB_DEFS.find((t) => t.key === active)?.label}
          {' · '}
          Tối đa 5 viên · Chấm theo cạnh viên đạn Ø5,6 mm
        </p>

        <SimulatedTargetFace
          target={target}
          shots={activeSeries.sim_shots ?? []}
          onShotsChange={readOnly ? undefined : updateActiveShots}
          interactive={!readOnly}
          readOnly={readOnly}
          maxShots={5}
        />

        {!readOnly && (
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Hủy</Button>
            <Button type="button" onClick={apply}>Áp dụng</Button>
          </div>
        )}
      </Modal>
    </>
  );
}
