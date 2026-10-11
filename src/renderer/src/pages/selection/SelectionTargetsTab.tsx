// Catalog tab: list standard targets + practice face. Soft-hide; gán bia theo nội dung ở Form điểm.
import { useMemo, useState, type MouseEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Pencil } from 'lucide-react';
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
import { useAppDialog } from '@/lib/app-dialog';
import { ipc } from '@/lib/ipc';
import { invalidateEntityDomain } from '@/lib/query-invalidation';
import { Badge, Button, Card, cn, Input, Modal } from '@/components/ui';

type TargetsPayload = {
  displayNames: TargetDisplayNameMap;
  hiddenIds: string[];
};

export function SelectionTargetsTab() {
  const [activeId, setActiveId] = useState(SIMULATED_TARGETS[0]?.id ?? '');
  const [practice, setPractice] = useState<SimShotMark[]>([]);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [showHidden, setShowHidden] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const qc = useQueryClient();
  const { confirm, alert } = useAppDialog();
  const { data } = useQuery({
    queryKey: ['selectionTargets', 'get'],
    queryFn: () => ipc<TargetsPayload>('selectionTargets:get'),
    staleTime: 30_000,
  });
  const displayNames = data?.displayNames ?? {};
  const hiddenSet = useMemo(() => new Set(data?.hiddenIds ?? []), [data?.hiddenIds]);
  const listed = useMemo(
    () => (showHidden ? SIMULATED_TARGETS : SIMULATED_TARGETS.filter((t) => !hiddenSet.has(t.id))),
    [showHidden, hiddenSet],
  );
  const active: SimulatedTargetDef | undefined = useMemo(
    () => SIMULATED_TARGETS.find((t) => t.id === activeId) ?? listed[0] ?? SIMULATED_TARGETS[0],
    [activeId, listed],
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
      await alert({ title: 'Thiếu tên', message: 'Tên bia không được trống' });
      return;
    }
    try {
      if (next === renameTarget.nameVi) {
        await ipc('selectionTargets:clearDisplayName', renameTarget.id);
      } else {
        await ipc('selectionTargets:setDisplayName', renameTarget.id, next);
      }
      await invalidateEntityDomain(qc, 'selectionTargets');
      setRenameId(null);
    } catch (err) {
      await alert({
        title: 'Không lưu được',
        message: err instanceof Error ? err.message : 'Không lưu được tên bia',
      });
    }
  };

  const toggleHidden = async (e: MouseEvent, t: SimulatedTargetDef) => {
    e.stopPropagation();
    const currentlyHidden = hiddenSet.has(t.id);
    if (!currentlyHidden) {
      const ok = await confirm({
        title: 'Ẩn bia',
        message:
          `Ẩn bia «${labelOf(t)}» khỏi danh sách chọn mới?\n\n`
          + 'Lịch sử chấm điểm / kết quả bia đạn vẫn xem được. '
          + 'Nếu bia đang được gán, hệ thống sẽ hỏi xác nhận để gỡ gán về bia thay thế.',
        confirmLabel: 'Ẩn',
        danger: true,
      });
      if (!ok) return;
    }
    setBusyId(t.id);
    try {
      try {
        await ipc('selectionTargets:setHidden', t.id, !currentlyHidden);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Không cập nhật được';
        if (!currentlyHidden && /đang được dùng/i.test(msg)) {
          const force = await confirm({
            title: 'Bia đang được gán',
            message: `${msg}\n\nẨn và gỡ gán về bia thay thế?`,
            confirmLabel: 'Ẩn và gỡ gán',
            danger: true,
          });
          if (!force) return;
          await ipc('selectionTargets:setHidden', t.id, true, true);
        } else {
          throw err;
        }
      }
      await invalidateEntityDomain(qc, 'selectionTargets');
    } catch (err) {
      await alert({
        title: 'Không cập nhật được',
        message: err instanceof Error ? err.message : 'Không cập nhật được trạng thái ẩn',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--text-muted)]">
        Danh mục bia chuẩn dùng khi chấm điểm (thay upload ảnh). Gán bia cho từng nội dung tại{' '}
        <span className="font-medium text-[var(--text)]">Thiết lập → Nội dung → Form điểm</span>.
        Ẩn bia để bỏ khỏi danh sách chọn mới — không xóa lịch sử. RIF50 / AR10 chấm điểm thập phân (.0–.9).
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Danh mục bia chuẩn ({listed.length}
          {hiddenSet.size > 0 ? ` · ${hiddenSet.size} ẩn` : ''})
        </h2>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-muted)]">
          <input
            type="checkbox"
            checked={showHidden}
            onChange={(e) => setShowHidden(e.target.checked)}
          />
          Hiện bia đã ẩn
        </label>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(520px,640px)]">
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {listed.map((t) => {
              const selected = t.id === active?.id;
              const custom = !!displayNames[t.id]?.trim();
              const isHidden = hiddenSet.has(t.id);
              return (
                <Card
                  key={t.id}
                  className={cn(
                    'cursor-pointer p-4 transition hover:border-[var(--primary)]',
                    selected && 'border-[var(--primary)] ring-1 ring-[var(--primary)]/30',
                    isHidden && 'opacity-60',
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
                      <button
                        type="button"
                        title={isHidden ? 'Hiện bia' : 'Ẩn bia'}
                        disabled={busyId === t.id}
                        className="rounded p-1 text-[var(--text-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text)] disabled:opacity-50"
                        onClick={(e) => void toggleHidden(e, t)}
                      >
                        {isHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      </button>
                      <Badge color={selected ? 'gold' : 'gray'}>{t.kind.toUpperCase()}</Badge>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {isHidden ? <Badge color="gray" className="text-[10px]">đã ẩn</Badge> : null}
                    {custom ? <Badge color="blue" className="text-[10px]">đã đổi tên</Badge> : null}
                    {t.templates.map((tpl) => (
                      <Badge key={tpl} color="blue" className="text-[10px]">{tpl}</Badge>
                    ))}
                  </div>
                </Card>
              );
            })}
          </div>
          {listed.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">
              Không có bia hiển thị. Bật «Hiện bia đã ẩn» để khôi phục.
            </p>
          ) : null}
        </div>

        <Card className="h-fit p-4">
          {active ? (
            <>
              <div className="mb-3 flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold">{labelOf(active)}</h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    ISSF {active.issfSection} · {active.name} · đen {active.blackOuterMm} mm
                    {hiddenSet.has(active.id) ? ' · đang ẩn khỏi picker' : ''}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-8 px-2 text-xs"
                    disabled={busyId === active.id}
                    onClick={(e) => void toggleHidden(e, active)}
                  >
                    {hiddenSet.has(active.id) ? (
                      <><Eye className="mr-1 h-3.5 w-3.5" /> Hiện</>
                    ) : (
                      <><EyeOff className="mr-1 h-3.5 w-3.5" /> Ẩn</>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-8 px-2 text-xs"
                    onClick={(e) => openRename(e, active)}
                  >
                    <Pencil className="mr-1 h-3.5 w-3.5" />
                    Sửa tên
                  </Button>
                </div>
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
                    await invalidateEntityDomain(qc, 'selectionTargets');
                    setRenameId(null);
                  } catch (err) {
                    await alert({
                      title: 'Không khôi phục được',
                      message: err instanceof Error ? err.message : 'Không khôi phục được',
                    });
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
