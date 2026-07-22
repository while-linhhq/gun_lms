import { useMemo } from 'react';
import type { ApmEventConfig, ApmScorePayload } from '@shared/selection-scoring/types';
import { parseApmConfig } from '@shared/selection-scoring/templates/apm';
import { formatDurationSeconds, formatRemainingSeconds, parseTimeInputToSeconds } from '@shared/selection-scoring/format-time';
import { SimTargetCell } from '@/components/selection/SimTargetCell';
import {
  ScoreSheet,
  ScoreSheetTable,
  ScoreSheetHead,
  ScoreSheetHeadCell,
  ScoreSheetRowLabel,
  ScoreSheetCell,
  ScoreSheetComputed,
  ScoreSheetBodyRow,
  scoreTimeInputValue,
} from '@/components/selection/score-sheet-ui';
import { Input, Textarea } from '@/components/ui';

interface ApmScoreFormProps {
  payload: ApmScorePayload;
  configJson: string | null | undefined;
  computed: Record<string, unknown> | null;
  onChange: (payload: ApmScorePayload) => void;
  onImageSaved?: () => void;
  readOnly?: boolean;
}

const numInputCls = 'h-8 w-full max-w-[4.5rem] mx-auto tabular-nums text-center text-sm';

export function ApmScoreForm({
  payload,
  configJson,
  computed,
  onChange,
  onImageSaved,
  readOnly,
}: ApmScoreFormProps) {
  const config: ApmEventConfig = useMemo(() => parseApmConfig(configJson), [configJson]);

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
              <ScoreSheetComputed highlight>
                {computed?.total_score ?? '—'}
              </ScoreSheetComputed>
            </ScoreSheetBodyRow>

            <ScoreSheetBodyRow>
              <ScoreSheetRowLabel>10x (viên)</ScoreSheetRowLabel>
              <ScoreSheetCell><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>
              {payload.series.map((s, i) => {
                const fromSim = !!(s.sim_shots && s.sim_shots.length);
                return (
                  <ScoreSheetCell key={i}>
                    <Input
                      type="number"
                      min={0}
                      max={10}
                      disabled={readOnly || fromSim}
                      title={fromSim ? 'Tự sinh từ bia giả lập' : undefined}
                      className={numInputCls}
                      value={s.inner_tens ?? ''}
                      onChange={(e) => {
                        const v = e.target.value;
                        updateSeries(i, { inner_tens: v === '' ? null : Number(v) });
                      }}
                    />
                  </ScoreSheetCell>
                );
              })}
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
                  trial
                  label="Bắn thử"
                  shots={payload.trial.sim_shots}
                  readOnly={readOnly}
                  onChange={(sim_shots) => onChange({
                    ...payload,
                    trial: {
                      ...payload.trial,
                      sim_shots,
                      // clear legacy photo when switching to sim
                      target_image: null,
                      target_image_crop: null,
                    },
                  })}
                  onSaved={onImageSaved}
                />
              </ScoreSheetCell>
              {payload.series.map((s, i) => (
                <ScoreSheetCell key={i}>
                  <SimTargetCell
                    cell
                    templateId="APM"
                    withInnerTens
                    maxShots={10}
                    label={`Loạt ${i + 1}`}
                    shots={s.sim_shots}
                    readOnly={readOnly}
                    onChange={(sim_shots, derived) => updateSeries(i, {
                      sim_shots,
                      score: derived.score,
                      inner_tens: derived.innerTens,
                      target_image: null,
                      target_image_crop: null,
                    })}
                    onSaved={onImageSaved}
                  />
                </ScoreSheetCell>
              ))}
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
                    className="h-8 w-full max-w-[4rem] mx-auto text-center text-xs tabular-nums"
                    placeholder="phút"
                    value={scoreTimeInputValue(s.elapsed_seconds)}
                    onChange={(e) => {
                      updateSeries(i, { elapsed_seconds: parseTimeInputToSeconds(e.target.value) });
                    }}
                  />
                  <div className="mt-0.5 text-[10px] text-[var(--text-faint)]">
                    {s.elapsed_seconds != null ? formatDurationSeconds(s.elapsed_seconds) : '—'}
                  </div>
                </ScoreSheetCell>
              ))}
              <ScoreSheetComputed
                sub={computed?.last_elapsed_seconds != null
                  ? formatDurationSeconds(computed.last_elapsed_seconds as number)
                  : undefined}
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
