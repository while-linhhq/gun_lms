import { useMemo } from 'react';
import type { StpScorePayload, StpSeriesInput } from '@shared/selection-scoring/types';
import { parseStpConfig } from '@shared/selection-scoring/templates/stp';
import { countSimInnerTens } from '@shared/selection-scoring/simulated-targets';
import { seriesEffectiveScore, StpSimTargetTabs } from '@/components/selection/StpSimTargetTabs';
import {
  ScoreSheet,
  ScoreSheetTable,
  ScoreSheetColGroup,
  ScoreSheetRowLabel,
  ScoreSheetCell,
  ScoreSheetComputed,
  ScoreSheetBodyRow,
} from '@/components/selection/score-sheet-ui';
import { Input, Textarea, cn } from '@/components/ui';

interface Props {
  payload: StpScorePayload;
  configJson: string | null | undefined;
  computed: Record<string, unknown> | null;
  onChange: (payload: StpScorePayload) => void;
  readOnly?: boolean;
}

/** Một loạt 5 viên — tối đa 50 điểm. */
const SERIES_MAX = 50;
const numInputCls =
  'box-border h-9 w-[4.5rem] min-w-[4.5rem] max-w-[4.5rem] shrink-0 tabular-nums text-center text-sm font-semibold px-0.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

const PHASE_META: { key: 'phase1' | 'phase2' | 'phase3'; label: string }[] = [
  { key: 'phase1', label: 'GĐ 1: 150 giây' },
  { key: 'phase2', label: 'GĐ 2: 20 giây' },
  { key: 'phase3', label: 'GĐ 3: 10 giây' },
];

function StpScoreDisplay({
  value,
  fromSim,
  title,
}: {
  value: number | null | undefined;
  fromSim?: boolean;
  title?: string;
}) {
  return (
    <div
      title={title}
      className={cn(
        'mx-auto flex h-9 w-[4.5rem] min-w-[4.5rem] items-center justify-center rounded-md border text-sm font-bold tabular-nums',
        fromSim
          ? 'border-[var(--primary)]/35 bg-[var(--primary)]/10 text-[var(--text)]'
          : 'border-[var(--border)] bg-[var(--bg-subtle)] text-[var(--text-muted)]',
      )}
    >
      {value ?? '—'}
    </div>
  );
}

function StpSeriesScoreCell({
  series,
  readOnly,
  onChange,
}: {
  series: StpSeriesInput;
  readOnly?: boolean;
  onChange: (patch: Partial<StpSeriesInput>) => void;
}) {
  const fromSim = !!(series.sim_shots?.length);
  const display = seriesEffectiveScore(series);

  if (readOnly || fromSim) {
    return (
      <StpScoreDisplay
        value={display}
        fromSim={fromSim}
        title={fromSim ? 'Điểm từ bia mô phỏng — sửa trên bia' : undefined}
      />
    );
  }

  return (
    <Input
      type="number"
      min={0}
      max={SERIES_MAX}
      className={numInputCls}
      value={series.score ?? ''}
      onChange={(e) => {
        const v = e.target.value;
        onChange({ score: v === '' ? null : Number(v), sim_shots: null });
      }}
    />
  );
}

function StpInnerTenCell({
  series,
  readOnly,
  onChange,
}: {
  series: StpSeriesInput;
  readOnly?: boolean;
  onChange: (patch: Partial<StpSeriesInput>) => void;
}) {
  const fromSim = !!(series.sim_shots?.length);
  const fromSimTens = countSimInnerTens(series.sim_shots);
  const display = fromSim ? (fromSimTens ?? series.inner_tens) : series.inner_tens;

  if (readOnly || fromSim) {
    return (
      <StpScoreDisplay
        value={display}
        fromSim={fromSim}
        title={fromSim ? '10x từ bia mô phỏng' : undefined}
      />
    );
  }

  return (
    <Input
      type="number"
      min={0}
      max={5}
      placeholder="1"
      title="Để trống = 1 khi có điểm"
      className={numInputCls}
      value={series.inner_tens ?? ''}
      onChange={(e) => {
        const v = e.target.value;
        onChange({ inner_tens: v === '' ? null : Number(v) });
      }}
    />
  );
}

