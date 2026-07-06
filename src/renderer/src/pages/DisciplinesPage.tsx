// Disciplines: user-created shooting events (like courses of a class).
import { useState } from 'react';
import { Plus, Trash2, Crosshair, Pencil } from 'lucide-react';
import { useList, useCreate, useUpdate, useRemove } from '@/lib/hooks';
import type { DisciplineRow, TeamRow } from '@/lib/types';
import {
  Card, PageHeader, Button, Input, Select, Label, Modal, Badge, Spinner, EmptyState,
} from '@/components/ui';

const EMPTY = {
  team_id: 0, name: '', distance_m: 10, series_count: 6, shots_per_series: 10,
  max_score: 600, scoring_type: 'decimal',
};

export function DisciplinesPage() {
  const { data, isLoading } = useList<DisciplineRow>('disciplines');
  const { data: teams = [] } = useList<TeamRow>('teams');
  const create = useCreate<DisciplineRow>('disciplines');
  const update = useUpdate<DisciplineRow>('disciplines');
  const remove = useRemove('disciplines');
  const [open, setOpen] = useState(false);
  const [editDiscipline, setEditDiscipline] = useState<DisciplineRow | null>(null);
  const [f, setF] = useState(EMPTY);

  const resetForm = () => {
    setF(EMPTY);
    setEditDiscipline(null);
  };

  const openCreate = () => {
    resetForm();
    setOpen(true);
  };

  const openEdit = (d: DisciplineRow) => {
    setEditDiscipline(d);
    setF({
      team_id: d.team_id ?? 0,
      name: d.name,
      distance_m: d.distance_m ?? 10,
      series_count: d.series_count ?? 6,
      shots_per_series: d.shots_per_series ?? 10,
      max_score: d.max_score ?? 600,
      scoring_type: d.scoring_type ?? 'decimal',
    });
    setOpen(true);
  };

  const submit = async () => {
    if (!f.name.trim()) return;
    const payload = {
      ...f,
      team_id: f.team_id || null,
      is_active: editDiscipline?.is_active ?? 1,
    };
    if (editDiscipline) {
      await update.mutateAsync({ id: editDiscipline.id, payload });
    } else {
      await create.mutateAsync(payload);
    }
    resetForm();
    setOpen(false);
  };

  const teamName = (teamId: number | null) =>
    teams.find((t) => t.id === teamId)?.name;

  return (
    <div>
      <PageHeader
        title="Nội dung bắn"
        subtitle="Tự tạo các nội dung như quản lý khóa học — mỗi nội dung có cấu hình riêng"
        actions={<Button variant="primary" onClick={openCreate}><Plus size={16} /> Thêm nội dung</Button>}
      />
      {isLoading ? (
        <Spinner />
      ) : !data || data.length === 0 ? (
        <EmptyState title="Chưa có nội dung bắn" hint="Tạo nội dung đầu tiên (VD: 10m súng ngắn hơi)" />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {data.map((d) => (
            <Card key={d.id} className="flex items-start justify-between p-4">
              <div>
                <div className="flex items-center gap-2">
                  <Crosshair size={16} className="text-[var(--accent)]" />
                  <span className="font-medium">{d.name}</span>
                </div>
                {d.team_id && (
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">{teamName(d.team_id)}</p>
                )}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge>{d.distance_m}m</Badge>
                  <Badge color="blue">{d.series_count} loạt × {d.shots_per_series} viên</Badge>
                  <Badge color="green">Tối đa {d.max_score}</Badge>
                  <Badge color="amber">{d.scoring_type === 'decimal' ? 'Thập phân' : 'Nguyên'}</Badge>
                </div>
              </div>
              <div className="flex gap-1">
                <button
                  type="button"
                  className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
                  onClick={() => openEdit(d)}
                >
                  <Pencil size={15} />
                </button>
                <button
                  type="button"
                  className="rounded p-1 text-[var(--text-muted)] hover:text-red-600"
                  onClick={() => remove.mutate(d.id)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal
        open={open}
        onClose={() => { setOpen(false); resetForm(); }}
        title={editDiscipline ? 'Sửa nội dung bắn' : 'Thêm nội dung bắn'}
      >
        <div className="space-y-3">
          <div><Label>Tên nội dung</Label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="10m súng ngắn hơi" /></div>
          <div>
            <Label>Đội <span className="text-[var(--ring-red)]">*</span></Label>
            <Select value={f.team_id} onChange={(e) => setF({ ...f, team_id: Number(e.target.value) })}>
              <option value={0}>— Chọn đội —</option>
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Cự ly (m)</Label><Input type="number" value={f.distance_m} onChange={(e) => setF({ ...f, distance_m: Number(e.target.value) })} /></div>
            <div><Label>Điểm tối đa</Label><Input type="number" value={f.max_score} onChange={(e) => setF({ ...f, max_score: Number(e.target.value) })} /></div>
            <div><Label>Số loạt</Label><Input type="number" value={f.series_count} onChange={(e) => setF({ ...f, series_count: Number(e.target.value) })} /></div>
            <div><Label>Số viên / loạt</Label><Input type="number" value={f.shots_per_series} onChange={(e) => setF({ ...f, shots_per_series: Number(e.target.value) })} /></div>
          </div>
          <div>
            <Label>Kiểu điểm</Label>
            <Select value={f.scoring_type} onChange={(e) => setF({ ...f, scoring_type: e.target.value })}>
              <option value="decimal">Thập phân (10.9)</option>
              <option value="integer">Số nguyên (10)</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => { setOpen(false); resetForm(); }}>Hủy</Button>
            <Button variant="primary" onClick={() => void submit()} disabled={!f.name.trim() || !f.team_id}>
              {editDiscipline ? 'Lưu' : 'Tạo'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
