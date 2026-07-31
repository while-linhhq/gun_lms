import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ipc } from '@/lib/ipc';
import type { TrainingPlanRow, TrainingYearRow } from '@/lib/types';
import { Button, EmptyState, Label, Modal, Select } from '@/components/ui';

export function CopyPlanModal({
  planId,
  sourceYearId,
  open,
  onClose,
}: {
  planId: number;
  sourceYearId: number;
  open: boolean;
  onClose: () => void;
}) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [targetYearId, setTargetYearId] = useState(0);
  const [error, setError] = useState('');
  const { data: years = [] } = useQuery({
    queryKey: ['trainingYears', 'listWithStats'],
    queryFn: () => ipc<TrainingYearRow[]>('trainingYears:listWithStats'),
    enabled: open,
  });
  const targets = years.filter((year) => year.id !== sourceYearId);
  const copy = useMutation({
    mutationFn: () => ipc<TrainingPlanRow>('trainingPlans:copyToYear', planId, targetYearId),
    onSuccess: async (created) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['trainingPlans'] }),
        qc.invalidateQueries({ queryKey: ['trainingYears'] }),
      ]);
      onClose();
      nav(`/plans/library/${created.id}?yearId=${created.year_id}`);
    },
    onError: (e: Error) => setError(e.message),
  });

  return (
    <Modal open={open} onClose={onClose} title="Copy giáo án sang năm">
      {targets.length === 0 ? (
        <EmptyState title="Chưa có năm đích" hint="Tạo thêm năm trước khi copy giáo án." />
      ) : (
        <div className="space-y-3">
          <div>
            <Label>Năm đích</Label>
            <Select value={targetYearId} onChange={(e) => { setTargetYearId(Number(e.target.value)); setError(''); }}>
              <option value={0}>— Chọn năm —</option>
              {targets.map((year) => <option key={year.id} value={year.id}>{year.year}</option>)}
            </Select>
          </div>
          <p className="text-xs text-[var(--text-muted)]">Nội dung và file đính kèm được copy độc lập. Vị trí gán trong giải/giai đoạn không được copy.</p>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2"><Button onClick={onClose}>Hủy</Button><Button variant="primary" disabled={!targetYearId || copy.isPending} onClick={() => copy.mutate()}>Sao chép</Button></div>
        </div>
      )}
    </Modal>
  );
}
