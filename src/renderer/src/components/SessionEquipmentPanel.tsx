import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Boxes, CheckCircle2, Lock, Plus, Target, Trash2, Unlock, Users } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useList } from '@/lib/hooks';
import type { ResourceRow, SessionEquipmentLine } from '@/lib/types';
import { parseCompatibleAmmoIds, getAmmoStockStatus } from '@shared/equipment-inventory';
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
  onSaved,
}: {
  sessionId: number;
  teamName?: string;
  finalizedAt?: string | null;
  defaultLiveAmmoPerAthlete?: number;
  defaultDryFirePerAthlete?: number;
  inModal?: boolean;
  onFinalizedChange?: () => void;
  onSaved?: () => void;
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
  const [saveError, setSaveError] = useState('');
  const [saveOk, setSaveOk] = useState(false);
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

  const hasSavedConfig = useMemo(
    () => lines.some((l) => l.line_kind === 'gun')
      && (defaultLiveAmmoPerAthlete > 0 || shooting.livePerAthlete > 0),
    [lines, defaultLiveAmmoPerAthlete, shooting.livePerAthlete],
  );

  const statusBadge = locked ? (
    <Badge color="green"><Lock size={12} /> Hoàn thành</Badge>
  ) : hasSavedConfig ? (
    <Badge color="blue"><Unlock size={12} /> Đã cấu hình</Badge>
  ) : (
    <Badge color="amber"><Unlock size={12} /> Đang cấu hình</Badge>
  );

  const primaryAmmoId = drafts[0]?.ammo_resource_id
    ?? lines.find((l) => l.line_kind === 'gun')?.ammo_resource_id;

  const hasGunsConfigured = drafts.length > 0
    && drafts.every((d) => d.resource_id > 0 && d.ammo_resource_id > 0);

  const plannedAmmoQty = useMemo(() => {
    if (!locked && drafts.length > 0) {
      return drafts.reduce((s, d) => s + (d.ammo_qty_planned ?? 0), 0);
    }
    return lines.filter((l) => l.line_kind === 'ammo').reduce((s, l) => s + (l.qty_planned ?? 0), 0);
  }, [lines, drafts, locked]);
  const actualAmmoQty = liveAmmo?.total ?? 0;
  const presentCount = shootingSummary?.present_count ?? 0;
  const projectedAmmo = shooting.livePerAthlete * presentCount;
  const projectedDry = shooting.dryPerAthlete * presentCount;
  const displayActualAmmo = locked
    ? (shootingSummary?.total_live_ammo ?? actualAmmoQty)
    : projectedAmmo;

  const primaryAmmo = useMemo(
    () => ammoItems.find((a) => a.id === primaryAmmoId),
    [ammoItems, primaryAmmoId],
  );

  const plannedByAmmo = useMemo(() => {
    const m = new Map<number, number>();
    for (const d of drafts) {
      if (d.ammo_resource_id > 0) {
        m.set(d.ammo_resource_id, (m.get(d.ammo_resource_id) ?? 0) + (d.ammo_qty_planned ?? 0));
      }
    }
    return m;
  }, [drafts]);

  const plannedStockChecks = useMemo(() => {
    const rows: ReturnType<typeof getAmmoStockStatus>[] = [];
    for (const [ammoId, qty] of plannedByAmmo) {
      if (qty <= 0) continue;
      const ammo = ammoItems.find((a) => a.id === ammoId);
      const status = getAmmoStockStatus(ammoId, qty, ammo);
      if (status) rows.push(status);
    }
    return rows;
  }, [plannedByAmmo, ammoItems]);

  const finalizeStockStatus = useMemo(
    () => getAmmoStockStatus(primaryAmmoId, displayActualAmmo, primaryAmmo),
    [primaryAmmoId, displayActualAmmo, primaryAmmo],
  );

  const finalizeBlocked = !!finalizeStockStatus && !finalizeStockStatus.sufficient && displayActualAmmo > 0;
  const plannedHasShortfall = plannedStockChecks.some((s) => s != null && !s.sufficient);

  const completedGunLines = useMemo(
    () => lines.filter((l) => l.line_kind === 'gun'),
    [lines],
  );

  const formatFinalizedAt = (iso?: string | null) => {
    if (!iso) return '—';
    return iso.replace('T', ' ').slice(0, 16);
  };

  const completedView = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200/90 bg-gradient-to-r from-emerald-50/90 to-[var(--surface)] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <CheckCircle2 size={18} />
          </span>
          <div>
            <div className="text-sm font-bold text-emerald-900">Đã chốt kho</div>
            <div className="text-[11px] text-emerald-800/70">{formatFinalizedAt(finalizedAt)}</div>
          </div>
        </div>
        {teamName && (
          <span className="rounded-full bg-white/80 px-2.5 py-1 text-xs font-medium text-[var(--text-muted)]">
            {teamName}
          </span>
        )}
      </div>

      {shootingSummary && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'Đạn / VĐV', value: shootingSummary.live_per_athlete, unit: 'viên' },
            { label: 'Khô / VĐV', value: shootingSummary.dry_per_athlete, unit: 'phát' },
            { label: 'Tổng đạn chốt', value: shootingSummary.total_live_ammo, unit: 'viên', accent: true },
            { label: 'VĐV có mặt', value: shootingSummary.present_count, unit: 'người', showUsers: true },
          ].map((chip) => (
            <div
              key={chip.label}
              className={cn(
                'rounded-xl border px-3 py-2.5',
                chip.accent
                  ? 'border-violet-200 bg-violet-50/80'
                  : 'border-[var(--border)] bg-[var(--bg-subtle)]/50',
              )}
            >
              <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {chip.showUsers && <Users size={11} />}
                {chip.label}
              </div>
              <div className={cn(
                'mt-1 text-xl font-bold tabular-nums',
                chip.accent ? 'text-violet-900' : 'text-[var(--text)]',
              )}>
                {chip.value}
                <span className="ml-1 text-xs font-normal text-[var(--text-muted)]">{chip.unit}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {completedGunLines.length > 0 && (
        <div className="space-y-2">
          <div className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
            Thiết bị đã dùng
          </div>
          {completedGunLines.map((gun) => {
            const ammoPlan = lines.find(
              (a) => a.line_kind === 'ammo'
                && (a.resource_id === gun.ammo_resource_id
                  || a.note === `gun:${gun.resource_id}`
                  || a.note?.includes(String(gun.resource_id))),
            );
            const planned = ammoPlan?.qty_planned ?? plannedAmmoQty;
            const actual = ammoPlan?.qty_actual || displayActualAmmo;
            const variance = planned > 0 && actual > 0 ? actual - planned : 0;

            return (
              <div
                key={gun.id}
                className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]"
              >
                <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg-subtle)]/40 px-4 py-3">
                  <div>
                    <div className="font-semibold text-[var(--text)]">{gun.resource_name}</div>
                    {gun.ammo_resource_name && (
                      <div className="mt-0.5 text-xs text-[var(--text-muted)]">{gun.ammo_resource_name}</div>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-bold tabular-nums text-[var(--text)]">{gun.qty_actual}</div>
                    <div className="text-[10px] font-medium uppercase text-[var(--text-muted)]">khẩu</div>
                  </div>
                </div>
                {(planned > 0 || actual > 0) && (
                  <div className="grid grid-cols-2 divide-x divide-[var(--border)]">
                    <div className="px-4 py-3 text-center">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Kế hoạch</div>
                      <div className="mt-1 text-lg font-bold tabular-nums text-[var(--text)]">{planned}</div>
                      <div className="text-[10px] text-[var(--text-faint)]">viên</div>
                    </div>
                    <div className="px-4 py-3 text-center">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-violet-700">Đã chốt</div>
                      <div className="mt-1 text-lg font-bold tabular-nums text-violet-900">{actual}</div>
                      <div className="text-[10px] text-violet-700/70">viên</div>
                    </div>
                  </div>
                )}
                {variance !== 0 && (
                  <div className={cn(
                    'border-t px-4 py-2 text-center text-xs font-medium',
                    variance < 0 ? 'border-amber-100 bg-amber-50/80 text-amber-800' : 'border-emerald-100 bg-emerald-50/80 text-emerald-800',
                  )}>
                    Lệch kế hoạch: {variance > 0 ? '+' : ''}{variance} viên
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {shootingSummary && shootingSummary.dry_per_athlete > 0 && (
        <div className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)]/40 px-4 py-3">
          <Target size={18} className="shrink-0 text-[var(--text-muted)]" />
          <div className="text-sm">
            <span className="font-semibold">{shootingSummary.dry_per_athlete * shootingSummary.present_count}</span>
            <span className="text-[var(--text-muted)]"> phát bắn khô</span>
            <span className="text-[var(--text-faint)]"> ({shootingSummary.dry_per_athlete}/VĐV)</span>
          </div>
        </div>
      )}
    </div>
  );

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

  const savePlan = async (): Promise<boolean> => {
    if (!drafts.length) {
      window.alert('Thêm ít nhất một súng cho buổi tập.');
      return false;
    }
    if (drafts.some((d) => !d.ammo_resource_id)) {
      window.alert('Mỗi dòng súng phải chọn loại đạn.');
      return false;
    }
    if (!hasGunsConfigured) {
      window.alert('Hoàn tất cấu hình súng (chọn loại đạn) trước khi lưu.');
      return false;
    }
    if (shooting.livePerAthlete <= 0) {
      window.alert('Nhập「Đạn thật / VĐV」lớn hơn 0 trước khi lưu.');
      return false;
    }
    if (shooting.livePerAthlete < 0 || shooting.dryPerAthlete < 0) {
      window.alert('Số đạn / bắn khô không được âm.');
      return false;
    }
    setSaving(true);
    setSaveError('');
    setSaveOk(false);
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
      const sync = await ipc<{
        present_count: number;
        total_live_ammo: number;
        live_per_athlete: number;
        dry_per_athlete: number;
      }>('sessions:saveShootingConfig', sessionId, {
        default_live_ammo_per_athlete: shooting.livePerAthlete,
        default_dry_fire_per_athlete: shooting.dryPerAthlete,
      });
      qc.setQueryData(['sessions', 'liveAmmo', sessionId], { total: sync.total_live_ammo });
      qc.setQueryData(['sessions', 'shootingSummary', sessionId], {
        present_count: sync.present_count,
        total_live_ammo: sync.total_live_ammo,
        live_per_athlete: sync.live_per_athlete,
        dry_per_athlete: sync.dry_per_athlete,
        projected_total: sync.total_live_ammo,
      });
      await refetch();
      await refetchShooting();
      await qc.invalidateQueries({ queryKey: ['sessionRecords', sessionId] });
      await qc.invalidateQueries({ queryKey: ['sessions', 'get', sessionId] });
      setSaveOk(true);
      onSaved?.();
      window.setTimeout(() => setSaveOk(false), 3000);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lưu cấu hình thất bại.';
      setSaveError(msg);
      window.alert(msg);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const buildConfirmRows = (ammoTotalOverride?: number): ConfirmRow[] => {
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
    const ammoTotal = ammoTotalOverride ?? liveAmmo?.total ?? 0;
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
      window.alert('Hãy cấu hình「Đạn thật / VĐV」lớn hơn 0.');
      return;
    }
    if (finalizeBlocked) {
      window.alert(
        `${primaryAmmo?.name ?? 'Đạn'}: kho còn ${primaryAmmo?.current_qty ?? 0} ${primaryAmmo?.unit ?? 'viên'}, `
        + `cần ${displayActualAmmo} khi chốt.\n\nNhập thêm đạn tại Trang thiết bị trước khi chốt kho.`,
      );
      return;
    }
    if (!locked) {
      const saved = await savePlan();
      if (!saved) return;
    }
    const fresh = await ipc<{ total: number }>('sessions:liveAmmoTotal', sessionId);
    if ((fresh?.total ?? 0) <= 0) {
      const summary = await ipc<{
        present_count: number;
        total_live_ammo: number;
      }>('sessions:shootingSummary', sessionId);
      if (summary.present_count <= 0) {
        window.alert(
          'Không có VĐV có mặt để tính đạn.\n\nKiểm tra: đội đã có thành viên chưa? VĐV có đang「Vắng」toàn bộ không?',
        );
      } else {
        window.alert('Chưa đồng bộ được đạn — thử「Lưu cấu hình」lại.');
      }
      return;
    }
    qc.setQueryData(['sessions', 'liveAmmo', sessionId], fresh);
    await refetch();
    await refetchShooting();
    setConfirmRows(buildConfirmRows(fresh.total));
    setWarnings([]);
    setFinalizeOpen(true);
  };

  const doFinalize = async () => {
    setBusy(true);
    try {
      const confirmLines = confirmRows.filter((r) => r.checked).map((r) => ({
        resource_id: r.resource_id,
        line_kind: r.line_kind,
        qty: r.qty,
      }));
      await ipc<{
        ok: boolean;
        warnings: { name: string; need: number; have: number; unit: string | null }[];
        finalized_at?: string;
      }>('sessions:finalizeInventory', sessionId, confirmLines);
      setFinalizeOpen(false);
      setWarnings([]);
      await qc.invalidateQueries({ queryKey: ['sessions', 'get', sessionId] });
      await qc.invalidateQueries({ queryKey: ['resources'] });
      onFinalizedChange?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Chốt kho thất bại.';
      setWarnings([{ name: primaryAmmo?.name ?? 'Đạn', need: displayActualAmmo, have: primaryAmmo?.current_qty ?? 0, unit: primaryAmmo?.unit ?? 'viên' }]);
      window.alert(msg);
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
          <Button
            variant="primary"
            className="h-9"
            disabled={saving || busy || finalizeBlocked}
            title={finalizeBlocked ? 'Kho đạn không đủ — nhập thêm trước khi chốt' : undefined}
            onClick={() => void openFinalize()}
          >
            {busy ? 'Đang chốt...' : 'Kết thúc ; chốt kho'}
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
            {statusBadge}
          </div>
        </div>
      )}

      {inModal && !locked && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {statusBadge}
          {stepBar}
        </div>
      )}

      {!inModal && !locked && (
        <div className="flex flex-wrap items-center gap-2">
          {statusBadge}
          {stepBar}
        </div>
      )}

      {locked ? completedView : null}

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
                    {d.ammo_resource_id > 0 && (() => {
                      const ammo = ammoItems.find((a) => a.id === d.ammo_resource_id);
                      if (!ammo) return null;
                      return (
                        <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                          Kho: <strong>{ammo.current_qty}</strong> {ammo.unit ?? 'viên'}
                        </p>
                      );
                    })()}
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
              <strong>{shooting.livePerAthlete}</strong> × <strong>{presentCount}</strong> VĐV = <strong>{projectedAmmo}</strong> viên
              {shooting.dryPerAthlete > 0 && (
                <span> · <strong>{projectedDry}</strong> phát khô</span>
              )}
            </p>
          )}
          {presentCount === 0 && hasGunsConfigured && (
            <p className="text-xs font-medium text-amber-800">
              Đội chưa có VĐV hoặc tất cả đang vắng — không thể phân bổ đạn.
            </p>
          )}
          <div className={cn(
            'rounded-lg border px-3 py-2 text-xs',
            finalizeBlocked
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-violet-200/60 bg-white/60 text-violet-900',
          )}>
            <span className="font-semibold">Đạn kế hoạch:</span> {plannedAmmoQty} viên
            <span className="mx-2 opacity-40">·</span>
            <span className="font-semibold">Đạn thực tế:</span> {displayActualAmmo} viên
            {presentCount > 0 && <span className="opacity-70"> ({presentCount} VĐV)</span>}
            {primaryAmmo && (
              <>
                <span className="mx-2 opacity-40">·</span>
                <span className="font-semibold">Kho:</span> {primaryAmmo.current_qty} {primaryAmmo.unit ?? 'viên'}
              </>
            )}
            {plannedAmmoQty > 0 && displayActualAmmo > 0 && plannedAmmoQty !== displayActualAmmo && (
              <span className="ml-1 font-medium text-amber-700">
                (lệch {displayActualAmmo - plannedAmmoQty > 0 ? '+' : ''}{displayActualAmmo - plannedAmmoQty})
              </span>
            )}
            {finalizeBlocked && finalizeStockStatus && (
              <p className="mt-1 font-medium">
                Thiếu {finalizeStockStatus.shortfall} {primaryAmmo?.unit ?? 'viên'} — không chốt được.
              </p>
            )}
            {plannedHasShortfall && !finalizeBlocked && (
              <p className="mt-1 font-medium text-amber-800">
                Kế hoạch vượt kho — nhập thêm đạn trước khi chốt.
              </p>
            )}
          </div>
        </div>
      )}

      {!locked && !hasGunsConfigured && drafts.length === 0 && guns.length > 0 && (
        <p className="rounded-lg bg-[var(--bg-subtle)] px-3 py-2.5 text-xs text-[var(--text-muted)]">
          Sau khi thêm súng, bước cấu hình đạn &amp; bắn khô / VĐV sẽ hiện ở đây.
        </p>
      )}

      {saveError && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{saveError}</p>
      )}
      {saveOk && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
          Đã lưu cấu hình.
        </p>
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
        {primaryAmmo && displayActualAmmo > 0 && finalizeBlocked && (
          <p className="mb-3 text-sm font-medium text-red-700">
            {primaryAmmo.name}: kho {primaryAmmo.current_qty}, cần {displayActualAmmo} — không đủ để chốt.
          </p>
        )}
        <p className="mb-3 text-sm text-[var(--text-muted)]">
          Hệ thống trừ <strong>{displayActualAmmo}</strong> viên đạn (VĐV có mặt).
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
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
            <div className="font-semibold">Không đủ tồn kho — không thể chốt:</div>
            <ul className="mt-1 list-inside list-disc">
              {warnings.map((w) => (
                <li key={w.name}>{w.name}: cần {w.need} {w.unit ?? ''}, kho còn {w.have}</li>
              ))}
            </ul>
            <p className="mt-2 text-xs">Nhập thêm đạn tại Trang thiết bị rồi chốt lại.</p>
          </div>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => { setFinalizeOpen(false); setWarnings([]); }}>Hủy</Button>
          <Button
            variant="primary"
            disabled={busy || finalizeBlocked}
            onClick={() => void doFinalize()}
          >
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
