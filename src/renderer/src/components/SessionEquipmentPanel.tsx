import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Boxes, Lock, Plus, Trash2, Unlock } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useList } from '@/lib/hooks';
import type { ResourceRow, SessionEquipmentLine } from '@/lib/types';
import { parseCompatibleAmmoIds } from '@shared/equipment-inventory';
import {
  Badge, Button, Card, Input, Label, Modal, Select, cn,
} from '@/components/ui';

interface DraftGunLine {
  resource_id: number;
  qty_planned: number;
  ammo_resource_id: number;
  ammo_qty_planned: number;
}

interface ConfirmRow {
  resource_id: number;
  line_kind: string;
  qty: number;
  label: string;
  checked: boolean;
}

export function SessionEquipmentPanel({
  sessionId,
  teamName,
  finalizedAt,
  defaultLiveAmmoPerAthlete = 0,
  defaultDryFirePerAthlete = 0,
  inModal = false,
  onFinalizedChange,
}: {
  sessionId: number;
  teamName?: string;
  finalizedAt?: string | null;
  defaultLiveAmmoPerAthlete?: number;
  defaultDryFirePerAthlete?: number;
  inModal?: boolean;
  onFinalizedChange?: () => void;
}) {
  const qc = useQueryClient();
  const { data: resources = [] } = useList<ResourceRow>('resources');
  const guns = resources.filter((r) => r.resource_type === 'gun');
  const ammoItems = resources.filter((r) => r.resource_type === 'ammo');

  const { data: lines = [], refetch } = useQuery({
    queryKey: ['sessions', 'equipment', sessionId],
    queryFn: () => ipc<SessionEquipmentLine[]>('sessions:equipmentList', sessionId),
    enabled: sessionId > 0,
  });

  const { data: liveAmmo } = useQuery({
    queryKey: ['sessions', 'liveAmmo', sessionId],
    queryFn: () => ipc<{ total: number }>('sessions:liveAmmoTotal', sessionId),
    enabled: sessionId > 0,
  });

  const locked = !!finalizedAt;
  const [drafts, setDrafts] = useState<DraftGunLine[]>([]);
  const [saving, setSaving] = useState(false);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [confirmRows, setConfirmRows] = useState<ConfirmRow[]>([]);
  const [warnings, setWarnings] = useState<{ name: string; need: number; have: number; unit: string | null }[]>([]);
  const [busy, setBusy] = useState(false);
  const [shooting, setShooting] = useState({
    livePerAthlete: defaultLiveAmmoPerAthlete,
    dryPerAthlete: defaultDryFirePerAthlete,
  });

  const { data: shootingSummary, refetch: refetchShooting } = useQuery({
    queryKey: ['sessions', 'shootingSummary', sessionId],
    queryFn: () => ipc<{
      present_count: number;
      total_live_ammo: number;
      live_per_athlete: number;
      dry_per_athlete: number;
      projected_total: number;
    }>('sessions:shootingSummary', sessionId),
    enabled: sessionId > 0,
  });

  useEffect(() => {
    setShooting({
      livePerAthlete: defaultLiveAmmoPerAthlete,
      dryPerAthlete: defaultDryFirePerAthlete,
    });
  }, [defaultLiveAmmoPerAthlete, defaultDryFirePerAthlete]);

  useEffect(() => {
    const gunLines = lines.filter((l) => l.line_kind === 'gun');
    const ammoLines = lines.filter((l) => l.line_kind === 'ammo');
    setDrafts(gunLines.map((g) => ({
      resource_id: g.resource_id,
      qty_planned: g.qty_planned,
      ammo_resource_id: g.ammo_resource_id ?? ammoLines.find((a) => a.resource_id)?.resource_id ?? 0,
      ammo_qty_planned: ammoLines.find((a) => a.note === `gun:${g.resource_id}`)?.qty_planned
        ?? (ammoLines.find((a) => a.resource_id === (g.ammo_resource_id ?? 0))?.qty_planned ?? 0),
    })));
  }, [lines]);

  const compatForGun = (gunId: number) => {
    const gun = guns.find((g) => g.id === gunId);
    const ids = parseCompatibleAmmoIds(gun?.compatible_ammo_ids);
    if (!ids.length) return ammoItems;
    return ammoItems.filter((a) => ids.includes(a.id));
  };

  const hasGunsConfigured = drafts.length > 0
    && drafts.every((d) => d.resource_id > 0 && d.ammo_resource_id > 0);

  const addGunLine = () => {
    const first = guns[0];
    if (!first) return;
    const compat = compatForGun(first.id);
    setDrafts((d) => [...d, {
      resource_id: first.id,
      qty_planned: 1,
      ammo_resource_id: compat.length === 1 ? compat[0].id : compat[0]?.id ?? 0,
      ammo_qty_planned: 0,
    }]);
  };

  const savePlan = async () => {
    if (!drafts.length) {
      window.alert('Thêm ít nhất một súng cho buổi tập.');
      return;
    }
    if (drafts.some((d) => !d.ammo_resource_id)) {
      window.alert('Mỗi dòng súng phải chọn loại đạn.');
      return;
    }
    if (shooting.livePerAthlete < 0 || shooting.dryPerAthlete < 0) {
      window.alert('Số đạn / bắn khô không được âm.');
      return;
    }
    setSaving(true);
    try {
      const payload: {
        session_id: number;
        resource_id: number;
        line_kind: 'gun' | 'ammo';
        ammo_resource_id: number | null;
        qty_planned: number;
        qty_actual: number;
        note?: string | null;
      }[] = [];
      for (const d of drafts) {
        payload.push({
          session_id: sessionId,
          resource_id: d.resource_id,
          line_kind: 'gun',
          ammo_resource_id: d.ammo_resource_id,
          qty_planned: d.qty_planned,
          qty_actual: 0,
        });
      }
      const ammoByRes = new Map<number, { qty: number; gunIds: number[] }>();
      for (const d of drafts) {
        const cur = ammoByRes.get(d.ammo_resource_id) ?? { qty: 0, gunIds: [] };
        cur.qty += d.ammo_qty_planned;
        cur.gunIds.push(d.resource_id);
        ammoByRes.set(d.ammo_resource_id, cur);
      }
      for (const [ammoId, { qty, gunIds }] of ammoByRes) {
        payload.push({
          session_id: sessionId,
          resource_id: ammoId,
          line_kind: 'ammo',
          ammo_resource_id: null,
          qty_planned: qty,
          qty_actual: 0,
          note: gunIds.length === 1 ? `gun:${gunIds[0]}` : `guns:${gunIds.join(',')}`,
        });
      }
      await ipc('sessions:equipmentSave', sessionId, payload);
      await ipc('sessions:saveShootingConfig', sessionId, {
        default_live_ammo_per_athlete: shooting.livePerAthlete,
        default_dry_fire_per_athlete: shooting.dryPerAthlete,
      });
      await refetch();
      await refetchShooting();
      await qc.invalidateQueries({ queryKey: ['sessions', 'liveAmmo', sessionId] });
      await qc.invalidateQueries({ queryKey: ['sessionRecords', sessionId] });
      await qc.invalidateQueries({ queryKey: ['sessions', 'get', sessionId] });
    } finally {
      setSaving(false);
    }
  };

  const buildConfirmRows = (): ConfirmRow[] => {
    const rows: ConfirmRow[] = [];
    for (const l of lines.filter((x) => x.line_kind === 'gun')) {
      rows.push({
        resource_id: l.resource_id,
        line_kind: 'gun',
        qty: l.qty_planned,
        label: `${l.resource_name ?? 'Súng'} — ${l.qty_planned} khẩu (${teamName ?? 'đội'})`,
        checked: true,
      });
    }
    const ammoTotal = liveAmmo?.total ?? 0;
    const gunLine = lines.find((l) => l.line_kind === 'gun');
    const ammoResId = gunLine?.ammo_resource_id;
    const ammoName = gunLine?.ammo_resource_name ?? ammoItems.find((a) => a.id === ammoResId)?.name ?? 'Đạn';
    if (ammoTotal > 0 && ammoResId) {
      rows.push({
        resource_id: ammoResId,
        line_kind: 'ammo',
        qty: ammoTotal,
        label: `${ammoName} — ${ammoTotal} viên (tổng VĐV có mặt)`,
        checked: true,
      });
    }
    return rows;
  };

  const openFinalize = async () => {
    if (!drafts.length) {
      window.alert('Hãy cấu hình súng cho buổi trước.');
      return;
    }
    if (drafts.some((d) => !d.ammo_resource_id)) {
      window.alert('Mỗi dòng súng phải chọn loại đạn.');
      return;
    }
    if (shooting.livePerAthlete <= 0) {
      window.alert('Hãy cấu hình「Đạn thật / VĐV」và lưu cấu hình trước khi chốt kho.');
      return;
    }
    const actual = liveAmmo?.total ?? 0;
    if (actual <= 0) {
      window.alert('Chưa có đạn trên VĐV — bấm「Lưu cấu hình」để đồng bộ đạn cho đội.');
      return;
    }
    if (!locked) await savePlan();
    await refetch();
    await refetchShooting();
    await qc.invalidateQueries({ queryKey: ['sessions', 'liveAmmo', sessionId] });
    setConfirmRows(buildConfirmRows());
    setWarnings([]);
    setFinalizeOpen(true);
  };

  const doFinalize = async (force = false) => {
    setBusy(true);
    try {
      const confirmLines = confirmRows.filter((r) => r.checked).map((r) => ({
        resource_id: r.resource_id,
        line_kind: r.line_kind,
        qty: r.qty,
      }));
      const result = await ipc<{
        ok: boolean;
        warnings: { name: string; need: number; have: number; unit: string | null }[];
        finalized_at?: string;
      }>('sessions:finalizeInventory', sessionId, confirmLines);

      if (result.warnings?.length && !force) {
        setWarnings(result.warnings);
        return;
      }
      setFinalizeOpen(false);
      await qc.invalidateQueries({ queryKey: ['sessions', 'get', sessionId] });
      await qc.invalidateQueries({ queryKey: ['resources'] });
      onFinalizedChange?.();
    } finally {
      setBusy(false);
    }
  };

  const doReopen = async () => {
    setBusy(true);
    try {
      await ipc('sessions:reopenInventory', sessionId);
      setReopenOpen(false);
      await qc.invalidateQueries({ queryKey: ['sessions', 'get', sessionId] });
      await qc.invalidateQueries({ queryKey: ['resources'] });
      await refetch();
      onFinalizedChange?.();
    } finally {
      setBusy(false);
    }
  };

  const plannedAmmoQty = useMemo(
    () => lines.filter((l) => l.line_kind === 'ammo').reduce((s, l) => s + (l.qty_planned ?? 0), 0),
    [lines],
  );
  const actualAmmoQty = liveAmmo?.total ?? 0;
  const presentCount = shootingSummary?.present_count ?? 0;
  const projectedAmmo = shooting.livePerAthlete * presentCount;

  const actionBar = (
    <div className={cn(
      'flex flex-wrap items-center justify-end gap-2',
      inModal && 'border-t border-[var(--border)] pt-4',
    )}>
      {locked ? (
        <Button variant="ghost" className="h-9" onClick={() => setReopenOpen(true)}>Mở lại buổi</Button>
      ) : (
        <>
          <Button variant="ghost" className="h-9" disabled={saving} onClick={() => void savePlan()}>
            {saving ? 'Đang lưu...' : 'Lưu cấu hình'}
          </Button>
          <Button variant="primary" className="h-9" onClick={() => void openFinalize()}>
            Kết thúc &amp; chốt kho
          </Button>
        </>
      )}
    </div>
  );

  const stepBar = !locked && (
    <div className="flex items-center gap-2 text-xs">
      <span className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold',
        drafts.length ? 'bg-emerald-100 text-emerald-800' : 'bg-[var(--accent)]/15 text-[var(--accent)]',
      )}>
        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-current/20 text-[10px]">1</span>
        Súng buổi tập
      </span>
      <span className="text-[var(--text-faint)]">→</span>
      <span className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold',
        hasGunsConfigured ? 'bg-violet-100 text-violet-800' : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]',
      )}>
        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-current/20 text-[10px]">2</span>
        Đạn &amp; bắn khô / VĐV
      </span>
    </div>
  );

  const body = (
    <div className="space-y-4">
      {!inModal && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-3">
          <div className="flex items-center gap-2">
            <Boxes size={16} className="text-[var(--accent)]" />
            <span className="text-sm font-bold text-[var(--text)]">Trang thiết bị buổi tập</span>
            {locked ? (
              <Badge color="green"><Lock size={12} /> Đã chốt kho</Badge>
            ) : (
              <Badge color="amber"><Unlock size={12} /> Chưa chốt kho</Badge>
            )}
          </div>
        </div>
      )}

      {inModal && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {locked ? (
            <Badge color="green"><Lock size={12} /> Đã chốt kho</Badge>
          ) : (
            <Badge color="amber"><Unlock size={12} /> Chưa chốt kho</Badge>
          )}
          {stepBar}
        </div>
      )}

      {!inModal && stepBar}

      {!locked && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <Label className="text-xs font-bold uppercase tracking-wide text-[var(--text)]">
                Bước 1 — Súng cho buổi
              </Label>
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">Chọn loại súng, số khẩu và loại đạn trước.</p>
            </div>
            <Button variant="ghost" className="h-8 shrink-0 text-xs" onClick={addGunLine} disabled={!guns.length}>
              <Plus size={13} /> Thêm súng
            </Button>
          </div>

          {!guns.length && (
            <p className="rounded-lg border border-dashed border-[var(--border)] px-3 py-4 text-center text-sm text-[var(--text-muted)]">
              Chưa có súng trong kho — thêm tại mục Trang thiết bị (kho chung).
            </p>
          )}

          {guns.length > 0 && drafts.length === 0 && (
            <button
              type="button"
              onClick={addGunLine}
              className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-[var(--border-strong)] px-4 py-8 text-center transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)]"
            >
              <Plus size={22} className="text-[var(--accent)]" />
              <span className="text-sm font-semibold text-[var(--text)]">Thêm súng cho buổi tập</span>
              <span className="text-xs text-[var(--text-muted)]">Bắt buộc trước khi cấu hình đạn / VĐV</span>
            </button>
          )}

          {drafts.map((d, idx) => {
            const compat = compatForGun(d.resource_id);
            const singleAmmo = compat.length === 1;
            const gunName = guns.find((g) => g.id === d.resource_id)?.name ?? `Súng #${idx + 1}`;
            return (
              <div key={idx} className="relative rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
                <div className="mb-2 flex items-center justify-between gap-2 pr-1">
                  <span className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
                    {gunName}
                  </span>
                  <button
                    type="button"
                    aria-label="Xóa dòng súng"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-red-50 hover:text-red-600"
                    onClick={() => setDrafts((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <Label className="text-[10px]">Loại súng</Label>
                    <Select
                      value={d.resource_id}
                      onChange={(e) => {
                        const rid = Number(e.target.value);
                        const c = compatForGun(rid);
                        setDrafts((prev) => prev.map((x, i) => i === idx ? {
                          ...x,
                          resource_id: rid,
                          ammo_resource_id: c.length === 1 ? c[0].id : c[0]?.id ?? 0,
                        } : x));
                      }}
                    >
                      {guns.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                    </Select>
                  </div>
                  <div>
                    <Label className="text-[10px]">Số khẩu</Label>
                    <Input
                      type="number"
                      min={0}
                      value={d.qty_planned}
                      onChange={(e) => setDrafts((prev) => prev.map((x, i) => i === idx ? { ...x, qty_planned: Number(e.target.value) } : x))}
                    />
                  </div>
                  <div>
                    <Label className="text-[10px]">Loại đạn</Label>
                    <Select
                      value={d.ammo_resource_id}
                      disabled={singleAmmo}
                      onChange={(e) => setDrafts((prev) => prev.map((x, i) => i === idx ? { ...x, ammo_resource_id: Number(e.target.value) } : x))}
                    >
                      <option value={0}>— Chọn —</option>
                      {compat.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </Select>
                    {singleAmmo && <p className="mt-0.5 text-[10px] text-[var(--text-faint)]">Tự khóa</p>}
                  </div>
                  <div>
                    <Label className="text-[10px]">Đạn kế hoạch (viên)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={d.ammo_qty_planned}
                      onChange={(e) => setDrafts((prev) => prev.map((x, i) => i === idx ? { ...x, ammo_qty_planned: Number(e.target.value) } : x))}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!locked && hasGunsConfigured && (
        <div className="space-y-3 rounded-xl border border-violet-200 bg-gradient-to-b from-violet-50/80 to-[var(--surface)] p-4">
          <div>
            <Label className="text-xs font-bold uppercase tracking-wide text-violet-900">
              Bước 2 — Phân bổ / VĐV
            </Label>
            <p className="mt-0.5 text-[11px] text-violet-800/80">
              Nhập một lần — tự đồng bộ cho mọi VĐV có mặt. VĐV vắng không tính đạn.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label className="text-[10px] text-violet-900">Đạn thật / VĐV (viên)</Label>
              <Input
                type="number"
                min={0}
                value={shooting.livePerAthlete}
                onChange={(e) => setShooting((s) => ({ ...s, livePerAthlete: Number(e.target.value) }))}
              />
            </div>
            <div>
              <Label className="text-[10px] text-violet-900">Bắn khô / VĐV (phát)</Label>
              <Input
                type="number"
                min={0}
                value={shooting.dryPerAthlete}
                onChange={(e) => setShooting((s) => ({ ...s, dryPerAthlete: Number(e.target.value) }))}
              />
            </div>
          </div>
          {presentCount > 0 && shooting.livePerAthlete > 0 && (
            <p className="text-xs text-violet-900">
              Dự kiến: <strong>{shooting.livePerAthlete}</strong> × <strong>{presentCount}</strong> VĐV
              = <strong>{projectedAmmo}</strong> viên
              {shooting.dryPerAthlete > 0 && (
                <span> · <strong>{shooting.dryPerAthlete * presentCount}</strong> phát khô</span>
              )}
            </p>
          )}
          <div className="rounded-lg border border-violet-200/60 bg-white/60 px-3 py-2 text-xs text-violet-900">
            <span className="font-semibold">Đạn kế hoạch:</span> {plannedAmmoQty} viên
            <span className="mx-2 opacity-40">·</span>
            <span className="font-semibold">Đạn thực tế:</span> {actualAmmoQty} viên
            {presentCount > 0 && <span className="opacity-70"> ({presentCount} VĐV)</span>}
            {plannedAmmoQty > 0 && actualAmmoQty > 0 && plannedAmmoQty !== actualAmmoQty && (
              <span className="ml-1 font-medium text-amber-700">
                (lệch {actualAmmoQty - plannedAmmoQty > 0 ? '+' : ''}{actualAmmoQty - plannedAmmoQty})
              </span>
            )}
          </div>
        </div>
      )}

      {!locked && !hasGunsConfigured && drafts.length === 0 && guns.length > 0 && (
        <p className="rounded-lg bg-[var(--bg-subtle)] px-3 py-2.5 text-xs text-[var(--text-muted)]">
          Sau khi thêm súng, bước cấu hình đạn &amp; bắn khô / VĐV sẽ hiện ở đây.
        </p>
      )}

      {locked && shootingSummary && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)]/60 px-3 py-2 text-xs">
          Đã cấu hình: <strong>{shootingSummary.live_per_athlete}</strong> đạn/VĐV
          · <strong>{shootingSummary.dry_per_athlete}</strong> khô/VĐV
          · tổng chốt <strong>{shootingSummary.total_live_ammo}</strong> viên
        </div>
      )}

      {locked && lines.length > 0 && (
        <div className="rounded-lg bg-[var(--bg-subtle)] p-3 text-sm">
          <div className="text-xs font-bold uppercase text-[var(--text-muted)]">Đã sử dụng khi chốt</div>
          <ul className="mt-2 space-y-1">
            {lines.filter((l) => l.line_kind === 'gun').map((l) => {
              const ammoPlan = lines.find((a) => a.line_kind === 'ammo' && a.resource_id === l.ammo_resource_id);
              return (
                <li key={l.id}>
                  • {l.resource_name}: {l.qty_actual} khẩu
                  {l.ammo_resource_name ? ` · đạn ${l.ammo_resource_name}` : ''}
                  {ammoPlan ? ` (KH ${ammoPlan.qty_planned} → TT ${ammoPlan.qty_actual || actualAmmoQty} viên)` : ''}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-[var(--text-faint)]">Chốt lúc: {finalizedAt?.replace('T', ' ').slice(0, 19)}</p>
        </div>
      )}

      {actionBar}
    </div>
  );

  return (
    <>
      {inModal ? body : (
        <Card className="overflow-hidden">
          <div className="p-4">{body}</div>
        </Card>
      )}

      <Modal open={finalizeOpen} onClose={() => setFinalizeOpen(false)} title="Chốt kho — xác nhận thiết bị">
        <p className="mb-3 text-sm text-[var(--text-muted)]">
          Tích các mục đội đã dùng. Hệ thống trừ đạn theo tổng VĐV có mặt; VĐV vắng không tính.
        </p>
        <div className="space-y-2">
          {confirmRows.map((row, i) => (
            <label key={`${row.resource_id}-${row.line_kind}`} className="flex items-start gap-2 rounded-lg border border-[var(--border)] p-2.5">
              <input
                type="checkbox"
                checked={row.checked}
                onChange={(e) => setConfirmRows((prev) => prev.map((r, j) => j === i ? { ...r, checked: e.target.checked } : r))}
                className="mt-1"
              />
              <span className="text-sm">{row.label}</span>
            </label>
          ))}
          {!confirmRows.length && (
            <p className="text-sm text-[var(--text-muted)]">Không có thiết bị tiêu hao — vẫn có thể chốt buổi.</p>
          )}
        </div>
        {warnings.length > 0 && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <div className="font-semibold">Cảnh báo tồn kho không đủ:</div>
            <ul className="mt-1 list-inside list-disc">
              {warnings.map((w) => (
                <li key={w.name}>{w.name}: cần {w.need} {w.unit ?? ''}, còn {w.have}</li>
              ))}
            </ul>
            <Button variant="primary" className="mt-2 h-8" disabled={busy} onClick={() => void doFinalize(true)}>
              Vẫn chốt kho
            </Button>
          </div>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setFinalizeOpen(false)}>Hủy</Button>
          <Button variant="primary" disabled={busy} onClick={() => void doFinalize(false)}>
            {busy ? 'Đang chốt...' : 'Xác nhận chốt kho'}
          </Button>
        </div>
      </Modal>

      <Modal open={reopenOpen} onClose={() => setReopenOpen(false)} title="Mở lại buổi tập">
        <p className="text-sm text-[var(--text-muted)]">
          Hoàn tác giao dịch kho của buổi này. Bạn có thể sửa cấu hình / điểm danh, sau đó chốt lại kho.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setReopenOpen(false)}>Hủy</Button>
          <Button variant="primary" disabled={busy} onClick={() => void doReopen()}>
            {busy ? 'Đang mở...' : 'Mở lại buổi'}

          </Button>
        </div>
      </Modal>
    </>
  );
}
