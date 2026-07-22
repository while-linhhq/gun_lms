import { useMemo } from 'react';
import type { SppScorePayload } from '@shared/selection-scoring/types';
import { parseSppConfig } from '@shared/selection-scoring/templates/spp';
import { formatDurationSeconds, parseTimeInputToSeconds } from '@shared/selection-scoring/format-time';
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

interface Props {
  payload: SppScorePayload;
  configJson: string | null | undefined;
  computed: Record<string, unknown> | null;
  onChange: (payload: SppScorePayload) => void;
  onImageSaved?: () => void;
  readOnly?: boolean;
}

const numInputCls = 'h-8 w-full max-w-[4.5rem] mx-auto tabular-nums text-center text-sm';

function SppStageTable({
  stageLabel,
  stageIdx,
  series,
  stageTotal,
  maxSeriesScore,
  onUpdate,
  onImageSaved,
  readOnly,
}: {
  stageLabel: string;
  stageIdx: 0 | 1;
  series: SppScorePayload['stages'][0]['series'];
  stageTotal: number;
  maxSeriesScore: number;
  onUpdate: (seriesIdx: number, patch: Partial<SppScorePayload['stages'][0]['series'][0]>) => void;
  onImageSaved?: () => void;
  readOnly?: boolean;
}) {
  return (
    <ScoreSheet title={`SPP — ${stageLabel}`} subtitle="25m Sport Pistol · chấm trên bia giả lập">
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
            {series.map((s, i) => {
              const fromSim = !!(s.sim_shots && s.sim_shots.length);
              return (
                <ScoreSheetCell key={i}>
                  <Input
                    type="number"
                    min={0}
                    max={maxSeriesScore}
                    disabled={readOnly || fromSim}
                    title={fromSim ? 'Tự sinh từ bia giả lập' : undefined}
                    className={numInputCls}
                    value={s.score ?? ''}
                    onChange={(e) => {
                      const v = e.target.value;
                      onUpdate(i, { score: v === '' ? null : Number(v) });
                    }}
                  />
                </ScoreSheetCell>
              );
            })}
            <ScoreSheetComputed highlight>{stageTotal}</ScoreSheetComputed>
          </ScoreSheetBodyRow>

          <ScoreSheetBodyRow>
            <ScoreSheetRowLabel>Bia giả lập</ScoreSheetRowLabel>
            {series.map((s, i) => (
              <ScoreSheetCell key={i}>
                <SimTargetCell
                  cell
                  templateId="SPP"
                  maxShots={5}
                  label={`S${stageIdx + 1} · L${i + 1}`}
                  shots={s.sim_shots}
                  readOnly={readOnly}
                  onChange={(sim_shots, derived) => onUpdate(i, {
                    sim_shots,
                    score: derived.score,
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
            {series.map((s, i) => (
              <ScoreSheetCell key={i}>
                <Input
                  disabled={readOnly}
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

export function SppScoreForm({ payload, configJson, computed, onChange, onImageSaved, readOnly }: Props) {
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
          stageIdx={stageIdx}
          stageLabel={`Stage ${stageIdx + 1}`}
          series={payload.stages[stageIdx].series}
          stageTotal={stageTotals[stageIdx]}
          maxSeriesScore={config.max_series_score}
          onUpdate={(i, patch) => updateSeries(stageIdx, i, patch)}
          onImageSaved={onImageSaved}
          readOnly={readOnly}
        />
      ))}

      <div>
        <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Ghi chú</span>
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
