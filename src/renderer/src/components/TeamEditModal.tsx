import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useUpdate } from '@/lib/hooks';
import type { TeamDetailed } from '@/lib/types';
import { Button, Input, Label, Modal, Select, Textarea } from '@/components/ui';

export function TeamEditModal({
  team,
  open,
  onClose,
}: {
  team: TeamDetailed;
  open: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const update = useUpdate<TeamDetailed>('teams');
  const [form, setForm] = useState({
    name: team.name,
    description: team.description ?? '',
    status: team.status,
    season_goals: team.season_goals ?? '',
    coach_notes: team.coach_notes ?? '',
  });

  useEffect(() => {
    if (!open) return;
    setForm({
      name: team.name,
      description: team.description ?? '',
      status: team.status,
      season_goals: team.season_goals ?? '',
      coach_notes: team.coach_notes ?? '',
    });
  }, [open, team]);

  const submit = async () => {
    if (!form.name.trim()) return;
    await update.mutateAsync({
      id: team.id,
      payload: {
        name: form.name.trim(),
        description: form.description.trim() || null,
        status: form.status,
        season_goals: form.season_goals.trim() || null,
        coach_notes: form.coach_notes.trim() || null,
      },
    });
    await qc.invalidateQueries({ queryKey: ['teams', 'detail', team.id] });
    await qc.invalidateQueries({ queryKey: ['teams', 'activityLog', team.id] });
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Chỉnh sửa đội">
      <div className="space-y-4">
        <div>
          <Label>Tên đội</Label>
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div>
          <Label>Mô tả</Label>
          <Textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </div>
        <div>
          <Label>Trạng thái</Label>
          <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
            <option value="active">Hoạt động</option>
            <option value="inactive">Tạm dừng</option>
            <option value="archived">Lưu trữ</option>
          </Select>
        </div>
        <div>
          <Label>Mục tiêu mùa giải</Label>
          <Textarea
            rows={3}
            placeholder="VD: Top 3 giải quốc gia, đạt chuẩn Olympic..."
            value={form.season_goals}
            onChange={(e) => setForm({ ...form, season_goals: e.target.value })}
          />
        </div>
        <div>
          <Label>Ghi chú huấn luyện viên</Label>
          <Textarea
            rows={3}
            placeholder="Ghi chú nội bộ về đội, kế hoạch, lưu ý..."
            value={form.coach_notes}
            onChange={(e) => setForm({ ...form, coach_notes: e.target.value })}
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Hủy</Button>
          <Button variant="primary" onClick={() => void submit()} disabled={update.isPending || !form.name.trim()}>
            Lưu
          </Button>
        </div>
      </div>
    </Modal>
  );
}
