import { useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { SppScorePayload, SppTrialInput } from '@shared/selection-scoring/types';
import type { TargetAssignmentMap } from '@shared/selection-target-assignments';
import {
  parseSppConfig,
  sppTrialMaxScore,
  sppTrialMaxShots,
  SPP_SHOTS_PER_SERIES,
} from '@shared/selection-scoring/templates/spp';
import { formatDurationSeconds } from '@shared/selection-scoring/format-time';
import {
  mergeSimShotsForOverview,
  sumSimShotScores,
} from '@shared/selection-scoring/simulated-targets';
import {
  DEFAULT_TARGET_ASSIGNMENTS,
  displayNameForTarget,
  sppStageAssignmentKey,
} from '@shared/selection-target-assignments';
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
import { Input, Select, Textarea } from '@/components/ui';
import { ipc } from '@/lib/ipc';
import { invalidateEntityDomain } from '@/lib/query-invalidation';
import {
  usePickerTargets,
  useSimTargetAssignment,
  useTargetDisplayNames,
} from '@/lib/sim-target-assignment';

interface Props {
  payload: SppScorePayload;
  configJson: string | null | undefined;
  computed: Record<string, unknown> | null;
  onChange: (payload: SppScorePayload) => void;
  readOnly?: boolean;
  simTargets?: TargetAssignmentMap | null;
  contentId?: number | null;
}

const numInputCls = 'h-8 w-full max-w-[4.5rem] mx-auto tabular-nums text-center text-sm';

function SppStageTargetPicker({
  stageIdx,
  readOnly,
  simTargets,
  contentId,
}: {
  stageIdx: 0 | 1;
  readOnly?: boolean;
  simTargets?: TargetAssignmentMap | null;
  contentId?: number | null;
}) {
  const qc = useQueryClient();
  const assigned = useSimTargetAssignment('SPP', stageIdx, simTargets);
  const displayNames = useTargetDisplayNames();
  const pickerTargets = usePickerTargets(assigned.id);
  const key = sppStageAssignmentKey(stageIdx);

  const onPick = async (targetId: string) => {
    if (!contentId) {
      alert('Chưa xác định nội dung — không lưu được bia');
      return;
    }
    try {
      await ipc('selectionContents:setTarget', contentId, key, targetId);
      await invalidateEntityDomain(qc, 'selectionContents');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Không lưu được gán bia');
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-[var(--text-muted)]">Bia stage:</span>
      <Select
        value={assigned.id}
        disabled={readOnly || !contentId}
        onChange={(e) => void onPick(e.target.value)}
        className="h-8 max-w-[260px] py-1 text-xs"
        title="Chọn bia cho stage này (tùy chọn trong danh mục)"
      >
        {pickerTargets.map((t) => (
          <option key={t.id} value={t.id}>
            {displayNameForTarget(t, displayNames)}
          </option>
        ))}
      </Select>
      {assigned.id === DEFAULT_TARGET_ASSIGNMENTS[key] ? (
        <span className="text-[10px] text-[var(--text-faint)]">mặc định</span>
      ) : null}
    </div>
  );
}

function SppStageTable({
  stageLabel,
  stageIdx,
  trial,
  series,
  stageTotal,
  stageElapsed,
  maxSeriesScore,
  seriesPerStage,
  onUpdateSeries,
  onUpdateTrial,
  readOnly,
  simTargets,
  contentId,
}: {
  stageLabel: string;
  stageIdx: 0 | 1;
  trial: SppTrialInput;
  series: SppScorePayload['stages'][0]['series'];
  stageTotal: number;
  stageElapsed: number | null;
  maxSeriesScore: number;
  seriesPerStage: number;
  onUpdateSeries: (seriesIdx: number, patch: Partial<SppScorePayload['stages'][0]['series'][0]>) => void;
  onUpdateTrial: (patch: Partial<SppTrialInput>) => void;
  readOnly?: boolean;
  simTargets?: TargetAssignmentMap | null;
  contentId?: number | null;
}) {
  const overviewShots = useMemo(
    () => mergeSimShotsForOverview(series.map((s) => s.sim_shots)),
    [series],
  );
  const trialMaxShots = sppTrialMaxShots(seriesPerStage);
  const trialMaxScore = sppTrialMaxScore(seriesPerStage, maxSeriesScore);
  const trialFromSim = !!(trial.sim_shots && trial.sim_shots.length);
  const stageTarget = useSimTargetAssignment('SPP', stageIdx, simTargets);

  return (
    <ScoreSheet
      title={`SPP — ${stageLabel}`}
      subtitle={`5 viên/loạt · ${seriesPerStage} loạt · bắn thử ${trialMaxShots} phát (không cộng tổng) · ${stageTarget.code}`}
      footer="Bắn thử không tính vào tổng stage và bia tổng quát."
      toolbar={<SppStageTargetPicker stageIdx={stageIdx} readOnly={readOnly} simTargets={simTargets} contentId={contentId} />}
    >
      <ScoreSheetTable>
        <ScoreSheetHead>
          <ScoreSheetHeadCell className="text-left w-24" />
          <ScoreSheetHeadCell>
            Bắn thử
            <div className="text-[10px] font-normal normal-case text-[var(--text-faint)]">
              {trialMaxShots}p
            </div>
          </ScoreSheetHeadCell>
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
            <ScoreSheetCell>
              <Input
                type="number"
                min={0}
                max={trialMaxScore}
                disabled={readOnly || trialFromSim}
                title={trialFromSim ? 'Tự sinh từ bia giả lập' : undefined}
                className={numInputCls}
                value={trial.score ?? ''}
                onChange={(e) => {
                  const v = e.target.value;
                  onUpdateTrial({ score: v === '' ? null : Number(v) });
                }}
              />
            </ScoreSheetCell>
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
                      onUpdateSeries(i, { score: v === '' ? null : Number(v) });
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
            <ScoreSheetCell>
              <SimTargetCell
                cell
                templateId="SPP"
                stage={stageIdx}
                simTargets={simTargets}
                trial
                maxShots={trialMaxShots}
                label={`S${stageIdx + 1} · Thử`}
                shots={trial.sim_shots}
                readOnly={readOnly}
                onChange={(sim_shots) => onUpdateTrial({
                  sim_shots,
                  score: sumSimShotScores(sim_shots),
                })}
              />
            </ScoreSheetCell>
            {series.map((s, i) => (
              <ScoreSheetCell key={i}>
                <SimTargetCell
                  cell
                  templateId="SPP"
                  stage={stageIdx}
                  simTargets={simTargets}
                  maxShots={SPP_SHOTS_PER_SERIES}
                  label={`S${stageIdx + 1} · L${i + 1}`}
                  shots={s.sim_shots}
                  readOnly={readOnly}
                  onChange={(sim_shots, derived) => onUpdateSeries(i, {
                    sim_shots,
                    score: derived.score,
                    target_image: null,
                    target_image_crop: null,
                  })}
                />
              </ScoreSheetCell>
            ))}
            <ScoreSheetCell rowSpan={2} className="align-middle">
              <SimOverviewTargetCell templateId="SPP" stage={stageIdx} simTargets={simTargets} shots={overviewShots} />
            </ScoreSheetCell>
            <ScoreSheetCell><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>
          </ScoreSheetBodyRow>

          <ScoreSheetBodyRow>
            <ScoreSheetRowLabel>Thời gian</ScoreSheetRowLabel>
            <ScoreSheetCell>
              <div className="text-xs font-medium text-[var(--text-muted)]">Tự do</div>
            </ScoreSheetCell>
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
                    onUpdateSeries(i, { shot_times: raw || null, elapsed_seconds: null });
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

export function SppScoreForm({ payload, configJson, computed, onChange, readOnly, simTargets, contentId }: Props) {
  const config = useMemo(() => parseSppConfig(configJson), [configJson]);
  const stageTotals = (computed?.stage_totals as number[] | undefined) ?? [0, 0];
  const stageElapsed = (computed?.stage_elapsed_seconds as [number | null, number | null] | undefined)
    ?? [null, null];
  const totalElapsed = computed?.total_elapsed_seconds as number | null | undefined;

  const updateSeries = (stageIdx: 0 | 1, seriesIdx: number, patch: Partial<SppScorePayload['stages'][0]['series'][0]>) => {
    const stages = payload.stages.map((st, si) => {
      if (si !== stageIdx) return st;
      return {
        trial: st.trial ?? { score: null, sim_shots: null },
        series: st.series.map((s, i) => (i === seriesIdx ? { ...s, ...patch } : s)),
      };
    }) as SppScorePayload['stages'];
    onChange({ ...payload, stages });
  };

  const updateTrial = (stageIdx: 0 | 1, patch: Partial<SppTrialInput>) => {
    const stages = payload.stages.map((st, si) => {
      if (si !== stageIdx) return st;
      return {
        trial: { ...(st.trial ?? { score: null, sim_shots: null }), ...patch },
        series: st.series,
      };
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
          trial={payload.stages[stageIdx].trial ?? { score: null, sim_shots: null }}
          series={payload.stages[stageIdx].series}
          stageTotal={stageTotals[stageIdx]}
          stageElapsed={stageElapsed[stageIdx]}
          maxSeriesScore={config.max_series_score}
          seriesPerStage={config.series_per_stage}
          onUpdateSeries={(i, patch) => updateSeries(stageIdx, i, patch)}
          onUpdateTrial={(patch) => updateTrial(stageIdx, patch)}
          readOnly={readOnly}
          simTargets={simTargets}
          contentId={contentId}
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
