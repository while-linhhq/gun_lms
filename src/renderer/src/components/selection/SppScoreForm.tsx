import { useMemo } from 'react';
import type { SppScorePayload } from '@shared/selection-scoring/types';
import { parseSppConfig } from '@shared/selection-scoring/templates/spp';
import { formatDurationSeconds, parseTimeInputToSeconds } from '@shared/selection-scoring/format-time';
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

interface Props {
  payload: SppScorePayload;
  configJson: string | null | undefined;
  computed: Record<string, unknown> | null;
  onChange: (payload: SppScorePayload) => void;
  onImageSaved?: () => void;
}

const numInputCls = 'h-8 w-full max-w-[4.5rem] mx-auto tabular-nums text-center text-sm';

function SppStageTable({
  stageLabel,
  series,
  stageTotal,
  maxSeriesScore,
  onUpdate,
  onImageSaved,
}: {
  stageLabel: string;
  series: SppScorePayload['stages'][0]['series'];
  stageTotal: number;
  maxSeriesScore: number;
  onUpdate: (seriesIdx: number, patch: Partial<SppScorePayload['stages'][0]['series'][0]>) => void;
  onImageSaved?: () => void;
}) {
  return (
    <ScoreSheet title={`SPP — ${stageLabel}`} subtitle="25m Sport Pistol">
      <ScoreSheetTable>
        <ScoreSheetHead>
          <ScoreSheetHeadCell className="text-left w-24" />
          {series.map((_, i) => (
            <ScoreSheetHeadCell key={i}>Loạt {i + 1}</ScoreSheetHeadCell>
          ))}
          <ScoreSheetHeadCell>Tổng stage</ScoreSheetHeadCell>
        </ScoreSheetHead>
        <tbody>
          <ScoreSheetBodyRow>
            <ScoreSheetRowLabel>Điểm</ScoreSheetRowLabel>
            {series.map((s, i) => (
              <ScoreSheetCell key={i}>
                <Input
                  type="number"
                  min={0}
                  max={maxSeriesScore}
                  className={numInputCls}
                  value={s.score ?? ''}
                  onChange={(e) => {
                    const v = e.target.value;
                    onUpdate(i, { score: v === '' ? null : Number(v) });
                  }}
                />
              </ScoreSheetCell>
            ))}
            <ScoreSheetComputed highlight>{stageTotal}</ScoreSheetComputed>
          </ScoreSheetBodyRow>

          <ScoreSheetBodyRow>
            <ScoreSheetRowLabel>Bia</ScoreSheetRowLabel>
            {series.map((s, i) => (
              <ScoreSheetCell key={i}>
                <TargetImageCell
                  cell
                  value={s.target_image}
                  cropValue={s.target_image_crop}
                  onChange={(v) => onUpdate(i, {
                    target_image: v,
                    target_image_crop: v && v === s.target_image ? s.target_image_crop : null,
                  })}
                  onCropChange={(v) => onUpdate(i, { target_image_crop: v })}
                  onImageSaved={onImageSaved}
                />
              </ScoreSheetCell>
            ))}
            <ScoreSheetCell><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>
          </ScoreSheetBodyRow>

          <ScoreSheetBodyRow>
            <ScoreSheetRowLabel>Thời gian</ScoreSheetRowLabel>
            {series.map((s, i) => (
              <ScoreSheetCell key={i}>
                <Input
                  className="h-8 w-full max-w-[4rem] mx-auto text-center text-xs tabular-nums"
                  placeholder="phút"
                  value={scoreTimeInputValue(s.elapsed_seconds)}
                  onChange={(e) => onUpdate(i, { elapsed_seconds: parseTimeInputToSeconds(e.target.value) })}
                />
                <div className="mt-0.5 text-[10px] text-[var(--text-faint)]">
                  {s.elapsed_seconds != null ? formatDurationSeconds(s.elapsed_seconds) : '—'}
                </div>
              </ScoreSheetCell>
            ))}
            <ScoreSheetCell><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>
          </ScoreSheetBodyRow>
        </tbody>
      </ScoreSheetTable>
    </ScoreSheet>
  );
}

export function SppScoreForm({ payload, configJson, computed, onChange, onImageSaved }: Props) {
  const config = useMemo(() => parseSppConfig(configJson), [configJson]);
  const stageTotals = (computed?.stage_totals as number[] | undefined) ?? [0, 0];

  const updateSeries = (stageIdx: 0 | 1, seriesIdx: number, patch: Partial<SppScorePayload['stages'][0]['series'][0]>) => {
    const stages = payload.stages.map((st, si) => {
      if (si !== stageIdx) return st;
      return { series: st.series.map((s, i) => (i === seriesIdx ? { ...s, ...patch } : s)) };
    }) as SppScorePayload['stages'];
    onChange({ ...payload, stages });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-4 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-3 text-sm">
        <div>
          <span className="text-xs text-[var(--text-muted)]">Tổng điểm</span>
          <div className="text-xl font-bold tabular-nums text-[var(--accent)]">{String(computed?.total_score ?? '—')}</div>
        </div>
        <div>
          <span className="text-xs text-[var(--text-muted)]">Ngưỡng đạt</span>
          <div className="text-xl font-bold tabular-nums">{config.pass_threshold}</div>
        </div>
      </div>

      {([0, 1] as const).map((stageIdx) => (
        <SppStageTable
          key={stageIdx}
          stageLabel={`Stage ${stageIdx + 1}`}
          series={payload.stages[stageIdx].series}
          stageTotal={stageTotals[stageIdx]}
          maxSeriesScore={config.max_series_score}
          onUpdate={(i, patch) => updateSeries(stageIdx, i, patch)}
          onImageSaved={onImageSaved}
        />
      ))}

      <div>
        <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Ghi chú</span>
        <Textarea rows={2} value={payload.note ?? ''} onChange={(e) => onChange({ ...payload, note: e.target.value || null })} />
      </div>
    </div>
  );
}
