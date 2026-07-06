// Tab Điểm trong Quản lý đội — form đánh giá VĐV theo kỳ (giống Cột điểm).
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useAppDialog } from '@/lib/app-dialog';
import { Button, Modal, Select, Label, Input, Textarea, Spinner, EmptyState } from '@/components/ui';
import { TeamScoreSheet } from '@/components/TeamScoreSheet';
import type { ScoreFormRow } from '@/lib/types';

export function TeamScoresTab({ teamId, teamName }: { teamId: number; teamName: string }) {
  const qc = useQueryClient();
  const { confirm } = useAppDialog();
  const [selectedFormId, setSelectedFormId] = useState<number>(0);
  const [formModal, setFormModal] = useState(false);
  const [editForm, setEditForm] = useState<ScoreFormRow | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formNote, setFormNote] = useState('');

  const { data: forms, isLoading } = useQuery({
    queryKey: ['scoreForms', 'team', teamId],
    queryFn: async () => {
      const list = await ipc<ScoreFormRow[]>('scoreForms:list', { team_id: teamId });
      if (list.length > 0) return list;
      const created = await ipc<ScoreFormRow>('scoreForms:create', {
        team_id: teamId,
        title: 'Đánh giá VĐV thường kỳ',
        note: null,
      });
      return [created];
    },
    enabled: teamId > 0,
  });

  useEffect(() => {
    if (!forms?.length) return;
    if (!selectedFormId || !forms.some((f) => f.id === selectedFormId)) {
      setSelectedFormId(forms[0].id);
    }
  }, [forms, selectedFormId]);

  const activeForm = forms?.find((f) => f.id === selectedFormId);

  const openCreateForm = () => {
    setEditForm(null);
    setFormTitle('');
    setFormNote('');
    setFormModal(true);
  };

  const openEditForm = () => {
    if (!activeForm) return;
    setEditForm(activeForm);
    setFormTitle(activeForm.title);
    setFormNote(activeForm.note ?? '');
    setFormModal(true);
  };

  const saveForm = async () => {
    if (!formTitle.trim()) return;
    if (editForm) {
      await ipc('scoreForms:update', editForm.id, {
        title: formTitle.trim(),
        team_id: teamId,
        note: formNote.trim() || null,
      });
    } else {
      const created = await ipc<ScoreFormRow>('scoreForms:create', {
        title: formTitle.trim(),
        team_id: teamId,
        note: formNote.trim() || null,
      });
      setSelectedFormId(created.id);
    }
    await qc.invalidateQueries({ queryKey: ['scoreForms', 'team', teamId] });
    await qc.invalidateQueries({ queryKey: ['scoreForms'] });
    setFormModal(false);
  };

  const deleteForm = async () => {
    if (!activeForm) return;
    if (!(await confirm({
      message: `Xóa form "${activeForm.title}"? Tất cả cột điểm và điểm đã nhập sẽ bị xóa.`,
      danger: true,
      confirmLabel: 'Xóa',
    }))) return;
    await ipc('scoreForms:delete', activeForm.id);
    setSelectedFormId(0);
    await qc.invalidateQueries({ queryKey: ['scoreForms', 'team', teamId] });
    await qc.invalidateQueries({ queryKey: ['scoreForms'] });
    await qc.invalidateQueries({ queryKey: ['scoreForms:columns'] });
    await qc.invalidateQueries({ queryKey: ['athleteScores'] });
  };

  if (isLoading) return <Spinner />;
  if (!forms?.length) {
    return (
      <EmptyState
        title="Chưa có form điểm"
        hint="Tạo form đánh giá để nhập điểm VĐV theo kỳ."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {forms.length > 1 && (
          <Select
            className="min-w-[12rem]"
            value={selectedFormId}
            onChange={(e) => setSelectedFormId(Number(e.target.value))}
          >
            {forms.map((f) => (
              <option key={f.id} value={f.id}>{f.title}</option>
            ))}
          </Select>
        )}
        <Button onClick={openCreateForm}><Plus size={14} /> Thêm form</Button>
        <Button variant="ghost" onClick={openEditForm} disabled={!activeForm}>
          <Pencil size={14} /> Sửa form
        </Button>
        <Button variant="danger" onClick={() => void deleteForm()} disabled={!activeForm}>
          <Trash2 size={14} /> Xóa form
        </Button>
      </div>

      {activeForm && (
        <TeamScoreSheet
          formId={activeForm.id}
          teamId={teamId}
          formTitle={activeForm.title}
          formNote={activeForm.note}
          teamName={teamName}
        />
      )}

      <Modal
        open={formModal}
        onClose={() => setFormModal(false)}
        title={editForm ? 'Sửa form điểm' : 'Thêm form điểm'}
      >
        <div className="space-y-3">
          <div>
            <Label>Tên form</Label>
            <Input
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="VD: Đánh giá VĐV thường kỳ"
            />
          </div>
          <div>
            <Label>Ghi chú</Label>
            <Textarea rows={2} value={formNote} onChange={(e) => setFormNote(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setFormModal(false)}>Hủy</Button>
            <Button variant="primary" onClick={() => void saveForm()} disabled={!formTitle.trim()}>
              {editForm ? 'Lưu' : 'Tạo form'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
