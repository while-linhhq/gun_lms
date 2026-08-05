// Resources: shared inventory with per-SKU ledger (đối chiếu đội / ngày / buổi).
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { Plus, Trash2, Boxes, ArrowDownCircle, ArrowUpCircle, History } from 'lucide-react';
import { useList, useCreate, useRemove, useUpdate, useInvalidate } from '@/lib/hooks';
import { ipc } from '@/lib/ipc';
import type { ResourceMilestoneRow, ResourceRow } from '@/lib/types';
import { formatMilestoneQty, milestoneQtyClassName, milestoneStatusColor } from '@/lib/resource-ledger';
import { parseCompatibleAmmoIds } from '@shared/equipment-inventory';
import type { GunFieldKey } from '@shared/gun-field-suggestions';
import { GunMetaFields } from '@/components/GunMetaFields';
import {
  Card, PageHeader, Button, Input, Select, Label, Modal, Badge, Spinner, EmptyState,
} from '@/components/ui';

const TYPE_LABEL: Record<string, string> = {
  ammo: 'Đạn', gun: 'Súng', target: 'Bia', accessory: 'Phụ kiện',
};

const TYPE_UNIT: Record<string, string> = {
  ammo: 'viên',
  gun: 'khẩu',
  target: 'tấm',
  accessory: 'cái',
};

const LEDGER_LIMIT_OPTIONS = [
  { value: '5', label: '5 mốc gần nhất' },
  { value: '10', label: '10 mốc gần nhất' },
  { value: '20', label: '20 mốc gần nhất' },
  { value: 'all', label: 'Tất cả' },
] as const;

type LedgerLimit = (typeof LEDGER_LIMIT_OPTIONS)[number]['value'];
type ResourceTab = 'gun' | 'ammo' | 'other';

const RESOURCE_TABS: Array<{ id: ResourceTab; label: string }> = [
  { id: 'gun', label: 'Súng' },
  { id: 'ammo', label: 'Đạn' },
  { id: 'other', label: 'Khác' },
];

const EMPTY_GUN_META = {
  gun_kind: '',
  gun_serial: '',
  gun_caliber: '',
  gun_model: '',
  gun_manufacturer: '',
  gun_origin: '',
};

function gunMetaLabel(r: ResourceRow): string {
  const parts = [
    r.gun_kind,
    r.gun_serial ? `Số ${r.gun_serial}` : null,
    r.gun_caliber,
    r.gun_model,
    r.gun_manufacturer,
    r.gun_origin,
  ].filter((v) => v != null && String(v).trim());
  return parts.join(' · ');
}

function gunMetaFromResource(r: ResourceRow) {
  return {
    gun_kind: r.gun_kind ?? '',
    gun_serial: r.gun_serial ?? '',
    gun_caliber: r.gun_caliber ?? '',
    gun_model: r.gun_model ?? '',
    gun_manufacturer: r.gun_manufacturer ?? '',
    gun_origin: r.gun_origin ?? '',
  };
}

function filterLedgerRows(rows: ResourceMilestoneRow[], limit: LedgerLimit): ResourceMilestoneRow[] {
  if (limit === 'all' || rows.length === 0) return rows;
  const n = Number(limit);
  const opening = rows.find((r) => r.milestone_kind === 'opening');
  const rest = rows.filter((r) => r.milestone_kind !== 'opening');
  if (!opening) return rows.slice(-n);
  if (rest.length <= n - 1) return rows;
  return [opening, ...rest.slice(-(n - 1))];
}

