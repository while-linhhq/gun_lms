// Catalog tab: list standard targets + practice face. Bia gán riêng theo nội dung ở Form điểm.
import { useMemo, useState, type MouseEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidateEntityDomain } from '@/lib/query-invalidation';
import { Pencil } from 'lucide-react';
import {
  SIMULATED_TARGETS,
  type SimulatedTargetDef,
} from '@shared/selection-scoring/simulated-targets';
import {
  displayNameForTarget,
  type TargetDisplayNameMap,
} from '@shared/selection-target-assignments';
import type { SimShotMark } from '@shared/selection-scoring/types';
import { SimulatedTargetFace } from '@/components/selection/SimulatedTargetFace';
import { ipc } from '@/lib/ipc';
import { Badge, Button, Card, cn, Input, Modal } from '@/components/ui';

type TargetsPayload = {
  displayNames: TargetDisplayNameMap;
};

export function SelectionTargetsTab() {
  const [activeId, setActiveId] = useState(SIMULATED_TARGETS[0]?.id ?? '');
  const [practice, setPractice] = useState<SimShotMark[]>([]);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ['selectionTargets', 'get'],
    queryFn: () => ipc<TargetsPayload>('selectionTargets:get'),
    staleTime: 30_000,
  });
  const displayNames = data?.displayNames ?? {};
  const active: SimulatedTargetDef | undefined = useMemo(
    () => SIMULATED_TARGETS.find((t) => t.id === activeId) ?? SIMULATED_TARGETS[0],
    [activeId],
  );
  const renameTarget = renameId ? SIMULATED_TARGETS.find((t) => t.id === renameId) : undefined;

  const labelOf = (t: SimulatedTargetDef) => displayNameForTarget(t, displayNames);

  const openRename = (e: MouseEvent, t: SimulatedTargetDef) => {
    e.stopPropagation();
    setRenameId(t.id);
    setRenameDraft(labelOf(t));
  };

  const saveRename = async () => {
    if (!renameTarget) return;
    const next = renameDraft.trim();
    if (!next) {
      alert('Tên bia không được trống');
      return;
    }
    try {
      if (next === renameTarget.nameVi) {
        await ipc('selectionTargets:clearDisplayName', renameTarget.id);
      } else {
        await ipc('selectionTargets:setDisplayName', renameTarget.id, next);
      }
      invalidateEntityDomain(qc, 'selectionTargets');
      setRenameId(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Không lưu được tên bia');
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--text-muted)]">
        Danh mục bia chuẩn dùng khi chấm điểm (thay upload ảnh). Gán bia cho từng nội dung tại{' '}
        <span className="font-medium text-[var(--text)]">Thiết lập → Nội dung → Form điểm</span>. RIF50 / AR10
        chấm điểm thập phân (.0–.9).
      </p>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(520px,640px)]">
        <div className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Danh mục bia chuẩn ({SIMULATED_TARGETS.length})
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {SIMULATED_TARGETS.map((t) => {
              const selected = t.id === active?.id;
              const custom = !!displayNames[t.id]?.trim();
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
                    <div className="min-w-0">
                      <div className="font-semibold">{labelOf(t)}</div>
                      <div className="text-xs text-[var(--text-muted)]">{t.code} · {t.distance_m}m</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        title="Sửa tên bia"
                        className="rounded p-1 text-[var(--text-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
                        onClick={(e) => openRename(e, t)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <Badge color={selected ? 'gold' : 'gray'}>{t.kind.toUpperCase()}</Badge>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {custom ? <Badge color="blue" className="text-[10px]">đã đổi tên</Badge> : null}
                    {t.templates.map((tpl) => (
                      <Badge key={tpl} color="blue" className="text-[10px]">{tpl}</Badge>
                    ))}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>

        <Card className="h-fit p-4">
          {active ? (
            <>
              <div className="mb-3 flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold">{labelOf(active)}</h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    ISSF {active.issfSection} · {active.name} · đen {active.blackOuterMm} mm
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-8 shrink-0 px-2 text-xs"
                  onClick={(e) => openRename(e, active)}
                >
                  <Pencil className="mr-1 h-3.5 w-3.5" />
                  Sửa tên
                </Button>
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

      <Modal
        open={!!renameTarget}
        onClose={() => setRenameId(null)}
        title="Sửa tên bia"
      >
        {renameTarget ? (
          <div className="space-y-3">
            <p className="text-xs text-[var(--text-muted)]">
              Mã nội bộ giữ nguyên: <span className="font-mono">{renameTarget.code}</span>
              {' · '}mặc định: {renameTarget.nameVi}
            </p>
            <Input
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              maxLength={120}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') void saveRename();
              }}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setRenameId(null)}>Hủy</Button>
              <Button
                type="button"
                variant="ghost"
                onClick={async () => {
                  try {
                    await ipc('selectionTargets:clearDisplayName', renameTarget.id);
                    invalidateEntityDomain(qc, 'selectionTargets');
                    setRenameId(null);
                  } catch (err) {
                    alert(err instanceof Error ? err.message : 'Không khôi phục được');
                  }
                }}
              >
                Về mặc định
              </Button>
              <Button type="button" onClick={() => void saveRename()}>Lưu</Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
