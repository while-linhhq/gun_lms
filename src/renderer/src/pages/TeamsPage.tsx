// Teams page: card grid with stats + create team modal.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Users, Target, CalendarDays, Search, Trash2 } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useList } from '@/lib/hooks';
import { useAppDialog } from '@/lib/app-dialog';
import type { AthleteRow, TeamDetailed } from '@/lib/types';
import {
  Card, PageHeader, Button, Input, Label, Textarea, Modal, Badge, Spinner, EmptyState, Select,
} from '@/components/ui';
import { DatePicker } from '@/components/DatePicker';

export function TeamsPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { confirm } = useAppDialog();
  const { data: teams, isLoading } = useQuery({
    queryKey: ['teams', 'listDetailed'],
    queryFn: () => ipc<TeamDetailed[]>('teams:listDetailed'),
  });
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');

  const filtered = (teams ?? []).filter((t) =>
    !q || t.name.toLowerCase().includes(q.toLowerCase()),
  );

  const removeTeam = async (team: TeamDetailed, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!(await confirm({
      title: 'Xóa đội',
      message: `Xóa đội "${team.name}"?\n\nToàn bộ thành viên, buổi tập, nội dung bắn và form điểm gắn với đội này sẽ bị xóa. Thao tác không thể hoàn tác.`,
      danger: true,
      confirmLabel: 'Xóa đội',
    }))) return;
    await ipc('teams:delete', team.id);
    await qc.invalidateQueries({ queryKey: ['teams'] });
    await qc.invalidateQueries({ queryKey: ['disciplines'] });
    await qc.invalidateQueries({ queryKey: ['sessions'] });
    await qc.invalidateQueries({ queryKey: ['scoreForms'] });
    await qc.invalidateQueries({ queryKey: ['scheduleEvents'] });
  };

  if (isLoading) return <Spinner />;

  const summary = {
    total: teams?.length ?? 0,
    active: teams?.filter((t) => t.status === 'active').length ?? 0,
    totalMembers: teams?.reduce((s, t) => s + t.member_count, 0) ?? 0,
    totalSessions: teams?.reduce((s, t) => s + t.session_count, 0) ?? 0,
  };

  return (
    <div>
      <PageHeader
        title="Quản lý đội"
        subtitle="Thành viên và buổi tập"
        actions={
          <Button variant="primary" onClick={() => setOpen(true)}>
            <Plus size={16} /> Tạo đội mới
          </Button>
        }
      />

      {/* Summary strip */}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <MiniStat icon={Users} color="var(--ring-blue)" label="Tổng đội" value={summary.total} />
        <MiniStat icon={Target} color="var(--ring-green)" label="Đang hoạt động" value={summary.active} />
        <MiniStat icon={Users} color="var(--gold-deep)" label="Tổng VĐV" value={summary.totalMembers} />
        <MiniStat icon={CalendarDays} color="var(--ring-red)" label="Tổng buổi tập" value={summary.totalSessions} />
      </div>

      {/* Search */}
      <div className="mb-4">
        <div className="relative max-w-sm">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-faint)]" />
          <Input
            className="pl-9"
            placeholder="Tìm đội..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={q ? 'Không tìm thấy đội' : 'Chưa có đội nào'}
          hint={q ? 'Thử từ khóa khác.' : 'Tạo đội đầu tiên để bắt đầu quản lý.'}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((t) => (
            <Card
              key={t.id}
              className="group overflow-hidden transition-shadow hover:shadow-lg"
            >
              <div
                className="cursor-pointer p-5"
                onClick={() => nav(`/teams/${t.id}`)}
              >
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base font-bold text-[var(--text)]">{t.name}</h3>
                    {t.description && (
                      <p className="mt-1 line-clamp-2 text-sm text-[var(--text-muted)]">{t.description}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-start gap-1">
                    <Badge color={t.status === 'active' ? 'green' : 'gray'}>
                      {t.status === 'active' ? 'Hoạt động' : 'Tạm nghỉ'}
                    </Badge>
                    <button
                      type="button"
                      className="rounded-lg p-1.5 text-[var(--text-faint)] opacity-0 transition-all hover:bg-red-50 hover:text-[var(--ring-red)] group-hover:opacity-100"
                      title="Xóa đội"
                      onClick={(e) => void removeTeam(t, e)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
                <div className="flex gap-4 text-sm text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Users size={14} className="text-[var(--ring-blue)]" />
                    {t.member_count} VĐV
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays size={14} className="text-[var(--ring-green)]" />
                    {t.session_count} buổi tập
                  </span>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <CreateTeamModal open={open} onClose={() => setOpen(false)} onCreated={() => { qc.invalidateQueries({ queryKey: ['teams'] }); setOpen(false); }} />
    </div>
  );
}

function MiniStat({
  icon: Icon, color, label, value,
}: {
  icon: typeof Users; color: string; label: string; value: string | number;
}) {
  return (
    <Card className="flex items-center gap-3 p-3">
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
        style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}
      >
        <Icon size={18} />
      </div>
      <div>
        <div className="text-xs text-[var(--text-muted)]">{label}</div>
        <div className="text-lg font-bold tabular-nums text-[var(--text)]">{value}</div>
      </div>
    </Card>
  );
}

interface NewDiscipline {
  name: string;
  distance_m: number;
  series_count: number;
  shots_per_series: number;
  max_score: number;
  scoring_type: string;
}

interface NewSession {
  disciplineName: string;
  session_date: string;
  title: string;
  location: string;
}

function CreateTeamModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const { data: athletes } = useList<AthleteRow>('athletes');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [memberIds, setMemberIds] = useState<number[]>([]);
  const [captainId, setCaptainId] = useState<number>(0);
  const [disciplines, setDisciplines] = useState<NewDiscipline[]>([
    { name: '10m súng ngắn hơi', distance_m: 10, series_count: 6, shots_per_series: 10, max_score: 600, scoring_type: 'decimal' },
  ]);
  const [sessions, setSessions] = useState<NewSession[]>([
    { disciplineName: '10m súng ngắn hơi', session_date: new Date().toISOString().slice(0, 10), title: 'Buổi tập khởi động', location: 'Trường bắn' },
  ]);

  const reset = () => {
    setName('');
    setDescription('');
    setMemberIds([]);
    setCaptainId(0);
    setDisciplines([{ name: '10m súng ngắn hơi', distance_m: 10, series_count: 6, shots_per_series: 10, max_score: 600, scoring_type: 'decimal' }]);
    setSessions([{ disciplineName: '10m súng ngắn hơi', session_date: new Date().toISOString().slice(0, 10), title: 'Buổi tập khởi động', location: 'Trường bắn' }]);
  };

  const submit = async () => {
    const validDisciplines = disciplines.filter((d) => d.name.trim());
    const validSessions = sessions.filter((s) => s.session_date && s.title.trim());
    if (!name.trim()) return;
    await ipc('teams:createWithContent', {
      name: name.trim(),
      description: description || null,
      members: memberIds.map((id) => ({
        athleteId: id,
        role: captainId > 0 && id === captainId ? 'captain' : 'member',
      })),
      disciplines: validDisciplines.map((d) => ({ ...d, name: d.name.trim() })),
      sessions: validSessions,
    });
    reset();
    onCreated();
  };

  const close = () => { reset(); onClose(); };

  return (
    <Modal open={open} onClose={close} title="Khởi tạo đội đầy đủ" wide>
      <div className="space-y-5">
        <div className="rounded-lg bg-[var(--bg-subtle)] p-3 text-sm text-[var(--text-muted)]">
          Tạo đội và cấu hình ngay thành viên, nội dung bắn, buổi tập ban đầu. Sau khi lưu, đội sẽ sẵn sàng sử dụng trong lịch và trang chi tiết đội.
        </div>

        <section className="space-y-3">
          <h3 className="font-semibold text-[var(--text)]">1. Thông tin đội</h3>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <Label>Tên đội <span className="text-[var(--ring-red)]">*</span></Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: Đội A — Súng ngắn hơi" />
            </div>
            <div>
              <Label>Mô tả</Label>
              <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Mục tiêu, nội dung chính..." />
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[var(--text)]">2. Thành viên</h3>
            <span className="text-xs text-[var(--text-muted)]">Đã chọn {memberIds.length} VĐV</span>
          </div>
          <div className="grid max-h-40 gap-2 overflow-auto rounded-lg border border-[var(--border)] p-2 md:grid-cols-2">
            {(athletes ?? []).map((a) => (
              <label key={a.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-[var(--bg-subtle)]">
                <input
                  type="checkbox"
                  checked={memberIds.includes(a.id)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setMemberIds((prev) => [...prev, a.id]);
                    } else {
                      setMemberIds((prev) => prev.filter((id) => id !== a.id));
                      if (captainId === a.id) setCaptainId(0);
                    }
                  }}
                />
                <span>{a.full_name}</span>
              </label>
            ))}
          </div>
          {memberIds.length > 0 && (
            <div>
              <Label>Đội trưởng</Label>
              <Select
                value={captainId}
                onChange={(e) => setCaptainId(Number(e.target.value))}
              >
                <option value={0}>— Chưa chọn đội trưởng —</option>
                {memberIds.map((id) => {
                  const a = athletes?.find((x) => x.id === id);
                  return (
                    <option key={id} value={id}>{a?.full_name ?? `VĐV #${id}`}</option>
                  );
                })}
              </Select>
              <p className="mt-1 text-xs text-[var(--text-muted)]">Mỗi đội chỉ có 1 đội trưởng.</p>
            </div>
          )}
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[var(--text)]">3. Nội dung bắn</h3>
            <Button onClick={() => setDisciplines([...disciplines, { name: '', distance_m: 10, series_count: 6, shots_per_series: 10, max_score: 600, scoring_type: 'decimal' }])}>
              <Plus size={14} /> Thêm nội dung
            </Button>
          </div>
          <div className="space-y-2">
            {disciplines.map((d, idx) => (
              <div key={idx} className="grid gap-2 rounded-lg border border-[var(--border)] p-2 md:grid-cols-[1.4fr_0.7fr_0.7fr_0.7fr_0.7fr_0.8fr_auto]">
                <Input value={d.name} onChange={(e) => setDisciplines(disciplines.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))} placeholder="Tên nội dung" />
                <Input type="number" value={d.distance_m} onChange={(e) => setDisciplines(disciplines.map((x, i) => i === idx ? { ...x, distance_m: Number(e.target.value) } : x))} placeholder="m" />
                <Input type="number" value={d.series_count} onChange={(e) => setDisciplines(disciplines.map((x, i) => i === idx ? { ...x, series_count: Number(e.target.value) } : x))} placeholder="Loạt" />
                <Input type="number" value={d.shots_per_series} onChange={(e) => setDisciplines(disciplines.map((x, i) => i === idx ? { ...x, shots_per_series: Number(e.target.value) } : x))} placeholder="Viên/loạt" />
                <Input type="number" value={d.max_score} onChange={(e) => setDisciplines(disciplines.map((x, i) => i === idx ? { ...x, max_score: Number(e.target.value) } : x))} placeholder="Điểm max" />
                <Select value={d.scoring_type} onChange={(e) => setDisciplines(disciplines.map((x, i) => i === idx ? { ...x, scoring_type: e.target.value } : x))}>
                  <option value="decimal">Decimal</option>
                  <option value="integer">Integer</option>
                </Select>
                <Button onClick={() => setDisciplines(disciplines.filter((_, i) => i !== idx))}><Trash2 size={14} /></Button>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[var(--text)]">4. Buổi tập ban đầu</h3>
            <Button onClick={() => setSessions([...sessions, { disciplineName: disciplines[0]?.name ?? '', session_date: new Date().toISOString().slice(0, 10), title: '', location: '' }])}>
              <Plus size={14} /> Thêm buổi
            </Button>
          </div>
          <div className="space-y-2">
            {sessions.map((s, idx) => (
              <div key={idx} className="grid gap-2 rounded-lg border border-[var(--border)] p-2 md:grid-cols-[1fr_1fr_1fr_1fr_auto]">
                <Select value={s.disciplineName} onChange={(e) => setSessions(sessions.map((x, i) => i === idx ? { ...x, disciplineName: e.target.value } : x))}>
                  <option value="">— Chọn nội dung —</option>
                  {disciplines.filter((d) => d.name.trim()).map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
                </Select>
                <DatePicker value={s.session_date} onChange={(session_date) => setSessions(sessions.map((x, i) => i === idx ? { ...x, session_date } : x))} />
                <Input value={s.title} onChange={(e) => setSessions(sessions.map((x, i) => i === idx ? { ...x, title: e.target.value } : x))} placeholder="Tên buổi tập" />
                <Input value={s.location} onChange={(e) => setSessions(sessions.map((x, i) => i === idx ? { ...x, location: e.target.value } : x))} placeholder="Địa điểm" />
                <Button onClick={() => setSessions(sessions.filter((_, i) => i !== idx))}><Trash2 size={14} /></Button>
              </div>
            ))}
          </div>
        </section>

        <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
          <Button onClick={close}>Hủy</Button>
          <Button variant="primary" onClick={submit}>Tạo đội đầy đủ</Button>
        </div>
      </div>
    </Modal>
  );
}