export function ResourcesPage() {
  const nav = useNavigate();
  const location = useLocation();
  const { data, isLoading } = useList<ResourceRow>('resources');
  const create = useCreate<ResourceRow>('resources');
  const update = useUpdate<ResourceRow>('resources');
  const remove = useRemove('resources');
  const invalidate = useInvalidate();
  const [activeTab, setActiveTab] = useState<ResourceTab>('gun');
  const [open, setOpen] = useState(false);
  const [txnFor, setTxnFor] = useState<ResourceRow | null>(null);
  const [ledgerFor, setLedgerFor] = useState<ResourceRow | null>(null);
  const [ledgerLimit, setLedgerLimit] = useState<LedgerLimit>('5');
  const [f, setF] = useState({
    name: '', resource_type: 'ammo', unit: 'viên', current_qty: 0, min_qty: 0, compatible_ammo_ids: [] as number[],
    ...EMPTY_GUN_META,
  });
  const [gunEdit, setGunEdit] = useState({ ...EMPTY_GUN_META });
  const [gunEditError, setGunEditError] = useState('');
  const [gunEditOk, setGunEditOk] = useState(false);
  const [txn, setTxn] = useState({ txn_type: 'in', quantity: 0, note: '' });
  const [formError, setFormError] = useState('');

  const { data: ledger = [], isLoading: ledgerLoading, refetch: refetchLedger } = useQuery({
    queryKey: ['resourceTxn', 'ledger', ledgerFor?.id],
    queryFn: () => ipc<ResourceMilestoneRow[]>('resourceTxn:ledger', ledgerFor!.id),
    enabled: !!ledgerFor?.id,
  });

  const { data: gunSuggestions = {} as Partial<Record<GunFieldKey, string[]>> } = useQuery({
    queryKey: ['gunFieldSuggestions'],
    queryFn: () => ipc<Partial<Record<GunFieldKey, string[]>>>('gunFieldSuggestions:list'),
  });

  const visibleLedger = useMemo(
    () => filterLedgerRows(ledger, ledgerLimit),
    [ledger, ledgerLimit],
  );

  const gunBorrowSessions = useMemo(() => {
    if (!ledgerFor || ledgerFor.resource_type !== 'gun') return 0;
    return ledger.filter((r) => r.milestone_kind === 'gun_borrow').length;
  }, [ledger, ledgerFor]);

  useEffect(() => {
    if (!ledgerFor || ledgerFor.resource_type !== 'gun') return;
    setGunEdit(gunMetaFromResource(ledgerFor));
    setGunEditError('');
    setGunEditOk(false);
  }, [ledgerFor]);

  useEffect(() => {
    const openId = (location.state as { openLedgerResourceId?: number } | null)?.openLedgerResourceId;
    if (!openId || !data?.length) return;
    const resource = data.find((r) => r.id === openId);
    if (resource) setLedgerFor(resource);
    nav('/resources', { replace: true, state: {} });
  }, [data, location.state, nav]);

  const ammoOptions = useMemo(
    () => (data ?? []).filter((r) => r.resource_type === 'ammo'),
    [data],
  );
  const visibleResources = useMemo(
    () => (data ?? []).filter((resource) => (
      activeTab === 'other'
        ? resource.resource_type !== 'gun' && resource.resource_type !== 'ammo'
        : resource.resource_type === activeTab
    )),
    [activeTab, data],
  );

  const gunNeedsAmmo = f.resource_type === 'gun';
  const gunAmmoOk = !gunNeedsAmmo || f.compatible_ammo_ids.length > 0;
  const canSubmit = f.name.trim() && gunAmmoOk && (!gunNeedsAmmo || ammoOptions.length > 0);

  const submit = async () => {
    if (!f.name.trim()) {
      setFormError('Nhập tên thiết bị.');
      return;
    }
    if (f.resource_type === 'gun') {
      if (!ammoOptions.length) {
        setFormError('Thêm ít nhất một loại đạn trong kho trước khi tạo súng.');
        return;
      }
      if (!f.compatible_ammo_ids.length) {
        setFormError('Súng phải chọn ít nhất một loại đạn phù hợp.');
        return;
      }
    }
    setFormError('');
    const payload: Record<string, unknown> = {
      name: f.name,
      resource_type: f.resource_type,
      unit: f.unit,
      current_qty: f.current_qty,
      min_qty: f.min_qty,
      team_id: null,
    };
    if (f.resource_type === 'gun') {
      payload.compatible_ammo_ids = JSON.stringify(f.compatible_ammo_ids);
      payload.gun_kind = f.gun_kind.trim() || null;
      payload.gun_serial = f.gun_serial.trim() || null;
      payload.gun_caliber = f.gun_caliber.trim() || null;
      payload.gun_model = f.gun_model.trim() || null;
      payload.gun_manufacturer = f.gun_manufacturer.trim() || null;
      payload.gun_origin = f.gun_origin.trim() || null;
    }
    await create.mutateAsync(payload as Partial<ResourceRow>);
    invalidate(['gunFieldSuggestions']);
    setF({ name: '', resource_type: 'ammo', unit: 'viên', current_qty: 0, min_qty: 0, compatible_ammo_ids: [], ...EMPTY_GUN_META });
    setFormError('');
    setOpen(false);
  };

  const saveGunMeta = async () => {
    if (!ledgerFor || ledgerFor.resource_type !== 'gun') return;
    setGunEditError('');
    setGunEditOk(false);
    try {
      await update.mutateAsync({
        id: ledgerFor.id,
        payload: {
          gun_kind: gunEdit.gun_kind.trim() || null,
          gun_serial: gunEdit.gun_serial.trim() || null,
          gun_caliber: gunEdit.gun_caliber.trim() || null,
          gun_model: gunEdit.gun_model.trim() || null,
          gun_manufacturer: gunEdit.gun_manufacturer.trim() || null,
          gun_origin: gunEdit.gun_origin.trim() || null,
        },
      });
      setGunEditOk(true);
      setLedgerFor((prev) => prev ? {
        ...prev,
        gun_kind: gunEdit.gun_kind.trim() || null,
        gun_serial: gunEdit.gun_serial.trim() || null,
        gun_caliber: gunEdit.gun_caliber.trim() || null,
        gun_model: gunEdit.gun_model.trim() || null,
        gun_manufacturer: gunEdit.gun_manufacturer.trim() || null,
        gun_origin: gunEdit.gun_origin.trim() || null,
      } : prev);
      invalidate(['resources']);
      invalidate(['gunFieldSuggestions']);
    } catch (error) {
      setGunEditError(error instanceof Error ? error.message : 'Không lưu được thông tin súng.');
    }
  };

  const submitTxn = async () => {
    if (!txnFor || !txn.quantity) return;
    await ipc('resourceTxn:create', { resource_id: txnFor.id, ...txn });
    invalidate(['resources']);
    if (ledgerFor?.id === txnFor.id) await refetchLedger();
    setTxn({ txn_type: 'in', quantity: 0, note: '' });
    setTxnFor(null);
  };

  const formatDate = (iso: string) => {
    try {
      return iso.replace('T', ' ').slice(0, 16);
    } catch {
      return iso;
    }
  };

  return (
    <div>
      <PageHeader
        title="Trang thiết bị"
        subtitle="Kho chung — sổ cái đối chiếu theo đội · ngày · buổi tập"
        actions={<Button variant="primary" onClick={() => { setFormError(''); setOpen(true); }}><Plus size={16} /> Thêm thiết bị</Button>}
      />
      <div className="mb-4 flex gap-1 border-b border-[var(--border)]" role="tablist" aria-label="Loại trang thiết bị">
        {RESOURCE_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? 'border-[var(--accent)] text-[var(--accent)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {isLoading ? (
        <Spinner />
      ) : visibleResources.length === 0 ? (
        <EmptyState
          title={activeTab === 'gun' ? 'Chưa có súng' : activeTab === 'ammo' ? 'Chưa có đạn' : 'Chưa có thiết bị khác'}
          hint="Nhấn Thêm thiết bị để tạo mới"
        />
      ) : (
        <div className="space-y-2" role="tabpanel">
          {visibleResources.map((r) => {
            const low = r.min_qty != null && r.min_qty > 0 && r.current_qty <= r.min_qty;
            const compat = r.resource_type === 'gun' ? parseCompatibleAmmoIds(r.compatible_ammo_ids) : [];
            const compatLabel = compat.length
              ? compat.map((id) => data?.find((x) => x.id === id)?.name).filter(Boolean).join(', ')
              : '';
            const gunMeta = r.resource_type === 'gun' ? gunMetaLabel(r) : '';
            return (
              <Card key={r.id} className="flex items-center justify-between gap-3 p-4">
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  onClick={() => setLedgerFor(r)}
                >
                  <Boxes size={18} className="shrink-0 text-[var(--text-muted)]" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 font-medium">
                      {r.name}
                      <Badge color="gray">{TYPE_LABEL[r.resource_type] ?? r.resource_type}</Badge>
                      {low && <Badge color="red">Tồn thấp</Badge>}
                    </div>
                    <div className="text-sm text-[var(--text-muted)]">
                      {r.resource_type === 'gun' ? 'Tồn kho' : 'Tồn'}:{' '}
                      <span className={low ? 'font-semibold text-red-600' : 'font-semibold text-[var(--text)]'}>{r.current_qty}</span> {r.unit}
                      {r.resource_type === 'gun' && (
                        <span className="text-[var(--text-faint)]"> · chỉ đổi qua Nhập/Xuất</span>
                      )}
                      {r.min_qty ? ` • Ngưỡng: ${r.min_qty}` : ''}
                      {compatLabel ? ` • Đạn: ${compatLabel}` : ''}
                    </div>
                    {gunMeta && (
                      <div className="mt-0.5 text-xs text-[var(--text-muted)]">{gunMeta}</div>
                    )}
                  </div>
                </button>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button variant="ghost" className="h-8 text-xs" onClick={() => setLedgerFor(r)}>
                    <History size={14} /> Lịch sử
                  </Button>
                  <Button className="h-8" onClick={() => { setTxn({ txn_type: 'in', quantity: 0, note: '' }); setTxnFor(r); }}>
                    <ArrowDownCircle size={14} /> Nhập
                  </Button>
                  <Button className="h-8" onClick={() => { setTxn({ txn_type: 'out', quantity: 0, note: '' }); setTxnFor(r); }}>
                    <ArrowUpCircle size={14} /> Xuất
                  </Button>
                  <button className="text-[var(--text-muted)] hover:text-red-600" onClick={() => remove.mutate(r.id)}>
                    <Trash2 size={15} />
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={!!ledgerFor}
        onClose={() => setLedgerFor(null)}
        title={ledgerFor ? `${ledgerFor.name} — Lịch sử mốc` : 'Lịch sử mốc'}
        xl
      >
        {ledgerFor && (
          <div className="space-y-3">
            {ledgerFor.resource_type === 'gun' && (
              <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)]/50 p-4">
                <p className="mb-3 text-sm font-semibold text-[var(--text)]">Thông tin súng</p>
                <GunMetaFields
                  value={gunEdit}
                  onChange={setGunEdit}
                  suggestions={gunSuggestions}
                  disabled={update.isPending}
                />
                {gunEditError && <p className="mt-2 text-sm text-red-600">{gunEditError}</p>}
                {gunEditOk && <p className="mt-2 text-sm text-green-700">Đã lưu thông tin súng.</p>}
                <div className="mt-3 flex justify-end">
                  <Button variant="primary" size="sm" onClick={() => { void saveGunMeta(); }} disabled={update.isPending}>
                    {update.isPending ? 'Đang lưu…' : 'Lưu thông tin súng'}
                  </Button>
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  <strong>{ledgerFor.resource_type === 'gun' ? 'Tồn kho' : 'Tồn hiện tại'}:</strong>{' '}
                  {ledgerFor.current_qty} {ledgerFor.unit}
                </span>
                <span className="text-[var(--text-muted)]">Loại: {TYPE_LABEL[ledgerFor.resource_type]}</span>
                {ledgerFor.resource_type === 'gun' && gunBorrowSessions > 0 && (
                  <span className="text-[var(--text-muted)]">
                    Sổ mượn: <strong>{gunBorrowSessions}</strong> buổi đã ghi
                  </span>
                )}
              </div>
              {ledger.length > 0 && (
                <div className="flex items-center gap-2">
                  <Label className="mb-0 text-xs text-[var(--text-muted)]">Hiển thị</Label>
                  <Select
                    className="h-8 w-auto min-w-[10rem] text-xs"
                    value={ledgerLimit}
                    onChange={(e) => setLedgerLimit(e.target.value as LedgerLimit)}
                  >
                    {LEDGER_LIMIT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </Select>
                </div>
              )}
            </div>
            {ledgerLoading ? (
              <Spinner />
            ) : ledger.length === 0 ? (
              <EmptyState title="Chưa có lịch sử kho" />
            ) : (
              <>
              <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-left text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                      <th className="px-3 py-2">Ngày</th>
                      <th className="px-3 py-2">Sự kiện</th>
                      <th className="px-3 py-2 text-right">
                        {ledgerFor.resource_type === 'gun' ? 'Phân bổ' : 'Biến động'}
                      </th>
                      {ledgerFor.resource_type !== 'gun' && <th className="px-3 py-2 text-right">Tồn sau</th>}
                      <th className="px-3 py-2">Đội</th>
                      <th className="px-3 py-2">Ngày tập</th>
                      <th className="px-3 py-2">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleLedger.map((row) => (
                      <tr
                        key={`${row.milestone_kind}-${row.id}`}
                        className={`border-b border-[var(--border)] last:border-0 ${row.milestone_kind === 'opening' ? 'bg-[var(--bg-subtle)]/60' : ''}`}
                      >
                        <td className="whitespace-nowrap px-3 py-2 text-xs text-[var(--text-muted)]">
                          {formatDate(row.event_date)}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-medium">{row.label}</div>
                          {row.session_id ? (
                            <button
                              type="button"
                              className="mt-0.5 text-left text-sm text-[var(--accent)] hover:underline"
                              onClick={() => {
                                nav(`/sessions/${row.session_id}`, {
                                  state: {
                                    from: 'ledger',
                                    ledgerResourceId: ledgerFor.id,
                                    openEquipment: true,
                                  },
                                });
                              }}
                            >
                              {row.session_title ?? `Buổi #${row.session_id}`}
                            </button>
                          ) : row.detail && row.milestone_kind !== 'opening' ? (
                            <div className="mt-0.5 text-xs text-[var(--text-muted)] line-clamp-2">{row.detail}</div>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">
                          {row.quantity_change != null ? (
                            <span className={milestoneQtyClassName(row)}>
                              {formatMilestoneQty(row)} {ledgerFor.unit}
                            </span>
                          ) : '—'}
                        </td>
                        {ledgerFor.resource_type !== 'gun' && (
                          <td className="px-3 py-2 text-right tabular-nums font-medium">
                            {row.balance_after != null ? `${row.balance_after} ${ledgerFor.unit}` : '—'}
                          </td>
                        )}
                        <td className="px-3 py-2">{row.team_name ?? '—'}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{row.session_date ?? '—'}</td>
                        <td className="px-3 py-2">
                          <Badge color={milestoneStatusColor(row.status)}>{row.status}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </div>
        )}
      </Modal>

      <Modal open={open} onClose={() => setOpen(false)} title="Thêm trang thiết bị">
        <div className="space-y-3">
          <div><Label>Tên</Label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Đạn 4.5mm" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Loại</Label>
              <Select
                value={f.resource_type}
                onChange={(e) => {
                  const t = e.target.value;
                  setFormError('');
                  setF({ ...f, resource_type: t, unit: TYPE_UNIT[t] ?? f.unit, compatible_ammo_ids: t === 'gun' ? f.compatible_ammo_ids : [], ...(t === 'gun' ? {} : EMPTY_GUN_META) });
                }}
              >
                <option value="ammo">Đạn</option>
                <option value="gun">Súng</option>
                <option value="target">Bia</option>
                <option value="accessory">Phụ kiện</option>
              </Select>
            </div>
            <div><Label>Đơn vị</Label><Input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></div>
            <div>
              <Label>Số lượng tồn ban đầu</Label>
              <Input type="number" value={f.current_qty} onChange={(e) => setF({ ...f, current_qty: Number(e.target.value) })} />
              <p className="mt-1 text-[10px] text-[var(--text-muted)]">Ghi vào sổ cái dòng「Tồn khởi tạo」để đối chiếu sau này.</p>
            </div>
            <div><Label>Ngưỡng cảnh báo</Label><Input type="number" value={f.min_qty} onChange={(e) => setF({ ...f, min_qty: Number(e.target.value) })} /></div>
          </div>
          {f.resource_type === 'gun' && (
            <>
              <GunMetaFields
                value={{
                  gun_kind: f.gun_kind,
                  gun_serial: f.gun_serial,
                  gun_caliber: f.gun_caliber,
                  gun_model: f.gun_model,
                  gun_manufacturer: f.gun_manufacturer,
                  gun_origin: f.gun_origin,
                }}
                onChange={(next) => setF({ ...f, ...next })}
                suggestions={gunSuggestions}
              />
              <div>
              <Label>Loại đạn phù hợp <span className="text-red-600">*</span></Label>
              {!ammoOptions.length ? (
                <p className="text-sm text-amber-700">Thêm hàng loại đạn trước khi tạo súng.</p>
              ) : (
                <div className="mt-1 flex flex-wrap gap-3">
                  {ammoOptions.map((a) => (
                    <label key={a.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={f.compatible_ammo_ids.includes(a.id)}
                        onChange={(e) => {
                          setFormError('');
                          setF((prev) => ({
                            ...prev,
                            compatible_ammo_ids: e.target.checked
                              ? [...prev.compatible_ammo_ids, a.id]
                              : prev.compatible_ammo_ids.filter((id) => id !== a.id),
                          }));
                        }}
                      />
                      {a.name}
                    </label>
                  ))}
                </div>
              )}
              {gunNeedsAmmo && ammoOptions.length > 0 && !f.compatible_ammo_ids.length && (
                <p className="mt-1 text-xs text-amber-700">Chọn ít nhất một loại đạn phù hợp.</p>
              )}
            </div>
            </>
          )}
          {formError && <p className="text-sm text-red-600">{formError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => { setOpen(false); setFormError(''); }}>Hủy</Button>
            <Button variant="primary" onClick={submit} disabled={!canSubmit}>Lưu</Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!txnFor} onClose={() => setTxnFor(null)} title={`${txn.txn_type === 'in' ? 'Nhập' : 'Xuất'} kho — ${txnFor?.name ?? ''}`}>
        <div className="space-y-3">
          <div><Label>Số lượng</Label><Input type="number" value={txn.quantity} onChange={(e) => setTxn({ ...txn, quantity: Number(e.target.value) })} /></div>
          <div><Label>Ghi chú</Label><Input value={txn.note} onChange={(e) => setTxn({ ...txn, note: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setTxnFor(null)}>Hủy</Button>
            <Button variant="primary" onClick={submitTxn}>Xác nhận</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
