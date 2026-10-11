import { useMemo } from 'react';

import type { ApmEventConfig, ApmScorePayload } from '@shared/selection-scoring/types';

import type { TargetAssignmentMap } from '@shared/selection-target-assignments';

import { parseApmConfig } from '@shared/selection-scoring/templates/apm';
import { clampInnerTensInput } from '@shared/selection-scoring/simulated-targets';

import { formatDurationSeconds, formatRemainingSeconds } from '@shared/selection-scoring/format-time';

import { mergeSimShotsForOverview } from '@shared/selection-scoring/simulated-targets';

import { SimTargetCell } from '@/components/selection/SimTargetCell';

import { SimOverviewTargetCell } from '@/components/selection/SimOverviewTargetCell';

import {

  ScoreSheet,

  ScoreSheetTable,

  ScoreSheetHead,

  ScoreSheetHeadCell,

  ScoreSheetRowLabel,

  ScoreSheetCell,

  ScoreSheetComputed,

  ScoreSheetBodyRow,

} from '@/components/selection/score-sheet-ui';

import { Input, Textarea } from '@/components/ui';



interface ApmScoreFormProps {

  payload: ApmScorePayload;

  configJson: string | null | undefined;

  computed: Record<string, unknown> | null;

  onChange: (payload: ApmScorePayload) => void;

  readOnly?: boolean;

  simTargets?: TargetAssignmentMap | null;

}



const numInputCls = 'h-8 w-full max-w-[4.5rem] mx-auto tabular-nums text-center text-sm';



