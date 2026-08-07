// Catalog tab: list standard targets + practice face.
import { useMemo, useState } from 'react';
import {
  SIMULATED_TARGETS,
  type SimulatedTargetDef,
} from '@shared/selection-scoring/simulated-targets';
import type { SimShotMark } from '@shared/selection-scoring/types';
import { SimulatedTargetFace } from '@/components/selection/SimulatedTargetFace';
import { Badge, Card, cn } from '@/components/ui';

const TEMPLATE_LABEL: Record<string, string> = {
  APM: 'APM · 10m hơi',
  SPP: 'SPP · Sport 25m',
  STP: 'STP · Standard 25m',
  RFP: 'RFP · Rapid 25m',
};

export function SelectionTargetsTab() {
  const [activeId, setActiveId] = useState(SIMULATED_TARGETS[0]?.id ?? '');
  const [practice, setPractice] = useState<SimShotMark[]>([]);
  const active: SimulatedTargetDef | undefined = useMemo(
    () => SIMULATED_TARGETS.find((t) => t.id === activeId) ?? SIMULATED_TARGETS[0],
    [activeId],
  );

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
            <h3 className="mb-2 text-sm font-semibold">Form → bia</h3>
            <table className="w-full text-sm">
              <tbody className="divide-y divide-[var(--border)]">
                <tr><td className="py-2 font-medium">APM</td><td className="py-2 text-[var(--text-muted)]">AP10 · GTR 6.3.4.6</td></tr>
                <tr><td className="py-2 font-medium">SPP / STP</td><td className="py-2 text-[var(--text-muted)]">PP25 · GTR 6.3.4.5</td></tr>
                <tr><td className="py-2 font-medium">RFP</td><td className="py-2 text-[var(--text-muted)]">RFP25 · GTR 6.3.4.4</td></tr>
                <tr><td className="py-2 font-medium">RIF (Súng trường)</td><td className="py-2 text-[var(--text-muted)]">RIF50 · GTR 6.3.4.1</td></tr>
              </tbody>
            </table>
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
