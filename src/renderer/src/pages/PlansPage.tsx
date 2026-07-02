// Plans: training plan library + period plans (year/month/week).
import { useState } from 'react';
import { Plus, Trash2, BookOpen, CalendarRange } from 'lucide-react';
import { useList, useCreate, useRemove } from '@/lib/hooks';
import type { TrainingPlanRow, PlanPeriodRow, DisciplineRow } from '@/lib/types';
import {
  Card, PageHeader, Button, Input, Textarea, Select, Label, Modal, Badge, Spinner, EmptyState,
} from '@/components/ui';

const PERIOD_LABEL: Record<string, string> = { year: 'Năm', month: 'Tháng', week: 'Tuần' };

export function PlansPage() {
  const [tab, setTab] = useState<'library' | 'period'>('library');
  return (
    <div>
      <PageHeader title="Giáo án & Kế hoạch" subtitle="Thư viện giáo án và kế hoạch năm/tháng/tuần" />
      <div className="mb-4 flex gap-1 border-b border-[var(--border)]">
        <TabBtn active={tab === 'library'} onClick={() => setTab('library')}>Thư viện giáo án</TabBtn>
        <TabBtn active={tab === 'period'} onClick={() => setTab('period')}>Kế hoạch</TabBtn>
      </div>
      {tab === 'library' ? <LibraryTab /> : <PeriodTab />}
    </div>
  );
}

function TabBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${active ? 'border-[var(--accent)] text-[var(--text)]' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'}`}
    >
      {children}
    </button>
  );
}

function LibraryTab() {
  const { data, isLoading } = useList<TrainingPlanRow>('trainingPlans');
  const { data: disciplines } = useList<DisciplineRow>('disciplines');
  const create = useCreate<TrainingPlanRow>('trainingPlans');
  const remove = useRemove('trainingPlans');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: '', content: '', discipline_id: 0, tags: '' });

  const submit = async () => {
    if (!f.title.trim()) return;
    await create.mutateAsync({ ...f, discipline_id: f.discipline_id || null });
    setF({ title: '', content: '', discipline_id: 0, tags: '' });
    setOpen(false);
  };

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button variant="primary" onClick={() => setOpen(true)}><Plus size={16} /> Thêm giáo án</Button>
      </div>
      {isLoading ? <Spinner /> : !data || data.length === 0 ? (
        <EmptyState title="Chưa có giáo án" hint="Tạo giáo án đầu tiên" />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {data.map((p) => (
            <Card key={p.id} className="p-4">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2 font-medium"><BookOpen size={15} className="text-[var(--accent)]" />{p.title}</div>
                <button className="text-[var(--text-muted)] hover:text-red-600" onClick={() => remove.mutate(p.id)}><Trash2 size={14} /></button>
              </div>
              {p.content && <p className="mt-2 line-clamp-3 text-sm text-[var(--text-muted)]">{p.content}</p>}
              {p.tags && <div className="mt-2 flex flex-wrap gap-1">{p.tags.split(',').map((t) => <Badge key={t}>{t.trim()}</Badge>)}</div>}
            </Card>
          ))}
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Thêm giáo án">
        <div className="space-y-3">
          <div><Label>Tiêu đề</Label><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          <div>
            <Label>Nội dung áp dụng</Label>
            <Select value={f.discipline_id} onChange={(e) => setF({ ...f, discipline_id: Number(e.target.value) })}>
              <option value={0}>— Không gắn —</option>
              {disciplines?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </div>
          <div><Label>Nội dung giáo án</Label><Textarea rows={5} value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} /></div>
          <div><Label>Tags (phân cách bằng dấu phẩy)</Label><Input value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} placeholder="cơ bản, kỹ thuật" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setOpen(false)}>Hủy</Button>
            <Button variant="primary" onClick={submit}>Lưu</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function PeriodTab() {
  const { data, isLoading } = useList<PlanPeriodRow>('plansPeriod');
  const create = useCreate<PlanPeriodRow>('plansPeriod');
  const remove = useRemove('plansPeriod');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ period_type: 'month', period_start: '', period_end: '', title: '', content: '' });

  const submit = async () => {
    if (!f.title.trim()) return;
    await create.mutateAsync(f);
    setF({ period_type: 'month', period_start: '', period_end: '', title: '', content: '' });
    setOpen(false);
  };

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button variant="primary" onClick={() => setOpen(true)}><Plus size={16} /> Thêm kế hoạch</Button>
      </div>
      {isLoading ? <Spinner /> : !data || data.length === 0 ? (
        <EmptyState title="Chưa có kế hoạch" hint="Tạo kế hoạch năm/tháng/tuần" />
      ) : (
        <div className="space-y-2">
          {data.map((p) => (
            <Card key={p.id} className="flex items-start justify-between p-4">
              <div>
                <div className="flex items-center gap-2 font-medium">
                  <CalendarRange size={15} className="text-[var(--accent)]" />{p.title}
                  <Badge color="blue">{PERIOD_LABEL[p.period_type] ?? p.period_type}</Badge>
                </div>
                <div className="mt-1 text-xs text-[var(--text-muted)]">{p.period_start} → {p.period_end}</div>
                {p.content && <p className="mt-2 text-sm text-[var(--text-muted)]">{p.content}</p>}
              </div>
              <button className="text-[var(--text-muted)] hover:text-red-600" onClick={() => remove.mutate(p.id)}><Trash2 size={14} /></button>
            </Card>
          ))}
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Thêm kế hoạch">
        <div className="space-y-3">
          <div><Label>Tiêu đề</Label><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          <div>
            <Label>Loại kỳ</Label>
            <Select value={f.period_type} onChange={(e) => setF({ ...f, period_type: e.target.value })}>
              <option value="year">Năm</option>
              <option value="month">Tháng</option>
              <option value="week">Tuần</option>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Từ ngày</Label><Input type="date" value={f.period_start} onChange={(e) => setF({ ...f, period_start: e.target.value })} /></div>
            <div><Label>Đến ngày</Label><Input type="date" value={f.period_end} onChange={(e) => setF({ ...f, period_end: e.target.value })} /></div>
          </div>
          <div><Label>Nội dung</Label><Textarea rows={4} value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setOpen(false)}>Hủy</Button>
            <Button variant="primary" onClick={submit}>Lưu</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
