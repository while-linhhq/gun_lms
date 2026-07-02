// Resources: inventory (ammo, guns) with in/out transactions.
import { useState } from 'react';
import { Plus, Trash2, Boxes, ArrowDownCircle, ArrowUpCircle } from 'lucide-react';
import { useList, useCreate, useRemove, useInvalidate } from '@/lib/hooks';
import { ipc } from '@/lib/ipc';
import type { ResourceRow } from '@/lib/types';
import {
  Card, PageHeader, Button, Input, Select, Label, Modal, Badge, Spinner, EmptyState,
} from '@/components/ui';

const TYPE_LABEL: Record<string, string> = {
  ammo: 'Đạn', gun: 'Súng', target: 'Bia', accessory: 'Phụ kiện',
};

export function ResourcesPage() {
  const { data, isLoading } = useList<ResourceRow>('resources');
  const create = useCreate<ResourceRow>('resources');
  const remove = useRemove('resources');
  const invalidate = useInvalidate();
  const [open, setOpen] = useState(false);
  const [txnFor, setTxnFor] = useState<ResourceRow | null>(null);
  const [f, setF] = useState({ name: '', resource_type: 'ammo', unit: 'viên', current_qty: 0, min_qty: 0 });
  const [txn, setTxn] = useState({ txn_type: 'in', quantity: 0, note: '' });

  const submit = async () => {
    if (!f.name.trim()) return;
    await create.mutateAsync(f);
    setF({ name: '', resource_type: 'ammo', unit: 'viên', current_qty: 0, min_qty: 0 });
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
        title="Quản lý tài nguyên"
        subtitle="Kho đạn, súng và thiết bị — nhập/xuất và cảnh báo tồn thấp"
        actions={<Button variant="primary" onClick={() => setOpen(true)}><Plus size={16} /> Thêm tài nguyên</Button>}
      />
      {isLoading ? (
        <Spinner />
      ) : !data || data.length === 0 ? (
        <EmptyState title="Kho trống" hint="Thêm đạn, súng hoặc thiết bị" />
      ) : (
        <div className="space-y-2">
          {data.map((r) => {
            const low = r.min_qty != null && r.min_qty > 0 && r.current_qty <= r.min_qty;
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

      <Modal open={open} onClose={() => setOpen(false)} title="Thêm tài nguyên">
        <div className="space-y-3">
          <div><Label>Tên</Label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Đạn 4.5mm" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Loại</Label>
              <Select value={f.resource_type} onChange={(e) => setF({ ...f, resource_type: e.target.value })}>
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
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setOpen(false)}>Hủy</Button>
            <Button variant="primary" onClick={submit}>Lưu</Button>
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
