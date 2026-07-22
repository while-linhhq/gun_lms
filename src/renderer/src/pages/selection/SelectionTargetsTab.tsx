// Tab: catalog bia giả lập chuẩn ISSF + preview tương tác.
import { useMemo, useState } from 'react';
import {
  SIMULATED_TARGETS,
  type SimulatedTargetDef,
} from '@shared/selection-scoring/simulated-targets';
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
  const active: SimulatedTargetDef | undefined = useMemo(
    () => SIMULATED_TARGETS.find((t) => t.id === activeId) ?? SIMULATED_TARGETS[0],
    [activeId],
  );

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-[var(--text-muted)]">
          Bia chuẩn dùng khi chấm điểm (thay upload ảnh). Click trên mặt bia để thử chấm phát tượng trưng.
          Gắn vào form phiếu sẽ làm ở bước sau.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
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
                  onClick={() => setActiveId(t.id)}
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
                  {t.note && (
                    <p className="mt-2 text-xs text-[var(--text-muted)] line-clamp-2">{t.note}</p>
                  )}
                </Card>
              );
            })}
          </div>

          <Card className="p-4">
            <h3 className="mb-2 text-sm font-semibold">Ánh xạ form thi tuyển → bia</h3>
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-[var(--text-muted)]">
                <tr>
                  <th className="pb-2 pr-3">Form</th>
                  <th className="pb-2 pr-3">Nội dung</th>
                  <th className="pb-2">Bia chuẩn</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                <tr>
                  <td className="py-2 pr-3 font-medium">APM</td>
                  <td className="py-2 pr-3 text-[var(--text-muted)]">10m Air Pistol</td>
                  <td className="py-2">AP10 — súng hơi 10m</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-medium">SPP</td>
                  <td className="py-2 pr-3 text-[var(--text-muted)]">25m Sport Pistol</td>
                  <td className="py-2">PP25 — chính xác 25m</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-medium">STP</td>
                  <td className="py-2 pr-3 text-[var(--text-muted)]">25m Standard Pistol</td>
                  <td className="py-2">PP25 — chính xác 25m (cùng mặt)</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-medium">RFP</td>
                  <td className="py-2 pr-3 text-[var(--text-muted)]">25m Rapid Fire</td>
                  <td className="py-2">RFP25 — bắn nhanh 25m</td>
                </tr>
              </tbody>
            </table>
            <p className="mt-3 text-xs text-[var(--text-muted)]">
              Trong module hiện có <strong>4 form chấm</strong> nhưng chỉ <strong>3 mặt bia ISSF</strong>
              {' '}(SPP và STP dùng chung bia chính xác 25m).
            </p>
          </Card>
        </div>

        <Card className="h-fit p-4">
          {active ? (
            <>
              <div className="mb-3">
                <h2 className="font-semibold">{active.nameVi}</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {active.name} · vòng đen {active.blackOuterMm} mm
                  {active.innerTenMm != null ? ` · X ${active.innerTenMm} mm` : ''}
                </p>
              </div>
              <SimulatedTargetFace key={active.id} target={active} interactive size={300} />
              <p className="mt-2 text-center text-[11px] text-[var(--text-muted)]">
                Click để đặt phát · điểm theo khoảng cách tâm (mm)
              </p>
            </>
          ) : (
            <p className="text-sm text-[var(--text-muted)]">Chọn một bia trong danh mục.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
