// Catalog tab: list standard targets + practice face + assign target per form.
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  SIMULATED_TARGETS,
  defaultTargetForTemplate,
  type SimulatedTargetDef,
} from '@shared/selection-scoring/simulated-targets';
import {
  TEMPLATE_TARGET_IDS,
  DEFAULT_TARGET_ASSIGNMENTS,
  type TargetAssignmentMap,
} from '@shared/selection-target-assignments';
import type { SimShotMark } from '@shared/selection-scoring/types';
import { SimulatedTargetFace } from '@/components/selection/SimulatedTargetFace';
import { ipc } from '@/lib/ipc';
import { Badge, Card, cn, Select } from '@/components/ui';

const TEMPLATE_LABEL: Record<string, string> = {
  APM: 'APM · 10m hơi',
  SPP: 'SPP · Sport 25m',
  STP: 'STP · Standard 25m',
  RFP: 'RFP · Rapid 25m',
};

export function SelectionTargetsTab() {
  const [activeId, setActiveId] = useState(SIMULATED_TARGETS[0]?.id ?? '');
  const [practice, setPractice] = useState<SimShotMark[]>([]);
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ['selectionTargets', 'get'],
    queryFn: () => ipc<{ assignments: TargetAssignmentMap }>('selectionTargets:get'),
    staleTime: 30_000,
  });
  const assignments = data?.assignments ?? {};
  const active: SimulatedTargetDef | undefined = useMemo(
    () => SIMULATED_TARGETS.find((t) => t.id === activeId) ?? SIMULATED_TARGETS[0],
    [activeId],
  );

  const setAssignment = async (tpl: string, targetId: string) => {
    try {
      await ipc('selectionTargets:set', tpl, targetId);
      await qc.invalidateQueries({ queryKey: ['selectionTargets'] });
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Không lưu được gán bia');
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--text-muted)]">
        Bia chuẩn dùng khi chấm điểm (thay upload ảnh). Trong form phiếu: mở ô Bia → click phát → điểm tự điền.
      </p>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_520px]">
        <div className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Danh mục bia chuẩn ({SIMULATED_TARGETS.length})
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {SIMULATED_TARGETS.map((t) => {
              const selected = t.id === active?.id;
              return (
                <Card
                  key={t.id}
                  className={cn(
                    'cursor-pointer p-4 transition hover:border-[var(--primary)]',
                    selected && 'border-[var(--primary)] ring-1 ring-[var(--primary)]/30',
                  )}
                  onClick={() => {
                    setActiveId(t.id);
                    setPractice([]);
                  }}
                >
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold">{t.nameVi}</div>
                      <div className="text-xs text-[var(--text-muted)]">{t.code} · {t.distance_m}m</div>
                    </div>
                    <Badge color={selected ? 'gold' : 'gray'}>{t.kind.toUpperCase()}</Badge>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {t.templates.map((tpl) => (
                      <Badge key={tpl} color="blue" className="text-[10px]">
                        {TEMPLATE_LABEL[tpl] ?? tpl}
                      </Badge>
                    ))}
                  </div>
                </Card>
              );
            })}
          </div>

          <Card className="p-4">
            <h3 className="mb-1 text-sm font-semibold">Gán bia cho form điểm</h3>
            <p className="mb-3 text-xs text-[var(--text-muted)]">
              Bia gán sẽ dùng khi chấm trên form tương ứng ở mọi kỳ thi. Bia RIF50 chấm điểm thập phân (.0–.9).
            </p>
            <div className="space-y-2">
              {TEMPLATE_TARGET_IDS.map((tpl) => {
                const current = assignments[tpl] ?? DEFAULT_TARGET_ASSIGNMENTS[tpl];
                const isDefault = current === defaultTargetForTemplate(tpl).id;
                return (
                  <div key={tpl} className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{TEMPLATE_LABEL[tpl] ?? tpl}</span>
                      {isDefault ? (
                        <Badge color="gray" className="text-[10px]">mặc định</Badge>
                      ) : null}
                    </div>
                    <Select
                      value={current}
                      onChange={(e) => setAssignment(tpl, e.target.value)}
                      className="max-w-[280px]"
                    >
                      {SIMULATED_TARGETS.map((t) => (
                        <option key={t.id} value={t.id}>{t.nameVi}</option>
                      ))}
                    </Select>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>

        <Card className="h-fit p-4">
          {active ? (
            <>
              <div className="mb-3">
                <h2 className="font-semibold">{active.nameVi}</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  ISSF {active.issfSection} · {active.name} · đen {active.blackOuterMm} mm
                </p>
              </div>
              <SimulatedTargetFace
                key={active.id}
                target={active}
                shots={practice}
                onShotsChange={setPractice}
                interactive
              />
            </>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
