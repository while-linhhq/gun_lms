import { useMemo } from 'react';
import type { SppScorePayload } from '@shared/selection-scoring/types';
import { parseSppConfig } from '@shared/selection-scoring/templates/spp';
import { formatDurationSeconds } from '@shared/selection-scoring/format-time';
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

interface Props {
  payload: SppScorePayload;
  configJson: string | null | undefined;
  computed: Record<string, unknown> | null;
  onChange: (payload: SppScorePayload) => void;
  readOnly?: boolean;
}

const numInputCls = 'h-8 w-full max-w-[4.5rem] mx-auto tabular-nums text-center text-sm';

function SppStageTable({
  stageLabel,
  stageIdx,
  series,
  stageTotal,
  stageElapsed,
  maxSeriesScore,
  onUpdate,
  readOnly,
}: {
  stageLabel: string;
  stageIdx: 0 | 1;
  series: SppScorePayload['stages'][0]['series'];
  stageTotal: number;
  stageElapsed: number | null;
  maxSeriesScore: number;
  onUpdate: (seriesIdx: number, patch: Partial<SppScorePayload['stages'][0]['series'][0]>) => void;
  readOnly?: boolean;
}) {
  const overviewShots = useMemo(
    () => mergeSimShotsForOverview(series.map((s) => s.sim_shots)),
    [series],
  );

  return (
    <ScoreSheet title={`SPP — ${stageLabel}`} subtitle="25m Sport Pistol · 5 viên/loạt · bia giả lập từng loạt">
      <ScoreSheetTable>
        <ScoreSheetHead>
          <ScoreSheetHeadCell className="text-left w-24" />
          {series.map((_, i) => (
            <ScoreSheetHeadCell key={i}>Loạt {i + 1}</ScoreSheetHeadCell>
          ))}
          <ScoreSheetHeadCell>
            Bia
            <div className="text-[10px] font-normal normal-case text-[var(--text-faint)]">tổng quát</div>
          </ScoreSheetHeadCell>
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
            <ScoreSheetCell><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>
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
                />
              </ScoreSheetCell>
            ))}
            <ScoreSheetCell rowSpan={2} className="align-middle">
              <SimOverviewTargetCell templateId="SPP" shots={overviewShots} />
            </ScoreSheetCell>
            <ScoreSheetCell><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>
          </ScoreSheetBodyRow>

          <ScoreSheetBodyRow>
            <ScoreSheetRowLabel>Thời gian</ScoreSheetRowLabel>
            {series.map((s, i) => (
              <ScoreSheetCell key={i}>
                <Input
                  disabled={readOnly}
                  className="h-8 w-full min-w-[4.5rem] max-w-[5.5rem] mx-auto text-center text-xs tabular-nums font-mono"
                  placeholder="211/744"
                  title="211 = viên 1 · 744 = viên 5 (cộng dồn vào cột tổng)"
                  value={s.shot_times ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    onUpdate(i, { shot_times: raw || null, elapsed_seconds: null });
                  }}
                />
              </ScoreSheetCell>
            ))}
            <ScoreSheetComputed sub="tổng stage">
              {stageElapsed != null ? formatDurationSeconds(stageElapsed) : '—'}
            </ScoreSheetComputed>
          </ScoreSheetBodyRow>
        </tbody>
      </ScoreSheetTable>
    </ScoreSheet>
  );
}

export function SppScoreForm({ payload, configJson, computed, onChange, readOnly }: Props) {
  const config = useMemo(() => parseSppConfig(configJson), [configJson]);
  const stageTotals = (computed?.stage_totals as number[] | undefined) ?? [0, 0];
  const stageElapsed = (computed?.stage_elapsed_seconds as [number | null, number | null] | undefined)
    ?? [null, null];
  const totalElapsed = computed?.total_elapsed_seconds as number | null | undefined;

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
          <span className="text-xs text-[var(--text-muted)]">Tổng thời gian</span>
          <div className="text-xl font-bold tabular-nums">
            {totalElapsed != null ? formatDurationSeconds(totalElapsed) : '—'}
          </div>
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
          stageElapsed={stageElapsed[stageIdx]}
          maxSeriesScore={config.max_series_score}
          onUpdate={(i, patch) => updateSeries(stageIdx, i, patch)}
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
