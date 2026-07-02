// Athlete detail: 3-dimension profile (performance / psychology / health).
import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Plus } from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';
import { useGet, useList, useCreate } from '@/lib/hooks';
import { ipc } from '@/lib/ipc';
import { useQuery } from '@tanstack/react-query';
import type {
  AthleteRow, DisciplineRow, PsychologyRow, HealthRow, ProgressPoint,
} from '@/lib/types';
import {
  Card, PageHeader, Button, Input, Textarea, Select, Label, Modal, Badge, Spinner, cn,
} from '@/components/ui';

type Tab = 'performance' | 'psychology' | 'health';

export function AthleteDetailPage() {
  const { id } = useParams();
  const athleteId = Number(id);
  const nav = useNavigate();
  const { data: athlete, isLoading } = useGet<AthleteRow>('athletes', athleteId);
  const [tab, setTab] = useState<Tab>('performance');

  if (isLoading) return <Spinner />;
  if (!athlete) return <p>Không tìm thấy VĐV.</p>;

  const tabs: { key: Tab; label: string }[] = [
    { key: 'performance', label: 'Thành tích' },
    { key: 'psychology', label: 'Tâm lý' },
    { key: 'health', label: 'Y sinh / Sức khỏe' },
  ];

  return (
    <div>
      <button
        className="mb-4 flex items-center gap-1 text-sm text-[var(--text-muted)] hover:text-[var(--text)]"
        onClick={() => nav('/athletes')}
      >
        <ArrowLeft size={15} /> Danh sách VĐV
      </button>
      <PageHeader
        title={athlete.full_name}
        subtitle={`${athlete.gender === 'female' ? 'Nữ' : 'Nam'} • Vào đội ${athlete.join_date || '—'}`}
      />

      <div className="mb-5 flex gap-1 border-b border-[var(--border)]">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              '-mb-px border-b-2 px-4 py-2 text-sm font-medium transition-colors',
              tab === t.key
                ? 'border-[var(--accent)] text-[var(--text)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'performance' && <PerformanceTab athleteId={athleteId} />}
      {tab === 'psychology' && <PsychologyTab athleteId={athleteId} />}
      {tab === 'health' && <HealthTab athleteId={athleteId} />}
    </div>
  );
}

