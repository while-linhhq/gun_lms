import { useMemo } from 'react';
import type { StpScorePayload, StpSeriesInput } from '@shared/selection-scoring/types';
import type { TargetAssignmentMap } from '@shared/selection-target-assignments';
import { parseStpConfig } from '@shared/selection-scoring/templates/stp';
import { formatDurationSeconds } from '@shared/selection-scoring/format-time';
import { mergeSimShotsForOverview } from '@shared/selection-scoring/simulated-targets';
import { SimTargetCell } from '@/components/selection/SimTargetCell';
import { SimOverviewTargetCell } from '@/components/selection/SimOverviewTargetCell';
import {
  ScoreSheet,
  ScoreSheetTable,
  ScoreSheetColGroup,
  ScoreSheetRowLabel,
  ScoreSheetCell,
  ScoreSheetComputed,
  ScoreSheetBodyRow,
} from '@/components/selection/score-sheet-ui';
import { Input, Textarea } from '@/components/ui';

interface Props {
  payload: StpScorePayload;
  configJson: string | null | undefined;
  computed: Record<string, unknown> | null;
  onChange: (payload: StpScorePayload) => void;
  readOnly?: boolean;
  simTargets?: TargetAssignmentMap | null;
}

const numInputCls =
  'box-border h-9 w-[4.5rem] min-w-[4.5rem] max-w-[4.5rem] shrink-0 tabular-nums text-center text-sm font-semibold px-0.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

const timeInputCls =
  'h-8 w-full min-w-[4.5rem] max-w-[5.5rem] mx-auto text-center text-xs tabular-nums font-mono';

const PHASE_META: { key: 'phase1' | 'phase2' | 'phase3'; label: string }[] = [
  { key: 'phase1', label: 'GĐ 1: 150 giây' },
  { key: 'phase2', label: 'GĐ 2: 20 giây' },
  { key: 'phase3', label: 'GĐ 3: 10 giây' },
];

