import { useMemo } from 'react';
import type { RfpScorePayload, RfpStringSlot } from '@shared/selection-scoring/types';
import { parseRfpConfig } from '@shared/selection-scoring/templates/rfp';
import { sumSimShotScores } from '@shared/selection-scoring/simulated-targets';
import { RfpSimTargetTabs } from '@/components/selection/RfpSimTargetTabs';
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
  payload: RfpScorePayload;
  configJson: string | null | undefined;
  computed: Record<string, unknown> | null;
  onChange: (payload: RfpScorePayload) => void;
  readOnly?: boolean;
}

/** Một loạt 5 viên — tối đa 50 điểm (cần rộng đủ hiển thị "50"). */
const STRING_MAX = 50;
const numInputCls =
  'box-border h-9 w-[4.5rem] min-w-[4.5rem] max-w-[4.5rem] shrink-0 tabular-nums text-center text-sm px-0.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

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
        onChange({ score: v === '' ? null : Number(v), sim_shots: null });
      }}
    />
  );
}

export function RfpScoreForm({ payload, configJson, computed, onChange, readOnly }: Props) {
  const config = useMemo(() => parseRfpConfig(configJson), [configJson]);
  const roundTotals = (computed?.round_totals as number[] | undefined) ?? [0, 0];

  const updateRound = (roundIdx: 0 | 1, patch: Partial<RfpScorePayload['rounds'][0]>) => {
    const rounds = payload.rounds.map((r, i) => (i === roundIdx ? { ...r, ...patch } : r)) as RfpScorePayload['rounds'];
    onChange({ ...payload, rounds });
  };

  return (
    <div className="space-y-3">
      <ScoreSheet
        title="RFP — 25m Rapid Fire Pistol"
        subtitle="7 loạt × 5 viên / đợt · chấm trên bia giả lập (Bắn thử không tính tổng)"
        footer={`Ngưỡng đạt: ${config.pass_threshold} · Tối đa chung: ${config.max_grand_total} · Xếp hạng: tổng điểm`}
      >
        <ScoreSheetTable className="min-w-[960px]">
          <ScoreSheetColGroup
            widths={[36, 64, 76, 76, 76, 76, 76, 76, 80, 64]}
          />
          <thead>
            <tr className="border-b border-[var(--border)] bg-[var(--gold)]/15 text-xs font-semibold text-[var(--text)]">
              <th className="border border-[var(--border)] px-1 py-1.5" rowSpan={2}>Đợt</th>
              <th className="border border-[var(--border)] px-1 py-1.5" rowSpan={2}>
                Bắn thử
                <div className="text-[10px] font-normal text-[var(--text-muted)]">8s · không tính</div>
              </th>
              <th className="border border-[var(--border)] px-1 py-1.5 text-center" colSpan={2}>8s</th>
              <th className="border border-[var(--border)] px-1 py-1.5 text-center" colSpan={2}>6s</th>
              <th className="border border-[var(--border)] px-1 py-1.5 text-center" colSpan={2}>4s</th>
              <th className="border border-[var(--border)] px-1 py-1.5" rowSpan={2}>Bia giả lập</th>
              <th className="border border-[var(--border)] px-1 py-1.5" rowSpan={2}>Tổng đợt</th>
              <th className="border border-[var(--border)] px-1 py-1.5" rowSpan={2}>Tổng chung</th>
            </tr>
            <tr className="border-b-2 border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[10px] font-semibold uppercase text-[var(--text-muted)]">
              {['8-L1', '8-L2', '6-L1', '6-L2', '4-L1', '4-L2'].map((label) => (
                <th key={label} className="border border-[var(--border)] px-0.5 py-1">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {([0, 1] as const).map((roundIdx) => {
              const round = payload.rounds[roundIdx];
              return (
                <ScoreSheetBodyRow key={roundIdx}>
                  <ScoreSheetRowLabel>{roundIdx + 1}</ScoreSheetRowLabel>

                  <ScoreSheetCell className="!px-1">
                    <div className="flex flex-col items-center gap-0.5">
                      <RfpScoreCell
                        slot={round.trial}
                        readOnly={readOnly}
                        onChange={(trial) => updateRound(roundIdx, { trial })}
                      />
                      {round.trial.sim_shots?.length ? (
                        <span className="text-[9px] text-[var(--text-faint)]">{round.trial.sim_shots.length}p</span>
                      ) : null}
                    </div>
                  </ScoreSheetCell>

                  <ScoreSheetCell className="!px-0.5 overflow-visible">
                    <RfpScoreCell
                      slot={round.s8.l1}
                      readOnly={readOnly}
                      onChange={(l1) => updateRound(roundIdx, { s8: { ...round.s8, l1 } })}
                    />
                  </ScoreSheetCell>
                  <ScoreSheetCell className="!px-0.5 overflow-visible">
                    <RfpScoreCell
                      slot={round.s8.l2}
                      readOnly={readOnly}
                      onChange={(l2) => updateRound(roundIdx, { s8: { ...round.s8, l2 } })}
                    />
                  </ScoreSheetCell>
                  <ScoreSheetCell className="!px-0.5 overflow-visible">
                    <RfpScoreCell
                      slot={round.s6.l1}
                      readOnly={readOnly}
                      onChange={(l1) => updateRound(roundIdx, { s6: { ...round.s6, l1 } })}
                    />
                  </ScoreSheetCell>
                  <ScoreSheetCell className="!px-0.5 overflow-visible">
                    <RfpScoreCell
                      slot={round.s6.l2}
                      readOnly={readOnly}
                      onChange={(l2) => updateRound(roundIdx, { s6: { ...round.s6, l2 } })}
                    />
                  </ScoreSheetCell>
                  <ScoreSheetCell className="!px-0.5 overflow-visible">
                    <RfpScoreCell
                      slot={round.s4.l1}
                      readOnly={readOnly}
                      onChange={(l1) => updateRound(roundIdx, { s4: { ...round.s4, l1 } })}
                    />
                  </ScoreSheetCell>
                  <ScoreSheetCell className="!px-0.5 overflow-visible">
                    <RfpScoreCell
                      slot={round.s4.l2}
                      readOnly={readOnly}
                      onChange={(l2) => updateRound(roundIdx, { s4: { ...round.s4, l2 } })}
                    />
                  </ScoreSheetCell>

                  <ScoreSheetCell>
                    <RfpSimTargetTabs
                      round={round}
                      roundLabel={`Đợt ${roundIdx + 1}`}
                      readOnly={readOnly}
                      onRoundChange={(next) => updateRound(roundIdx, next)}
                    />
                  </ScoreSheetCell>

                  <ScoreSheetComputed>{roundTotals[roundIdx]}</ScoreSheetComputed>

                  {roundIdx === 0 ? (
                    <ScoreSheetComputed highlight rowSpan={2}>
                      <div>{String(computed?.grand_total ?? '—')}</div>
                      <div className="mt-1 text-[10px] font-normal text-[var(--text-muted)]">Tổng chung</div>
                    </ScoreSheetComputed>
                  ) : null}
                </ScoreSheetBodyRow>
              );
            })}
          </tbody>
        </ScoreSheetTable>
      </ScoreSheet>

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
