import { useMemo } from 'react';
import type { RfpRoundInput, RfpScorePayload, RfpStringSlot } from '@shared/selection-scoring/types';
import type { TargetAssignmentMap } from '@shared/selection-target-assignments';
import { parseRfpConfig } from '@shared/selection-scoring/templates/rfp';
import { formatDurationSeconds } from '@shared/selection-scoring/format-time';
import { sumSimShotScores, mergeSimShotsForOverview } from '@shared/selection-scoring/simulated-targets';
import { SimTargetCell } from '@/components/selection/SimTargetCell';
import { SimOverviewTargetCell } from '@/components/selection/SimOverviewTargetCell';
import {
  ScoreSheet,
  ScoreSheetTable,
  ScoreSheetColGroup,
  ScoreSheetCell,
  ScoreSheetComputed,
  ScoreSheetBodyRow,
} from '@/components/selection/score-sheet-ui';
import { Input, Textarea } from '@/components/ui';

interface Props {
  payload: RfpScorePayload;
  configJson: string | null | undefined;
  computed: Record<string, unknown> | null;
  onChange: (payload: RfpScorePayload) => void;
  readOnly?: boolean;
  simTargets?: TargetAssignmentMap | null;
  /** Chế độ cặp (PAIR): Đợt → tên người, 8s/6s/4s → Cột 1/2/3. */
  pairMode?: { memberNames: [string, string]; columnLabels?: [string, string, string] };
}

const STRING_MAX = 50;
const numInputCls =
  'box-border h-9 w-[4.5rem] min-w-[4.5rem] max-w-[4.5rem] shrink-0 tabular-nums text-center text-sm px-0.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';
const timeInputCls =
  'h-8 w-full min-w-[4.5rem] max-w-[5.5rem] mx-auto text-center text-xs tabular-nums font-mono';

type ScoredStringKey = 's8.l1' | 's8.l2' | 's6.l1' | 's6.l2' | 's4.l1' | 's4.l2';

const STRING_COLS: { key: ScoredStringKey; label: string }[] = [
  { key: 's8.l1', label: '8-L1' },
  { key: 's8.l2', label: '8-L2' },
  { key: 's6.l1', label: '6-L1' },
  { key: 's6.l2', label: '6-L2' },
  { key: 's4.l1', label: '4-L1' },
  { key: 's4.l2', label: '4-L2' },
];

function getSlot(round: RfpRoundInput, key: ScoredStringKey | 'trial'): RfpStringSlot {
  switch (key) {
    case 'trial': return round.trial;
    case 's8.l1': return round.s8.l1;
    case 's8.l2': return round.s8.l2;
    case 's6.l1': return round.s6.l1;
    case 's6.l2': return round.s6.l2;
    case 's4.l1': return round.s4.l1;
    case 's4.l2': return round.s4.l2;
  }
}

function patchRound(round: RfpRoundInput, key: ScoredStringKey | 'trial', slot: RfpStringSlot): RfpRoundInput {
  switch (key) {
    case 'trial': return { ...round, trial: slot };
    case 's8.l1': return { ...round, s8: { ...round.s8, l1: slot } };
    case 's8.l2': return { ...round, s8: { ...round.s8, l2: slot } };
    case 's6.l1': return { ...round, s6: { ...round.s6, l1: slot } };
    case 's6.l2': return { ...round, s6: { ...round.s6, l2: slot } };
    case 's4.l1': return { ...round, s4: { ...round.s4, l1: slot } };
    case 's4.l2': return { ...round, s4: { ...round.s4, l2: slot } };
  }
}

function RfpScoreCell({
  slot,
  onChange,
  readOnly,
}: {
  slot: RfpStringSlot;
  onChange: (slot: RfpStringSlot) => void;
  readOnly?: boolean;
}) {
  const fromSim = !!(slot.sim_shots?.length);
  const display = fromSim ? sumSimShotScores(slot.sim_shots) : slot.score;

  return (
    <Input
      type="number"
      min={0}
      max={STRING_MAX}
      step="0.1"
      disabled={readOnly || fromSim}
      className={numInputCls}
      value={display ?? ''}
      title={fromSim ? 'Điểm từ bia giả lập — sửa trên bia' : 'Điểm loạt 5 viên (0–50)'}
      onChange={(e) => {
        const v = e.target.value;
        onChange({ ...slot, score: v === '' ? null : Number(v), sim_shots: null });
      }}
    />
  );
}

function roundOverviewShots(round: RfpRoundInput) {
  return mergeSimShotsForOverview(
    STRING_COLS.map(({ key }) => getSlot(round, key).sim_shots),
  );
}