export function StpScoreForm({ payload, configJson, computed, onChange, readOnly = false, simTargets }: Props) {
  const config = useMemo(() => parseStpConfig(configJson), [configJson]);
  const passed = computed?.passed;
  const totalElapsed = computed?.total_elapsed_seconds as number | null | undefined;

  const overviewShots = useMemo(
    () => mergeSimShotsForOverview([
      ...payload.phase1.map((s) => s.sim_shots),
      ...payload.phase2.map((s) => s.sim_shots),
      ...payload.phase3.map((s) => s.sim_shots),
    ]),
    [payload],
  );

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

  return (
    <div className="space-y-3">
      <ScoreSheet
        title="STP — 25m Standard Pistol"
        subtitle="Điểm số · bia giả lập từng loạt · bia tổng quát gộp 12 loạt tính điểm"
        footer={`Tối đa ${config.max_total} · Ngưỡng đạt ${config.pass_threshold}`}
      >
        <ScoreSheetTable className="min-w-[980px]">
          <ScoreSheetColGroup
            widths={[88, 72, 72, 72, 72, 72, 72, 72, 72, 72, 72, 72, 72, 72, 76, 80, 72, 64]}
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
              <th className="border border-[var(--border)] px-1 py-1.5" rowSpan={2}>
                Bia
                <div className="text-[10px] font-normal text-[var(--text-muted)]">tổng quát</div>
              </th>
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
                <Input
                  type="number"
                  min={0}
                  max={config.max_series_score}
                  className={numInputCls}
                  value={payload.trial.score ?? ''}
                  disabled={readOnly || !!(payload.trial.sim_shots?.length)}
                  title={payload.trial.sim_shots?.length ? 'Tự sinh từ bia giả lập' : undefined}
                  onChange={(e) => {
                    const v = e.target.value;
                    onChange({
                      ...payload,
                      trial: { ...payload.trial, score: v === '' ? null : Number(v) },
                    });
                  }}
                />
              </ScoreSheetCell>
              {PHASE_META.flatMap(({ key }) =>
                payload[key].map((s, i) => {
                  const fromSim = !!(s.sim_shots?.length);
                  return (
                    <ScoreSheetCell key={`${key}-sc-${i}`} className="!px-1">
                      <Input
                        type="number"
                        min={0}
                        max={config.max_series_score}
                        className={numInputCls}
                        value={s.score ?? ''}
                        disabled={readOnly || fromSim}
                        title={fromSim ? 'Tự sinh từ bia giả lập' : undefined}
                        onChange={(e) => {
                          const v = e.target.value;
                          updatePhase(key, i, { score: v === '' ? null : Number(v), sim_shots: null });
                        }}
                      />
                    </ScoreSheetCell>
                  );
                }),
              )}
              <ScoreSheetCell><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>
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
              <ScoreSheetCell className="!px-1"><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>
              {PHASE_META.flatMap(({ key }) =>
                payload[key].map((s, i) => {
                  const fromSim = !!(s.sim_shots?.length);
                  return (
                    <ScoreSheetCell key={`${key}-x-${i}`} className="!px-1">
                      <Input
                        type="number"
                        min={0}
                        max={5}
                        placeholder="0"
                        className={numInputCls}
                        value={s.inner_tens ?? ''}
                        disabled={readOnly || fromSim}
                        title={fromSim ? 'Tự sinh từ bia giả lập' : 'Số viên 10x; để trống = 0'}
                        onChange={(e) => {
                          const v = e.target.value;
                          updatePhase(key, i, { inner_tens: v === '' ? null : Number(v) });
                        }}
                      />
                    </ScoreSheetCell>
                  );
                }),
              )}
              <ScoreSheetCell><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>
              <ScoreSheetCell colSpan={3}><span className="text-xs text-[var(--text-faint)]">Tự tính từ các ô trên</span></ScoreSheetCell>
            </ScoreSheetBodyRow>

            <ScoreSheetBodyRow>
              <ScoreSheetRowLabel>Bia giả lập</ScoreSheetRowLabel>
              <ScoreSheetCell className="!px-1">
                <SimTargetCell
                  cell
                  templateId="STP"
                  simTargets={simTargets}
                  trial
                  maxShots={5}
                  label="Bắn thử"
                  shots={payload.trial.sim_shots}
                  readOnly={readOnly}
                  onChange={(sim_shots, derived) => onChange({
                    ...payload,
                    trial: {
                      ...payload.trial,
                      sim_shots,
                      score: derived.score ?? payload.trial.score,
                    },
                  })}
                />
              </ScoreSheetCell>
              {PHASE_META.flatMap(({ key }) =>
                payload[key].map((s, i) => (
                  <ScoreSheetCell key={`${key}-bia-${i}`} className="!px-1">
                    <SimTargetCell
                      cell
                      templateId="STP"
                      simTargets={simTargets}
                      withInnerTens
                      maxShots={5}
                      label={`${key === 'phase1' ? '150' : key === 'phase2' ? '20' : '10'}-L${i + 1}`}
                      shots={s.sim_shots}
                      readOnly={readOnly}
                      onChange={(sim_shots, derived) => updatePhase(key, i, {
                        sim_shots,
                        score: derived.score,
                        inner_tens: derived.innerTens,
                      })}
                    />
                  </ScoreSheetCell>
                )),
              )}
              <ScoreSheetCell rowSpan={2} className="!px-1 align-middle">
                <SimOverviewTargetCell templateId="STP" simTargets={simTargets} shots={overviewShots} />
              </ScoreSheetCell>
              <ScoreSheetCell colSpan={3}><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>
            </ScoreSheetBodyRow>

            <ScoreSheetBodyRow>
              <ScoreSheetRowLabel>Thời gian</ScoreSheetRowLabel>
              <ScoreSheetCell className="!px-1">
                <div className="text-xs font-medium text-[var(--text-muted)]">Tự do</div>
              </ScoreSheetCell>
              {PHASE_META.flatMap(({ key }) =>
                payload[key].map((s, i) => (
                  <ScoreSheetCell key={`${key}-tm-${i}`} className="!px-1">
                    <Input
                      disabled={readOnly}
                      className={timeInputCls}
                      placeholder="211/744"
                      title="211 = viên 1 · 744 = viên 5 (cộng dồn vào cột tổng)"
                      value={s.shot_times ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        updatePhase(key, i, { shot_times: raw || null, elapsed_seconds: null });
                      }}
                    />
                  </ScoreSheetCell>
                )),
              )}
              <ScoreSheetComputed sub="tổng thời gian">
                {totalElapsed != null ? formatDurationSeconds(totalElapsed) : '—'}
              </ScoreSheetComputed>
              <ScoreSheetCell colSpan={2}><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>
            </ScoreSheetBodyRow>
          </tbody>
        </ScoreSheetTable>
      </ScoreSheet>

      <p className="text-xs text-[var(--text-muted)]">Bắn thử không tính vào TỔNG và bia tổng quát.</p>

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