export function StpScoreForm({ payload, configJson, computed, onChange, readOnly = false }: Props) {
  const config = useMemo(() => parseStpConfig(configJson), [configJson]);
  const passed = computed?.passed;

  const updatePhase = (
    phaseKey: 'phase1' | 'phase2' | 'phase3',
    idx: number,
    patch: Partial<StpSeriesInput>,
  ) => {
    onChange({
      ...payload,
      [phaseKey]: payload[phaseKey].map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    });
  };

  const trialFromSim = !!(payload.trial.sim_shots?.length);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-2.5">
        <p className="text-xs text-[var(--text-muted)]">
          Chấm trên bia PP25 · click từng loạt · điểm tự điền vào phiếu
        </p>
        <StpSimTargetTabs payload={payload} onChange={onChange} readOnly={readOnly} />
      </div>

      <ScoreSheet
        title="STP — 25m Standard Pistol"
        subtitle="Điểm số (Ghi theo từng loạt 5 viên)"
        footer={`Tối đa ${config.max_total} · Ngưỡng đạt ${config.pass_threshold}`}
      >
        <ScoreSheetTable className="min-w-[920px]">
          <ScoreSheetColGroup
            widths={[88, 72, 72, 72, 72, 72, 72, 72, 72, 72, 72, 72, 72, 72, 80, 72, 64]}
          />
          <thead>
            <tr className="border-b border-[var(--border)] bg-[var(--gold)]/15 text-xs font-semibold text-[var(--text)]">
              <th className="border border-[var(--border)] px-2 py-1.5" rowSpan={2}>Loạt / Phân đoạn</th>
              <th className="border border-[var(--border)] px-2 py-1.5" rowSpan={2}>
                Thử
                <div className="text-[10px] font-normal text-[var(--text-muted)]">150s</div>
              </th>
              {PHASE_META.map((p) => (
                <th key={p.key} colSpan={4} className="border border-[var(--border)] px-2 py-1.5 text-center">
                  {p.label}
                </th>
              ))}
              <th className="border border-[var(--border)] px-2 py-1.5" rowSpan={2}>
                TỔNG
                <div className="text-[10px] font-normal text-[var(--text-muted)]">({config.max_total})</div>
              </th>
              <th className="border border-[var(--border)] px-2 py-1.5" rowSpan={2}>
                10x
                <div className="text-[10px] font-normal text-[var(--text-muted)]">tổng</div>
              </th>
              <th className="border border-[var(--border)] px-2 py-1.5" rowSpan={2}>Đ/K</th>
            </tr>
            <tr className="border-b-2 border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[10px] font-semibold uppercase text-[var(--text-muted)]">
              {PHASE_META.flatMap((p) =>
                [1, 2, 3, 4].map((n) => (
                  <th key={`${p.key}-${n}`} className="border border-[var(--border)] px-0.5 py-1">
                    L{n}
                  </th>
                )),
              )}
            </tr>
          </thead>
          <tbody>
            <ScoreSheetBodyRow>
              <ScoreSheetRowLabel>Điểm số</ScoreSheetRowLabel>
              <ScoreSheetCell className="!px-1">
                {readOnly || trialFromSim ? (
                  <StpScoreDisplay
                    value={payload.trial.score}
                    fromSim={trialFromSim}
                    title={trialFromSim ? 'Bắn thử — từ bia mô phỏng' : undefined}
                  />
                ) : (
                  <Input
                    type="number"
                    min={0}
                    max={config.max_series_score}
                    className={numInputCls}
                    value={payload.trial.score ?? ''}
                    onChange={(e) => {
                      const v = e.target.value;
                      onChange({
                        ...payload,
                        trial: { ...payload.trial, score: v === '' ? null : Number(v) },
                      });
                    }}
                  />
                )}
              </ScoreSheetCell>
              {PHASE_META.flatMap(({ key }) =>
                payload[key].map((s, i) => (
                  <ScoreSheetCell key={`${key}-${i}`} className="!px-1">
                    <StpSeriesScoreCell
                      series={s}
                      readOnly={readOnly}
                      onChange={(patch) => updatePhase(key, i, patch)}
                    />
                  </ScoreSheetCell>
                )),
              )}
              <ScoreSheetComputed highlight>{computed?.total_score ?? '—'}</ScoreSheetComputed>
              <ScoreSheetComputed>{computed?.total_inner_tens ?? '—'}</ScoreSheetComputed>
              <ScoreSheetComputed>
                <span className={passed ? 'text-[var(--ring-green)]' : 'text-[var(--ring-red)]'}>
                  {passed == null ? '—' : passed ? 'Đạt' : 'Không'}
                </span>
              </ScoreSheetComputed>
            </ScoreSheetBodyRow>

            <ScoreSheetBodyRow>
              <ScoreSheetRowLabel>10x / loạt</ScoreSheetRowLabel>
              <ScoreSheetCell className="!px-1">
                <span className="text-xs text-[var(--text-faint)]">—</span>
              </ScoreSheetCell>
              {PHASE_META.flatMap(({ key }) =>
                payload[key].map((s, i) => (
                  <ScoreSheetCell key={`${key}-x-${i}`} className="!px-1">
                    <StpInnerTenCell
                      series={s}
                      readOnly={readOnly}
                      onChange={(patch) => updatePhase(key, i, patch)}
                    />
                  </ScoreSheetCell>
                )),
              )}
              <ScoreSheetCell colSpan={3}>
                <span className="text-xs text-[var(--text-faint)]">Tự tính từ các ô trên</span>
              </ScoreSheetCell>
            </ScoreSheetBodyRow>
          </tbody>
        </ScoreSheetTable>
      </ScoreSheet>

      <p className="text-xs text-[var(--text-muted)]">
        Ô có viền xanh = điểm từ bia mô phỏng. Bắn thử không tính vào TỔNG.
      </p>

      <div>
        <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Ghi chú</span>
        <Textarea
          rows={2}
          value={payload.note ?? ''}
          disabled={readOnly}
          onChange={(e) => onChange({ ...payload, note: e.target.value || null })}
        />
      </div>
    </div>
  );
}
