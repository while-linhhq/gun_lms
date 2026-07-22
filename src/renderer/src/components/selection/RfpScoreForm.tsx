import { useMemo } from 'react';
import type { RfpScorePayload, RfpPhasePair } from '@shared/selection-scoring/types';
import { parseRfpConfig } from '@shared/selection-scoring/templates/rfp';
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
} from '@/components/selection/score-sheet-ui';
import { Input, Textarea } from '@/components/ui';

interface Props {
  payload: RfpScorePayload;
  configJson: string | null | undefined;
  computed: Record<string, unknown> | null;
  onChange: (payload: RfpScorePayload) => void;
  onImageSaved?: () => void;
  readOnly?: boolean;
}

const numInputCls = 'h-8 w-full max-w-[3.25rem] tabular-nums text-center text-sm';

function PhasePairCell({
  pair,
  onChange,
  disabled,
}: {
  pair: RfpPhasePair;
  onChange: (side: 'l1' | 'l2', val: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-center gap-1">
      <Input
        type="number"
        disabled={disabled}
        className={numInputCls}
        value={pair.l1 ?? ''}
        onChange={(e) => onChange('l1', e.target.value)}
      />
      <span className="text-[var(--text-faint)]">/</span>
      <Input
        type="number"
        disabled={disabled}
        className={numInputCls}
        value={pair.l2 ?? ''}
        onChange={(e) => onChange('l2', e.target.value)}
      />
    </div>
  );
}

export function RfpScoreForm({ payload, configJson, computed, onChange, onImageSaved, readOnly }: Props) {
  const config = useMemo(() => parseRfpConfig(configJson), [configJson]);
  const roundTotals = (computed?.round_totals as number[] | undefined) ?? [0, 0];

  const updateRound = (roundIdx: 0 | 1, patch: Partial<RfpScorePayload['rounds'][0]>) => {
    const rounds = payload.rounds.map((r, i) => (i === roundIdx ? { ...r, ...patch } : r)) as RfpScorePayload['rounds'];
    onChange({ ...payload, rounds });
  };

  const updatePair = (roundIdx: 0 | 1, phase: 's8' | 's6' | 's4', side: 'l1' | 'l2', val: string) => {
    const round = payload.rounds[roundIdx];
    const pair: RfpPhasePair = { ...round[phase], [side]: val === '' ? null : Number(val) };
    updateRound(roundIdx, { [phase]: pair });
  };

  return (
    <div className="space-y-3">
      <ScoreSheet
        title="RFP — 25m Rapid Fire Pistol Men"
        subtitle="Điểm số (Ghi theo từng loạt 5 viên) · bia giả lập ghi phát chạm"
        footer={`Ngưỡng đạt: ${config.pass_threshold} · Tối đa chung: ${config.max_grand_total}`}
      >
        <ScoreSheetTable className="min-w-[720px]">
          <ScoreSheetHead>
            <ScoreSheetHeadCell>Đợt</ScoreSheetHeadCell>
            <ScoreSheetHeadCell>Thử</ScoreSheetHeadCell>
            <ScoreSheetHeadCell>
              8s
              <div className="text-[10px] font-normal normal-case">L1 / L2</div>
            </ScoreSheetHeadCell>
            <ScoreSheetHeadCell>
              6s
              <div className="text-[10px] font-normal normal-case">L1 / L2</div>
            </ScoreSheetHeadCell>
            <ScoreSheetHeadCell>
              4s
              <div className="text-[10px] font-normal normal-case">L1 / L2</div>
            </ScoreSheetHeadCell>
            <ScoreSheetHeadCell>Bia giả lập</ScoreSheetHeadCell>
            <ScoreSheetHeadCell>Tổng đợt</ScoreSheetHeadCell>
            <ScoreSheetHeadCell>Tổng chung</ScoreSheetHeadCell>
          </ScoreSheetHead>
          <tbody>
            {([0, 1] as const).map((roundIdx) => (
              <ScoreSheetBodyRow key={roundIdx}>
                <ScoreSheetRowLabel>{roundIdx + 1}</ScoreSheetRowLabel>
                <ScoreSheetCell>
                  <Input
                    type="number"
                    disabled={readOnly}
                    className="h-8 w-full max-w-[4rem] mx-auto tabular-nums text-center text-sm"
                    value={payload.rounds[roundIdx].trial.score ?? ''}
                    onChange={(e) => {
                      const v = e.target.value;
                      updateRound(roundIdx, { trial: { score: v === '' ? null : Number(v) } });
                    }}
                  />
                </ScoreSheetCell>
                <ScoreSheetCell>
                  <PhasePairCell
                    pair={payload.rounds[roundIdx].s8}
                    disabled={readOnly}
                    onChange={(side, val) => updatePair(roundIdx, 's8', side, val)}
                  />
                </ScoreSheetCell>
                <ScoreSheetCell>
                  <PhasePairCell
                    pair={payload.rounds[roundIdx].s6}
                    disabled={readOnly}
                    onChange={(side, val) => updatePair(roundIdx, 's6', side, val)}
                  />
                </ScoreSheetCell>
                <ScoreSheetCell>
                  <PhasePairCell
                    pair={payload.rounds[roundIdx].s4}
                    disabled={readOnly}
                    onChange={(side, val) => updatePair(roundIdx, 's4', side, val)}
                  />
                </ScoreSheetCell>
                <ScoreSheetCell>
                  <SimTargetCell
                    cell
                    templateId="RFP"
                    trial
                    label={`Đợt ${roundIdx + 1}`}
                    shots={payload.rounds[roundIdx].sim_shots}
                    readOnly={readOnly}
                    onChange={(sim_shots) => updateRound(roundIdx, {
                      sim_shots,
                      target_image: null,
                      target_image_crop: null,
                    })}
                    onSaved={onImageSaved}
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
            ))}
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