export function RfpScoreForm({ payload, configJson, computed, onChange, readOnly, simTargets, pairMode }: Props) {
  const config = useMemo(() => parseRfpConfig(configJson), [configJson]);
  const roundTotals = (computed?.round_totals as number[] | undefined) ?? [0, 0];
  const roundElapsed = (computed?.round_elapsed_seconds as [number | null, number | null] | undefined)
    ?? [null, null];
  const totalElapsed = computed?.total_elapsed_seconds as number | null | undefined;

  const columnLabels = pairMode?.columnLabels ?? (['8s', '6s', '4s'] as const);
  const roundHeader = pairMode ? 'Người' : 'Đợt';
  const roundTotalLabel = pairMode ? 'Tổng' : 'Tổng đợt';
  const grandLabel = pairMode ? 'Tổng cặp' : 'Tổng chung';
  const sheetTitle = pairMode ? 'PAIR — Bắn cặp song song 25m' : 'RFP — 25m Rapid Fire Pistol';
  const sheetSubtitle = pairMode
    ? 'Bắn thử (không tính) · 3 cột × 10 viên/người · bia giả lập từng cột · bia tổng quát gộp 6 cột điểm'
    : '7 loạt × 5 viên / đợt · bia giả lập từng loạt · bia tổng quát gộp 6 loạt tính điểm';
  const sheetFooter = pairMode
    ? `Ngưỡng đạt: ${config.pass_threshold} · Tối đa chung: ${config.max_grand_total} · Xếp hạng: tổng điểm từng người`
    : `Ngưỡng đạt: ${config.pass_threshold} · Tối đa chung: ${config.max_grand_total} · Xếp hạng: tổng điểm`;

  const updateRound = (roundIdx: 0 | 1, patch: Partial<RfpRoundInput>) => {
    const rounds = payload.rounds.map((r, i) => (i === roundIdx ? { ...r, ...patch } : r)) as RfpScorePayload['rounds'];
    onChange({ ...payload, rounds });
  };

  const patchSlot = (roundIdx: 0 | 1, key: ScoredStringKey | 'trial', slot: RfpStringSlot) => {
    updateRound(roundIdx, patchRound(payload.rounds[roundIdx], key, slot));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-4 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-3 text-sm">
        <div>
          <span className="text-xs text-[var(--text-muted)]">Tổng chung</span>
          <div className="text-xl font-bold tabular-nums text-[var(--accent)]">{String(computed?.grand_total ?? '—')}</div>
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

      <ScoreSheet
        title={sheetTitle}
        subtitle={sheetSubtitle}
        footer={sheetFooter}
      >
        <ScoreSheetTable className="min-w-[960px]">
          <ScoreSheetColGroup
            widths={[36, 64, 76, 76, 76, 76, 76, 76, 76, 80, 64]}
          />
          <thead>
            <tr className="border-b border-[var(--border)] bg-[var(--gold)]/15 text-xs font-semibold text-[var(--text)]">
              <th className="border border-[var(--border)] px-1 py-1.5" rowSpan={2}>{roundHeader}</th>
              <th className="border border-[var(--border)] px-1 py-1.5" rowSpan={2}>
                Bắn thử
                <div className="text-[10px] font-normal text-[var(--text-muted)]">8s · không tính</div>
              </th>
              <th className="border border-[var(--border)] px-1 py-1.5 text-center" colSpan={2}>{columnLabels[0]}</th>
              <th className="border border-[var(--border)] px-1 py-1.5 text-center" colSpan={2}>{columnLabels[1]}</th>
              <th className="border border-[var(--border)] px-1 py-1.5 text-center" colSpan={2}>{columnLabels[2]}</th>
              <th className="border border-[var(--border)] px-1 py-1.5" rowSpan={2}>
                Bia
                <div className="text-[10px] font-normal text-[var(--text-muted)]">tổng quát</div>
              </th>
              <th className="border border-[var(--border)] px-1 py-1.5" rowSpan={2}>{roundTotalLabel}</th>
              <th className="border border-[var(--border)] px-1 py-1.5" rowSpan={2}>{grandLabel}</th>
            </tr>
            <tr className="border-b-2 border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[10px] font-semibold uppercase text-[var(--text-muted)]">
              {STRING_COLS.map(({ key, label }) => (
                <th key={key} className="border border-[var(--border)] px-0.5 py-1">{pairMode ? label.split('-')[1] : label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {([0, 1] as const).flatMap((roundIdx) => {
              const round = payload.rounds[roundIdx];
              const overview = roundOverviewShots(round);

              return [
                <ScoreSheetBodyRow key={`${roundIdx}-score`}>
                  <td
                    rowSpan={3}
                    className="border border-[var(--border)] bg-[var(--bg-subtle)]/80 px-2 py-1.5 text-center text-xs font-semibold text-[var(--text-muted)] align-middle"
                  >
                    {pairMode ? pairMode.memberNames[roundIdx] : roundIdx + 1}
                  </td>

                  <ScoreSheetCell className="!px-1">
                    <RfpScoreCell
                      slot={round.trial}
                      readOnly={readOnly}
                      onChange={(trial) => patchSlot(roundIdx, 'trial', trial)}
                    />
                  </ScoreSheetCell>

                  {STRING_COLS.map(({ key }) => (
                    <ScoreSheetCell key={key} className="!px-0.5 overflow-visible">
                      <RfpScoreCell
                        slot={getSlot(round, key)}
                        readOnly={readOnly}
                        onChange={(slot) => patchSlot(roundIdx, key, slot)}
                      />
                    </ScoreSheetCell>
                  ))}

                  <ScoreSheetCell><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>
                  <ScoreSheetComputed>{roundTotals[roundIdx]}</ScoreSheetComputed>

                  {roundIdx === 0 ? (
                    <ScoreSheetComputed highlight rowSpan={6}>
                      <div>{String(computed?.grand_total ?? '—')}</div>
                      <div className="mt-1 text-[10px] font-normal text-[var(--text-muted)]">{grandLabel}</div>
                      {totalElapsed != null && (
                        <div className="mt-2 text-sm font-semibold tabular-nums">
                          {formatDurationSeconds(totalElapsed)}
                          <div className="text-[10px] font-normal text-[var(--text-muted)]">Tổng thời gian</div>
                        </div>
                      )}
                    </ScoreSheetComputed>
                  ) : null}
                </ScoreSheetBodyRow>,

                <ScoreSheetBodyRow key={`${roundIdx}-bia`}>
                  <ScoreSheetCell className="!px-1">
                    <SimTargetCell
                      cell
                      templateId={pairMode ? 'PAIR' : 'RFP'}
                      simTargets={simTargets}
                      trial
                      maxShots={5}
                      label="Bắn thử"
                      shots={round.trial.sim_shots}
                      readOnly={readOnly}
                      onChange={(sim_shots, derived) => patchSlot(roundIdx, 'trial', {
                        ...round.trial,
                        sim_shots,
                        score: derived.score ?? round.trial.score,
                      })}
                    />
                  </ScoreSheetCell>

                  {STRING_COLS.map(({ key, label }) => (
                    <ScoreSheetCell key={key} className="!px-1">
                      <SimTargetCell
                        cell
                        templateId={pairMode ? 'PAIR' : 'RFP'}
                        simTargets={simTargets}
                        maxShots={5}
                        label={label}
                        shots={getSlot(round, key).sim_shots}
                        readOnly={readOnly}
                        onChange={(sim_shots, derived) => patchSlot(roundIdx, key, {
                          ...getSlot(round, key),
                          sim_shots,
                          score: derived.score,
                        })}
                      />
                    </ScoreSheetCell>
                  ))}

                  <ScoreSheetCell className="!px-1">
                    <SimOverviewTargetCell templateId={pairMode ? 'PAIR' : 'RFP'} simTargets={simTargets} shots={overview} />
                  </ScoreSheetCell>
                  <ScoreSheetCell><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>
                </ScoreSheetBodyRow>,

                <ScoreSheetBodyRow key={`${roundIdx}-time`}>
                  <ScoreSheetCell className="!px-1">
                    <div className="px-1 text-xs font-medium text-[var(--text-muted)]">Tự do</div>
                  </ScoreSheetCell>

                  {STRING_COLS.map(({ key }) => (
                    <ScoreSheetCell key={key} className="!px-0.5">
                      <Input
                        disabled={readOnly}
                        className={timeInputCls}
                        placeholder="211/744"
                        title="211 = viên 1 · 744 = viên 5 (cộng dồn vào cột tổng đợt)"
                        value={getSlot(round, key).shot_times ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          patchSlot(roundIdx, key, {
                            ...getSlot(round, key),
                            shot_times: raw || null,
                            elapsed_seconds: null,
                          });
                        }}
                      />
                    </ScoreSheetCell>
                  ))}

                  <ScoreSheetCell><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>
                  <ScoreSheetComputed sub={pairMode ? 'tổng' : 'tổng đợt'}>
                    {roundElapsed[roundIdx] != null ? formatDurationSeconds(roundElapsed[roundIdx]) : '—'}
                  </ScoreSheetComputed>
                </ScoreSheetBodyRow>,
              ];
            })}
          </tbody>
        </ScoreSheetTable>
      </ScoreSheet>

      <p className="text-xs text-[var(--text-muted)]">
        {pairMode ? 'Bắn thử không tính vào tổng và bia tổng quát.' : 'Bắn thử không tính vào tổng đợt và bia tổng quát.'}
      </p>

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
