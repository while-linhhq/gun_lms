// Athletes list: CRUD + navigate to detail.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { useList, useCreate, useRemove } from '@/lib/hooks';
import type { AthleteRow } from '@/lib/types';
import {
  Card, PageHeader, Button, Input, Select, Label, Modal, Badge, Spinner, EmptyState,
} from '@/components/ui';

export function AthletesPage() {
  const nav = useNavigate();
  const { data: athletes, isLoading } = useList<AthleteRow>('athletes');
  const create = useCreate<AthleteRow>('athletes');
  const remove = useRemove('athletes');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ full_name: '', gender: 'male', join_date: '', phone: '' });

  const submit = async () => {
    if (!form.full_name.trim()) return;
    await create.mutateAsync({ ...form, status: 'active' });
    setForm({ full_name: '', gender: 'male', join_date: '', phone: '' });
    setOpen(false);
  };

  if (isLoading) return <Spinner />;

  return (
    <div>
      <PageHeader
        title="Vận động viên"
        subtitle="Quản lý hồ sơ, thành tích, tâm lý và sức khỏe"
        actions={
          <Button variant="primary" onClick={() => setOpen(true)}>
            <Plus size={16} /> Thêm VĐV
          </Button>
        }
      />

      {!athletes || athletes.length === 0 ? (
        <EmptyState title="Chưa có vận động viên" hint="Thêm VĐV đầu tiên để bắt đầu." />
      ) : (
        <Card>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-left text-xs text-[var(--text-muted)]">
                <th className="px-4 py-2 font-medium">Họ tên</th>
                <th className="px-4 py-2 font-medium">Giới tính</th>
                <th className="px-4 py-2 font-medium">Ngày vào</th>
                <th className="px-4 py-2 font-medium">Trạng thái</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {athletes.map((a) => (
                <tr
                  key={a.id}
                  className="cursor-pointer border-b border-[var(--border)] last:border-0 hover:bg-[var(--bg-subtle)]"
                  onClick={() => nav(`/athletes/${a.id}`)}
                >
                  <td className="px-4 py-2.5 font-medium">{a.full_name}</td>
                  <td className="px-4 py-2.5 text-[var(--text-muted)]">
                    {a.gender === 'female' ? 'Nữ' : 'Nam'}
                  </td>
                  <td className="px-4 py-2.5 text-[var(--text-muted)]">{a.join_date || '—'}</td>
                  <td className="px-4 py-2.5">
                    <Badge color={a.status === 'active' ? 'green' : 'gray'}>
                      {a.status === 'active' ? 'Đang tập' : 'Nghỉ'}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      className="text-[var(--text-muted)] hover:text-red-600"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirm(`Xóa VĐV "${a.full_name}"?`)) remove.mutate(a.id);
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Thêm vận động viên">
        <div className="space-y-3">
          <div>
            <Label>Họ và tên</Label>
            <Input
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              placeholder="Nguyễn Văn A"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Giới tính</Label>
              <Select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option value="male">Nam</option>
                <option value="female">Nữ</option>
              </Select>
            </div>
            <div>
              <Label>Ngày vào đội</Label>
              <Input type="date" value={form.join_date} onChange={(e) => setForm({ ...form, join_date: e.target.value })} />
            </div>
          </div>
          <div>
            <Label>Số điện thoại</Label>
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setOpen(false)}>Hủy</Button>
            <Button variant="primary" onClick={submit} disabled={create.isPending}>
              Lưu
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
