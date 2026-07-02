// Sessions list: create a training session, drill into records.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Target, ChevronRight } from 'lucide-react';
import { useList, useCreate } from '@/lib/hooks';
import type { SessionRow, DisciplineRow } from '@/lib/types';
import {
  Card, PageHeader, Button, Input, Select, Label, Modal, Badge, Spinner, EmptyState,
} from '@/components/ui';

export function SessionsPage() {
  const nav = useNavigate();
  const { data, isLoading } = useList<SessionRow>('sessions');
  const { data: disciplines } = useList<DisciplineRow>('disciplines');
  const create = useCreate<SessionRow>('sessions');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ session_date: '', discipline_id: 0, location: '', title: '' });

  const discName = (id: number | null) => disciplines?.find((d) => d.id === id)?.name ?? '—';

  const submit = async () => {
    const date = f.session_date || new Date().toISOString().slice(0, 10);
    const created = await create.mutateAsync({
      session_date: date,
      discipline_id: f.discipline_id || null,
      location: f.location,
      title: f.title || `Buổi tập ${date}`,
    });
    setOpen(false);
    setF({ session_date: '', discipline_id: 0, location: '', title: '' });
    if (created?.id) nav(`/sessions/${created.id}`);
  };

  return (
    <div>
      <PageHeader
        title="Buổi tập"
        subtitle="Ghi nhận kết quả, điểm số, ảnh xác nhận và nhận xét cho từng VĐV"
        actions={<Button variant="primary" onClick={() => setOpen(true)}><Plus size={16} /> Tạo buổi tập</Button>}
      />
      {isLoading ? (
        <Spinner />
      ) : !data || data.length === 0 ? (
        <EmptyState title="Chưa có buổi tập" hint="Tạo buổi tập đầu tiên để bắt đầu ghi nhận" />
      ) : (
        <div className="space-y-2">
          {data.map((s) => (
            <Card
              key={s.id}
              className="flex cursor-pointer items-center justify-between p-4 hover:bg-[var(--bg-subtle)]"
              // eslint-disable-next-line
            >
              <div className="flex items-center gap-3" onClick={() => nav(`/sessions/${s.id}`)}>
                <Target size={18} className="text-[var(--text-muted)]" />
                <div>
                  <div className="font-medium">{s.title}</div>
                  <div className="text-sm text-[var(--text-muted)]">
                    {s.session_date} • {discName(s.discipline_id)}
                    {s.location ? ` • ${s.location}` : ''}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2" onClick={() => nav(`/sessions/${s.id}`)}>
                <Badge color="blue">Chi tiết</Badge>
                <ChevronRight size={16} className="text-[var(--text-muted)]" />
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Tạo buổi tập">
        <div className="space-y-3">
          <div><Label>Tiêu đề</Label><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Buổi tập sáng" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Ngày</Label><Input type="date" value={f.session_date} onChange={(e) => setF({ ...f, session_date: e.target.value })} /></div>
            <div>
              <Label>Nội dung</Label>
              <Select value={f.discipline_id} onChange={(e) => setF({ ...f, discipline_id: Number(e.target.value) })}>
                <option value={0}>— Chọn —</option>
                {disciplines?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </div>
          </div>
          <div><Label>Địa điểm</Label><Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="Trường bắn" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setOpen(false)}>Hủy</Button>
            <Button variant="primary" onClick={submit}>Tạo & nhập kết quả</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
