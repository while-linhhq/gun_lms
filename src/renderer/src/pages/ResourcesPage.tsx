// Resources: shared inventory (ammo, guns) with in/out transactions.
import { useMemo, useState } from 'react';
import { Plus, Trash2, Boxes, ArrowDownCircle, ArrowUpCircle } from 'lucide-react';
import { useList, useCreate, useRemove, useInvalidate } from '@/lib/hooks';
import { ipc } from '@/lib/ipc';
import type { ResourceRow } from '@/lib/types';
import { parseCompatibleAmmoIds } from '@shared/equipment-inventory';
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

export function ResourcesPage() {
  const { data, isLoading } = useList<ResourceRow>('resources');
  const create = useCreate<ResourceRow>('resources');
  const remove = useRemove('resources');
  const invalidate = useInvalidate();
  const [open, setOpen] = useState(false);
  const [txnFor, setTxnFor] = useState<ResourceRow | null>(null);
  const [f, setF] = useState({
    name: '', resource_type: 'ammo', unit: 'viên', current_qty: 0, min_qty: 0, compatible_ammo_ids: [] as number[],
  });
  const [txn, setTxn] = useState({ txn_type: 'in', quantity: 0, note: '' });
  const [formError, setFormError] = useState('');

  const ammoOptions = useMemo(
    () => (data ?? []).filter((r) => r.resource_type === 'ammo'),
    [data],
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
    }
    await create.mutateAsync(payload as Partial<ResourceRow>);
    setF({ name: '', resource_type: 'ammo', unit: 'viên', current_qty: 0, min_qty: 0, compatible_ammo_ids: [] });
    setFormError('');
    setOpen(false);
  };

  const submitTxn = async () => {
    if (!txnFor || !txn.quantity) return;
    await ipc('resourceTxn:create', { resource_id: txnFor.id, ...txn });
    invalidate(['resources']);
    setTxn({ txn_type: 'in', quantity: 0, note: '' });
    setTxnFor(null);
  };

  return (
    <div>
      <PageHeader
        title="Trang thiết bị"
        subtitle="Kho chung — đạn, súng; nhập/xuất; gắn loại đạn cho súng"
        actions={<Button variant="primary" onClick={() => { setFormError(''); setOpen(true); }}><Plus size={16} /> Thêm thiết bị</Button>}
      />
      {isLoading ? (
        <Spinner />
      ) : !data || data.length === 0 ? (
        <EmptyState title="Kho trống" hint="Thêm đạn, súng hoặc thiết bị" />
      ) : (
        <div className="space-y-2">
          {data.map((r) => {
            const low = r.min_qty != null && r.min_qty > 0 && r.current_qty <= r.min_qty;
            const compat = r.resource_type === 'gun' ? parseCompatibleAmmoIds(r.compatible_ammo_ids) : [];
            const compatLabel = compat.length
              ? compat.map((id) => data.find((x) => x.id === id)?.name).filter(Boolean).join(', ')
              : '';
            return (
              <Card key={r.id} className="flex items-center justify-between p-4">
                <div className="flex items-center gap-3">
                  <Boxes size={18} className="text-[var(--text-muted)]" />
                  <div>
                    <div className="flex items-center gap-2 font-medium">
                      {r.name}
                      <Badge color="gray">{TYPE_LABEL[r.resource_type] ?? r.resource_type}</Badge>
                      {low && <Badge color="red">Tồn thấp</Badge>}
                    </div>
                    <div className="text-sm text-[var(--text-muted)]">
                      Tồn: <span className={low ? 'font-semibold text-red-600' : 'font-semibold text-[var(--text)]'}>{r.current_qty}</span> {r.unit}
                      {r.min_qty ? ` • Ngưỡng: ${r.min_qty}` : ''}
                      {compatLabel ? ` • Đạn: ${compatLabel}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button onClick={() => { setTxn({ txn_type: 'in', quantity: 0, note: '' }); setTxnFor(r); }}>
                    <ArrowDownCircle size={15} /> Nhập
                  </Button>
                  <Button onClick={() => { setTxn({ txn_type: 'out', quantity: 0, note: '' }); setTxnFor(r); }}>
                    <ArrowUpCircle size={15} /> Xuất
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
                  setF({ ...f, resource_type: t, unit: TYPE_UNIT[t] ?? f.unit, compatible_ammo_ids: t === 'gun' ? f.compatible_ammo_ids : [] });
                }}
              >
                <option value="ammo">Đạn</option>
                <option value="gun">Súng</option>
                <option value="target">Bia</option>
                <option value="accessory">Phụ kiện</option>
              </Select>
            </div>
            <div><Label>Đơn vị</Label><Input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></div>
            <div><Label>Số lượng tồn</Label><Input type="number" value={f.current_qty} onChange={(e) => setF({ ...f, current_qty: Number(e.target.value) })} /></div>
            <div><Label>Ngưỡng cảnh báo</Label><Input type="number" value={f.min_qty} onChange={(e) => setF({ ...f, min_qty: Number(e.target.value) })} /></div>
          </div>
          {f.resource_type === 'gun' && (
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