export function ApmScoreForm({

  payload,

  configJson,

  computed,

  onChange,

  readOnly,

  simTargets,

}: ApmScoreFormProps) {

  const config: ApmEventConfig = useMemo(() => parseApmConfig(configJson), [configJson]);

  const overviewShots = useMemo(
    () => mergeSimShotsForOverview(payload.series.map((s) => s.sim_shots)),
    [payload.series],
  );

  const updateSeries = (index: number, patch: Partial<ApmScorePayload['series'][0]>) => {

    onChange({

      ...payload,

      series: payload.series.map((s, i) => (i === index ? { ...s, ...patch } : s)),

    });

  };



  return (

    <div className="space-y-3">

      <ScoreSheet

        title="APM — 10m Air Pistol"

        subtitle="Điểm số (Ghi theo từng loạt 10 viên) · chấm trên bia giả lập"

        footer={`Ngưỡng đạt: ${config.pass_threshold} đ · Thời gian: ${formatDurationSeconds(config.time_limit_seconds)}`}

      >

        <ScoreSheetTable>

          <ScoreSheetHead>

            <ScoreSheetHeadCell className="text-left">Thông số</ScoreSheetHeadCell>

            <ScoreSheetHeadCell>Bắn thử</ScoreSheetHeadCell>

            {payload.series.map((_, i) => (

              <ScoreSheetHeadCell key={i}>

                Loạt {i + 1}

                <div className="text-[10px] font-normal normal-case text-[var(--text-faint)]">(C{i + 1})</div>

              </ScoreSheetHeadCell>

            ))}

            <ScoreSheetHeadCell>
              Bia
              <div className="text-[10px] font-normal normal-case text-[var(--text-faint)]">tổng quát</div>
            </ScoreSheetHeadCell>

            <ScoreSheetHeadCell>Tổng / 10x</ScoreSheetHeadCell>

          </ScoreSheetHead>

          <tbody>

            <ScoreSheetBodyRow>

              <ScoreSheetRowLabel>Điểm số</ScoreSheetRowLabel>

              <ScoreSheetCell>

                <span className="text-xs text-[var(--text-faint)]">—</span>

              </ScoreSheetCell>

              {payload.series.map((s, i) => {

                const fromSim = !!(s.sim_shots && s.sim_shots.length);

                return (

                  <ScoreSheetCell key={i}>

                    <Input

                      type="number"

                      min={0}

                      max={config.max_series_score}

                      step="0.1"

                      disabled={readOnly || fromSim}

                      title={fromSim ? 'Tự sinh từ bia giả lập' : undefined}

                      className={numInputCls}

                      value={s.score ?? ''}

                      onChange={(e) => {

                        const v = e.target.value;

                        updateSeries(i, { score: v === '' ? null : Number(v) });

                      }}

                    />

                  </ScoreSheetCell>

                );

              })}

              <ScoreSheetCell><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>

              <ScoreSheetComputed highlight>

                {computed?.total_score ?? '—'}

              </ScoreSheetComputed>

            </ScoreSheetBodyRow>



            <ScoreSheetBodyRow>

              <ScoreSheetRowLabel>10x (viên)</ScoreSheetRowLabel>

              <ScoreSheetCell><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>

              {payload.series.map((s, i) => (

                  <ScoreSheetCell key={i}>

                    <Input

                      type="number"

                      min={0}

                      max={10}

                      disabled={readOnly}

                      title="Số viên 10x trong loạt — nhập tay; để trống = 0 (có thể khác bia giả lập)"

                      placeholder="0"

                      className={numInputCls}

                      value={s.inner_tens ?? ''}

                      onChange={(e) => {

                        updateSeries(i, { inner_tens: clampInnerTensInput(e.target.value, 10) });

                      }}

                    />

                  </ScoreSheetCell>

              ))}

              <ScoreSheetCell><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>

              <ScoreSheetComputed sub="viên 10x">

                {computed?.total_inner_tens ?? '—'}

              </ScoreSheetComputed>

            </ScoreSheetBodyRow>



            <ScoreSheetBodyRow>

              <ScoreSheetRowLabel>Bia giả lập</ScoreSheetRowLabel>

              <ScoreSheetCell>

                <SimTargetCell

                  cell

                  templateId="APM"

                  simTargets={simTargets}

                  trial

                  label="Bắn thử"

                  shots={payload.trial.sim_shots}

                  readOnly={readOnly}

                  onChange={(sim_shots) => onChange({

                    ...payload,

                    trial: {

                      ...payload.trial,

                      sim_shots,

                      target_image: null,

                      target_image_crop: null,

                    },

                  })}

                />

              </ScoreSheetCell>

              {payload.series.map((s, i) => (

                <ScoreSheetCell key={i}>

                  <SimTargetCell

                    cell

                    templateId="APM"

                    simTargets={simTargets}

                    withInnerTens

                    maxShots={10}

                    label={`Loạt ${i + 1}`}

                    shots={s.sim_shots}

                    readOnly={readOnly}

                    onChange={(sim_shots, derived) => updateSeries(i, {

                      sim_shots,

                      score: derived.score,

                      // Giữ 10x HLV đã nhập; chỉ gợi ý từ bia khi ô còn trống.
                      ...(s.inner_tens == null ? { inner_tens: derived.innerTens } : {}),

                      target_image: null,

                      target_image_crop: null,

                    })}

                  />

                </ScoreSheetCell>

              ))}

              <ScoreSheetCell rowSpan={2} className="align-middle">
                <SimOverviewTargetCell templateId="APM" simTargets={simTargets} shots={overviewShots} />
              </ScoreSheetCell>

              <ScoreSheetCell><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>

            </ScoreSheetBodyRow>



            <ScoreSheetBodyRow>

              <ScoreSheetRowLabel>Thời gian</ScoreSheetRowLabel>

              <ScoreSheetCell align="left">

                <div className="px-1 text-xs font-medium text-[var(--text-muted)]">Tự do</div>

                {!readOnly && (

                  <Textarea

                    rows={2}

                    className="mt-1 min-h-0 text-xs"

                    value={payload.trial.note ?? ''}

                    onChange={(e) => onChange({ ...payload, trial: { ...payload.trial, note: e.target.value || null } })}

                    placeholder="Ghi chú bắn thử"

                  />

                )}

              </ScoreSheetCell>

              {payload.series.map((s, i) => (

                <ScoreSheetCell key={i}>

                  <Input

                    disabled={readOnly}

                    className="h-8 w-full min-w-[4.5rem] max-w-[5.5rem] mx-auto text-center text-xs tabular-nums font-mono"

                    placeholder="211/744"
                    title="211 = viên 1 · 744 = viên 10 (cộng dồn vào cột tổng)"

                    value={s.shot_times ?? ''}

                    onChange={(e) => {

                      const raw = e.target.value.trim();

                      updateSeries(i, { shot_times: raw || null, elapsed_seconds: null });

                    }}

                  />

                </ScoreSheetCell>

              ))}

              <ScoreSheetComputed
                sub={computed?.last_elapsed_seconds != null
                  ? `Σ ${formatDurationSeconds(computed.last_elapsed_seconds as number)}`
                  : 'tổng thời gian'}
              >

                {formatRemainingSeconds(computed?.remaining_seconds as number | null)}

              </ScoreSheetComputed>

            </ScoreSheetBodyRow>

          </tbody>

        </ScoreSheetTable>

      </ScoreSheet>



      <div>

        <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Ghi chú phiếu</span>

        <Textarea

          rows={2}

          disabled={readOnly}

          value={payload.note ?? ''}

          onChange={(e) => onChange({ ...payload, note: e.target.value || null })}

        />

      </div>

    </div>

  );

}

