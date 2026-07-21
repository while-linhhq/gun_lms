import { useMemo } from 'react';
import type { ApmEventConfig, ApmScorePayload } from '@shared/selection-scoring/types';
import { parseApmConfig } from '@shared/selection-scoring/templates/apm';
import { formatDurationSeconds, formatRemainingSeconds, parseTimeInputToSeconds } from '@shared/selection-scoring/format-time';
import { TargetImageCell } from '@/components/selection/TargetImageCell';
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
        subtitle="Điểm số (Ghi theo từng loạt 10 viên)"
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
              {payload.series.map((s, i) => (
                <ScoreSheetCell key={i}>
                  <Input
                    type="number"
                    min={0}
                    max={config.max_series_score}
                    step="0.1"
                    disabled={readOnly}
                    className={numInputCls}
                    value={s.score ?? ''}
                    onChange={(e) => {
                      const v = e.target.value;
                      updateSeries(i, { score: v === '' ? null : Number(v) });
                    }}
                  />
                </ScoreSheetCell>
              ))}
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
                    className={numInputCls}
                    value={s.inner_tens ?? ''}
                    onChange={(e) => {
                      const v = e.target.value;
                      updateSeries(i, { inner_tens: v === '' ? null : Number(v) });
                    }}
                  />
                </ScoreSheetCell>
              ))}
              <ScoreSheetComputed sub="viên 10x">
                {computed?.total_inner_tens ?? '—'}
              </ScoreSheetComputed>
            </ScoreSheetBodyRow>

            <ScoreSheetBodyRow>
              <ScoreSheetRowLabel>Ảnh bia</ScoreSheetRowLabel>
              <ScoreSheetCell>
                <TargetImageCell
                  cell
                  value={payload.trial.target_image}
                  cropValue={payload.trial.target_image_crop}
                  onChange={(v) => onChange({
                    ...payload,
                    trial: {
                      ...payload.trial,
                      target_image: v,
                      target_image_crop: v && v === payload.trial.target_image ? payload.trial.target_image_crop : null,
                    },
                  })}
                  onCropChange={(v) => onChange({ ...payload, trial: { ...payload.trial, target_image_crop: v } })}
                  onImageSaved={onImageSaved}
                />
              </ScoreSheetCell>
              {payload.series.map((s, i) => (
                <ScoreSheetCell key={i}>
                  <TargetImageCell
                    cell
                    value={s.target_image}
                    cropValue={s.target_image_crop}
                    onChange={(v) => updateSeries(i, {
                      target_image: v,
                      target_image_crop: v && v === s.target_image ? s.target_image_crop : null,
                    })}
                    onCropChange={(v) => updateSeries(i, { target_image_crop: v })}
                    onImageSaved={onImageSaved}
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
