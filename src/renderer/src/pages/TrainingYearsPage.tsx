import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { CalendarRange, Plus, Trash2 } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useAppDialog } from '@/lib/app-dialog';
import { invalidateEntityDomain } from '@/lib/query-invalidation';
import type { TrainingYearRow } from '@/lib/types';
import { Button, Card, EmptyState, Input, Label, Modal, PageHeader, Spinner } from '@/components/ui';

export function TrainingYearsPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { confirm } = useAppDialog();
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [error, setError] = useState('');
  const { data = [], isLoading } = useQuery({
    queryKey: ['trainingYears', 'listWithStats'],
    queryFn: () => ipc<TrainingYearRow[]>('trainingYears:listWithStats'),
  });
  const create = useMutation({
    mutationFn: (value: number) => ipc<TrainingYearRow>('trainingYears:create', { year: value }),
    onSuccess: async (created) => {
      invalidateEntityDomain(qc, 'trainingYears');
      setOpen(false);
      nav(`/plans/year/${created.id}`);
    },
    onError: (e: Error) => setError(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: number) => ipc('trainingYears:delete', id),
    onSuccess: () => invalidateEntityDomain(qc, 'trainingYears'),
    onError: (e: Error) => setError(e.message),
  });

  const submit = () => {
    setError('');
    const value = Number(year);
    if (!/^\d{4}$/.test(year) || value < 1900 || value > 9999) {
      setError('Năm phải gồm 4 chữ số');
      return;
    }
    create.mutate(value);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Giáo án & Kế hoạch"
        subtitle="Chọn năm trước khi quản lý giáo án, kế hoạch và kế hoạch đạn"
        actions={<Button variant="primary" onClick={() => { setError(''); setOpen(true); }}><Plus size={16} /> Thêm năm</Button>}
      />
      {isLoading ? <Spinner /> : data.length === 0 ? (
        <EmptyState title="Chưa có năm" hint="Tạo năm đầu tiên để bắt đầu quản lý kế hoạch" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((item) => {
            const hasData = item.plan_count + item.competition_count + item.period_count > 0;
            return (
              <Card key={item.id} className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xl font-bold"><CalendarRange size={20} className="text-[var(--accent)]" /> Năm {item.year}</div>
                    <p className="mt-2 text-sm text-[var(--text-muted)]">
                      {item.plan_count} giáo án · {item.competition_count} giải · {item.period_count} kế hoạch
                    </p>
                  </div>
                  <button
                    type="button"
                    title={hasData ? 'Phải xóa dữ liệu trong năm trước' : 'Xóa năm'}
                    disabled={hasData || remove.isPending}
                    className="rounded p-1.5 text-[var(--text-muted)] hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-35"
                    onClick={() => void (async () => {
                      if (await confirm({ message: `Xóa năm ${item.year}?`, danger: true, confirmLabel: 'Xóa' })) remove.mutate(item.id);
                    })()}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                <Button className="mt-4 w-full" variant="primary" onClick={() => nav(`/plans/year/${item.id}`)}>Mở năm</Button>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Thêm năm">
        <div className="space-y-3">
          <div><Label>Năm</Label><Input value={year} inputMode="numeric" maxLength={4} onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))} autoFocus /></div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2"><Button onClick={() => setOpen(false)}>Hủy</Button><Button variant="primary" disabled={create.isPending} onClick={submit}>Tạo năm</Button></div>
        </div>
      </Modal>
    </div>
  );
}
