import { useMemo } from 'react';
import type { StpScorePayload } from '@shared/selection-scoring/types';
import { parseStpConfig } from '@shared/selection-scoring/templates/stp';
import {
  ScoreSheet,
  ScoreSheetTable,
  ScoreSheetRowLabel,
  ScoreSheetCell,
  ScoreSheetComputed,
  ScoreSheetBodyRow,
} from '@/components/selection/score-sheet-ui';
import { Input, Textarea } from '@/components/ui';

interface Props {
  payload: StpScorePayload;
  configJson: string | null | undefined;
  computed: Record<string, unknown> | null;
  onChange: (payload: StpScorePayload) => void;
}

const numInputCls = 'h-8 w-full max-w-[3.5rem] mx-auto tabular-nums text-center text-sm';

const PHASE_META: { key: 'phase1' | 'phase2' | 'phase3'; label: string }[] = [
  { key: 'phase1', label: 'GĐ 1: 150 giây' },
  { key: 'phase2', label: 'GĐ 2: 20 giây' },
  { key: 'phase3', label: 'GĐ 3: 10 giây' },
];

export function StpScoreForm({ payload, configJson, computed, onChange }: Props) {
  const config = useMemo(() => parseStpConfig(configJson), [configJson]);
  const passed = computed?.passed;

  const updatePhase = (
    phaseKey: 'phase1' | 'phase2' | 'phase3',
    idx: number,
    patch: Partial<StpScorePayload['phase1'][0]>,
  ) => {
    onChange({
      ...payload,
      [phaseKey]: payload[phaseKey].map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    });
  };

  return (
    <div className="space-y-3">
      <ScoreSheet
        title="STP — 25m Standard Pistol"
        subtitle="Điểm số (Ghi theo từng loạt 5 viên)"
        footer={`Tối đa ${config.max_total} · Ngưỡng đạt ${config.pass_threshold}`}
      >
        <ScoreSheetTable className="min-w-[800px]">
          <thead>
            <tr className="border-b border-[var(--border)] bg-[var(--gold)]/15 text-xs font-semibold text-[var(--text)]">
              <th className="border border-[var(--border)] px-2 py-1.5" rowSpan={2}>Loạt / Phân đoạn</th>
              <th className="border border-[var(--border)] px-2 py-1.5" rowSpan={2}>Thử<br /><span className="font-normal">(150s)</span></th>
              {PHASE_META.map((p) => (
                <th key={p.key} colSpan={4} className="border border-[var(--border)] px-2 py-1.5 text-center">
                  {p.label}
                </th>
              ))}
              <th className="border border-[var(--border)] px-2 py-1.5" rowSpan={2}>TỔNG<br /><span className="font-normal">({config.max_total})</span></th>
              <th className="border border-[var(--border)] px-2 py-1.5" rowSpan={2}>Hồng tâm<br /><span className="font-normal">(10x)</span></th>
              <th className="border border-[var(--border)] px-2 py-1.5" rowSpan={2}>Đ/K</th>
            </tr>
            <tr className="border-b-2 border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[10px] font-semibold uppercase text-[var(--text-muted)]">
              {PHASE_META.flatMap((p) =>
                [1, 2, 3, 4].map((n) => (
                  <th key={`${p.key}-${n}`} className="border border-[var(--border)] px-1 py-1">
                    L{n}
                  </th>
                )),
              )}
            </tr>
          </thead>
          <tbody>
            <ScoreSheetBodyRow>
              <ScoreSheetRowLabel>Điểm số</ScoreSheetRowLabel>
              <ScoreSheetCell>
                <Input
                  type="number"
                  min={0}
                  max={config.max_series_score}
                  className={numInputCls}
                  value={payload.trial.score ?? ''}
                  onChange={(e) => {
                    const v = e.target.value;
                    onChange({ ...payload, trial: { score: v === '' ? null : Number(v) } });
                  }}
                />
              </ScoreSheetCell>
              {PHASE_META.flatMap(({ key }) =>
                payload[key].map((s, i) => (
                  <ScoreSheetCell key={`${key}-${i}`}>
                    <Input
                      type="number"
                      min={0}
                      max={config.max_series_score}
                      className={numInputCls}
                      value={s.score ?? ''}
                      onChange={(e) => {
                        const v = e.target.value;
                        updatePhase(key, i, { score: v === '' ? null : Number(v) });
                      }}
                    />
                  </ScoreSheetCell>
                )),
              )}
              <ScoreSheetComputed highlight>{computed?.total_score ?? '—'}</ScoreSheetComputed>
              <ScoreSheetComputed>{computed?.total_inner_tens ?? '—'}</ScoreSheetComputed>
              <ScoreSheetComputed>
                <span className={passed ? 'text-[var(--ring-green)]' : 'text-[var(--ring-red)]'}>
                  {passed == null ? '—' : passed ? 'Đạt' : 'Không'}
                </span>
              </ScoreSheetComputed>
            </ScoreSheetBodyRow>

            <ScoreSheetBodyRow>
              <ScoreSheetRowLabel>10x / loạt</ScoreSheetRowLabel>
              <ScoreSheetCell><span className="text-xs text-[var(--text-faint)]">—</span></ScoreSheetCell>
              {PHASE_META.flatMap(({ key }) =>
                payload[key].map((s, i) => (
                  <ScoreSheetCell key={`${key}-x-${i}`}>
                    <Input
                      type="number"
                      min={0}
                      max={5}
                      className={numInputCls}
                      value={s.inner_tens ?? ''}
                      onChange={(e) => {
                        const v = e.target.value;
                        updatePhase(key, i, { inner_tens: v === '' ? null : Number(v) });
                      }}
                    />
                  </ScoreSheetCell>
                )),
              )}
              <ScoreSheetCell colSpan={3}><span className="text-xs text-[var(--text-faint)]">Tự tính từ các ô trên</span></ScoreSheetCell>
            </ScoreSheetBodyRow>
          </tbody>
        </ScoreSheetTable>
      </ScoreSheet>

      <p className="text-xs text-[var(--text-muted)]">Bắn thử không tính vào cột TỔNG.</p>

      <div>
        <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Ghi chú</span>
        <Textarea rows={2} value={payload.note ?? ''} onChange={(e) => onChange({ ...payload, note: e.target.value || null })} />
      </div>
    </div>
  );
}