function PerformanceTab({ athleteId }: { athleteId: number }) {
  const { data: disciplines } = useList<DisciplineRow>('disciplines');
  const [discId, setDiscId] = useState<number | null>(null);
  const active = discId ?? disciplines?.[0]?.id ?? null;

  const { data: points } = useQuery({
    queryKey: ['progress', athleteId, active],
    queryFn: () => ipc<ProgressPoint[]>('analytics:progress', athleteId, active),
    enabled: active != null,
  });

  return (
    <div className="space-y-4">
      <div className="w-64">
        <Label>Nội dung bắn</Label>
        <Select value={active ?? ''} onChange={(e) => setDiscId(Number(e.target.value))}>
          {disciplines?.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </Select>
      </div>
      <Card className="p-4">
        <p className="mb-3 text-sm font-medium">Biểu đồ tiến bộ</p>
        {points && points.length > 0 ? (
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={points.map((p) => ({ ...p, date: p.session_date.slice(5) }))}>
              <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
              <XAxis dataKey="date" fontSize={12} />
              <YAxis domain={['auto', 'auto']} fontSize={12} />
              <Tooltip />
              <Line type="monotone" dataKey="score" stroke="#2383e2" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <p className="py-12 text-center text-sm text-[var(--text-muted)]">Chưa có dữ liệu điểm số.</p>
        )}
      </Card>
    </div>
  );
}

function PsychologyTab({ athleteId }: { athleteId: number }) {
  const { data: rows } = useList<PsychologyRow>('athletePsychology', { athlete_id: athleteId });
  const create = useCreate<PsychologyRow>('athletePsychology');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ assessed_at: '', confidence: 5, anxiety: 5, focus: 5, motivation: 5, note: '' });

  const submit = async () => {
    await create.mutateAsync({ ...f, athlete_id: athleteId, assessed_at: f.assessed_at || new Date().toISOString().slice(0, 10) });
    setOpen(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button variant="primary" onClick={() => setOpen(true)}><Plus size={16} /> Thêm đánh giá</Button>
      </div>
      {!rows || rows.length === 0 ? (
        <p className="py-12 text-center text-sm text-[var(--text-muted)]">Chưa có đánh giá tâm lý.</p>
      ) : (
        rows.map((r) => (
          <Card key={r.id} className="p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-medium">{r.assessed_at}</span>
              <div className="flex gap-1.5">
                <Badge color="blue">Tự tin {r.confidence}</Badge>
                <Badge color="amber">Lo âu {r.anxiety}</Badge>
                <Badge color="green">Tập trung {r.focus}</Badge>
                <Badge color="blue">Động lực {r.motivation}</Badge>
              </div>
            </div>
            {r.note && <p className="text-sm text-[var(--text-muted)]">{r.note}</p>}
          </Card>
        ))
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Đánh giá tâm lý">
        <div className="space-y-3">
          <div><Label>Ngày đánh giá</Label><Input type="date" value={f.assessed_at} onChange={(e) => setF({ ...f, assessed_at: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            {(['confidence', 'anxiety', 'focus', 'motivation'] as const).map((k) => (
              <div key={k}>
                <Label>{{ confidence: 'Tự tin', anxiety: 'Lo âu', focus: 'Tập trung', motivation: 'Động lực' }[k]} (1-10)</Label>
                <Input type="number" min={1} max={10} value={f[k]} onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })} />
              </div>
            ))}
          </div>
          <div><Label>Ghi chú</Label><Textarea rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setOpen(false)}>Hủy</Button>
            <Button variant="primary" onClick={submit}>Lưu</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function HealthTab({ athleteId }: { athleteId: number }) {
  const { data: rows } = useList<HealthRow>('athleteHealth', { athlete_id: athleteId });
  const create = useCreate<HealthRow>('athleteHealth');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ recorded_at: '', height: '', weight: '', resting_hr: '', injury_status: '', health_note: '' });

  const submit = async () => {
    await create.mutateAsync({
      athlete_id: athleteId,
      recorded_at: f.recorded_at || new Date().toISOString().slice(0, 10),
      height: f.height ? Number(f.height) : null,
      weight: f.weight ? Number(f.weight) : null,
      resting_hr: f.resting_hr ? Number(f.resting_hr) : null,
      injury_status: f.injury_status || null,
      health_note: f.health_note || null,
    });
    setOpen(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button variant="primary" onClick={() => setOpen(true)}><Plus size={16} /> Thêm bản ghi</Button>
      </div>
      {!rows || rows.length === 0 ? (
        <p className="py-12 text-center text-sm text-[var(--text-muted)]">Chưa có dữ liệu sức khỏe.</p>
      ) : (
        rows.map((r) => (
          <Card key={r.id} className="p-4">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-sm font-medium">{r.recorded_at}</span>
              {r.injury_status && <Badge color="red">{r.injury_status}</Badge>}
            </div>
            <div className="flex gap-4 text-sm text-[var(--text-muted)]">
              {r.height && <span>Cao: {r.height}cm</span>}
              {r.weight && <span>Nặng: {r.weight}kg</span>}
              {r.resting_hr && <span>Nhịp tim: {r.resting_hr}bpm</span>}
            </div>
            {r.health_note && <p className="mt-1 text-sm text-[var(--text-muted)]">{r.health_note}</p>}
          </Card>
        ))
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Bản ghi y sinh / sức khỏe">
        <div className="space-y-3">
          <div><Label>Ngày ghi nhận</Label><Input type="date" value={f.recorded_at} onChange={(e) => setF({ ...f, recorded_at: e.target.value })} /></div>
          <div className="grid grid-cols-3 gap-3">
            <div><Label>Chiều cao (cm)</Label><Input type="number" value={f.height} onChange={(e) => setF({ ...f, height: e.target.value })} /></div>
            <div><Label>Cân nặng (kg)</Label><Input type="number" value={f.weight} onChange={(e) => setF({ ...f, weight: e.target.value })} /></div>
            <div><Label>Nhịp tim nghỉ</Label><Input type="number" value={f.resting_hr} onChange={(e) => setF({ ...f, resting_hr: e.target.value })} /></div>
          </div>
          <div><Label>Tình trạng chấn thương</Label><Input value={f.injury_status} onChange={(e) => setF({ ...f, injury_status: e.target.value })} placeholder="Không / mô tả" /></div>
          <div><Label>Ghi chú</Label><Textarea rows={2} value={f.health_note} onChange={(e) => setF({ ...f, health_note: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setOpen(false)}>Hủy</Button>
            <Button variant="primary" onClick={submit}>Lưu</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
