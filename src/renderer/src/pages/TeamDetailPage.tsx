// Team detail: members, sessions, quick session creation.
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Trash2, Users, CalendarDays, Target, Activity } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useList } from '@/lib/hooks';
import type { AthleteRow, DisciplineRow, SessionRow, TeamDetailed, TeamMemberRow, TrainingPlanRow } from '@/lib/types';
import {
  Avatar, Badge, Button, Card, EmptyState, Input, Label, Modal, PageHeader, Select, Spinner,
  Textarea, cn,
} from '@/components/ui';

type Tab = 'members' | 'training-content' | 'stats';

interface TeamSession extends SessionRow {
  discipline_name?: string | null;
  plan_title?: string | null;
}

export function TeamDetailPage() {
  const { id } = useParams();
  const teamId = Number(id);
  const nav = useNavigate();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('training-content');
  const [memberOpen, setMemberOpen] = useState(false);
  const [sessionOpen, setSessionOpen] = useState(false);
  const [selectedDiscipline, setSelectedDiscipline] = useState<number | null>(null);

  const { data: team, isLoading } = useQuery({
    queryKey: ['teams', 'detail', teamId],
    queryFn: () => ipc<TeamDetailed | null>('teams:getDetail', teamId),
    enabled: Number.isFinite(teamId),
  });
  const { data: members } = useQuery({
    queryKey: ['teams', 'members', teamId],
    queryFn: () => ipc<TeamMemberRow[]>('teams:members', teamId),
    enabled: Number.isFinite(teamId),
  });
  const { data: sessions } = useQuery({
    queryKey: ['teams', 'sessions', teamId],
    queryFn: () => ipc<TeamSession[]>('teams:sessions', teamId),
    enabled: Number.isFinite(teamId),
  });
  const { data: allDisciplines = [] } = useList<DisciplineRow>('disciplines');
  const teamDisciplines = allDisciplines.filter((d) => d.team_id === teamId);

  if (isLoading) return <Spinner />;
  if (!team) return <p className="text-[var(--text-muted)]">Không tìm thấy đội.</p>;

  const tabs: { key: Tab; label: string }[] = [
    { key: 'training-content', label: 'Nội dung luyện tập' },
    { key: 'members', label: 'Thành viên' },
    { key: 'stats', label: 'Thống kê' },
  ];

  return (
    <div>
      <button
        className="mb-4 flex items-center gap-1 text-sm text-[var(--text-muted)] hover:text-[var(--text)]"
        onClick={() => nav('/teams')}
      >
        <ArrowLeft size={15} /> Danh sách đội
      </button>

      <PageHeader
        title={team.name}
        subtitle={team.description || 'Quản lý thành viên và buổi tập của đội'}
        actions={
          <div className="flex gap-2">
            <Button onClick={() => setMemberOpen(true)}><Plus size={16} /> Thêm VĐV</Button>
            <Button variant="primary" onClick={() => setSessionOpen(true)}><Plus size={16} /> Tạo buổi tập</Button>
          </div>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <MiniStat icon={Users} color="var(--ring-blue)" label="Thành viên" value={members?.length ?? 0} />
        <MiniStat icon={CalendarDays} color="var(--ring-green)" label="Buổi tập" value={sessions?.length ?? 0} />
        <MiniStat icon={Target} color="var(--gold-deep)" label="Nội dung" value={countDisciplines(sessions ?? [])} />
        <MiniStat icon={Activity} color="var(--ring-red)" label="Trạng thái" value={team.status === 'active' ? 'Hoạt động' : 'Tạm nghỉ'} />
      </div>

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

      {tab === 'training-content' && <TrainingContentTab teamId={teamId} disciplines={teamDisciplines} sessions={sessions ?? []} selectedDiscipline={selectedDiscipline} onSelectDiscipline={setSelectedDiscipline} />}
      {tab === 'members' && <MembersTab teamId={teamId} members={members ?? []} />}
      {tab === 'stats' && <StatsTab members={members ?? []} sessions={sessions ?? []} />}

      <AddMemberModal
        teamId={teamId}
        open={memberOpen}
        onClose={() => setMemberOpen(false)}
        onDone={async () => {
          await qc.invalidateQueries({ queryKey: ['teams'] });
          await qc.invalidateQueries({ queryKey: ['athletes'] });
        }}
      />
      <CreateSessionModal
        teamId={teamId}
        open={sessionOpen}
        onClose={() => setSessionOpen(false)}
        onDone={async () => {
          await qc.invalidateQueries({ queryKey: ['teams'] });
          await qc.invalidateQueries({ queryKey: ['sessions'] });
        }}
      />
    </div>
  );
}

function TrainingContentTab({
  teamId, disciplines, sessions, selectedDiscipline, onSelectDiscipline,
}: {
  teamId: number;
  disciplines: DisciplineRow[];
  sessions: TeamSession[];
  selectedDiscipline: number | null;
  onSelectDiscipline: (id: number | null) => void;
}) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const activeId = selectedDiscipline ?? disciplines[0]?.id ?? null;
  const activeDiscipline = disciplines.find((d) => d.id === activeId) ?? null;
  const disciplineSessions = sessions.filter((s) => s.discipline_id === activeId);
  const [localOpen, setLocalOpen] = useState(false);

  useEffect(() => {
    if (disciplines.length > 0 && selectedDiscipline === null) {
      onSelectDiscipline(disciplines[0].id);
    }
  }, [disciplines, selectedDiscipline, onSelectDiscipline]);

  const remove = async (session: TeamSession) => {
    if (!confirm(`Xóa buổi tập "${session.title || session.session_date}"?`)) return;
    await ipc('sessions:delete', session.id);
    await qc.invalidateQueries({ queryKey: ['teams', 'sessions', teamId] });
    await qc.invalidateQueries({ queryKey: ['teams'] });
  };

  if (disciplines.length === 0) {
    return <EmptyState title="Chưa có nội dung luyện tập" hint="Tạo nội dung bắn cho đội trước, sau đó tạo buổi tập trong nội dung đó." />;
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
      <Card className="overflow-hidden">
        <div className="border-b border-[var(--border)] px-4 py-3 text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
          Nội dung luyện tập
        </div>
        <div className="divide-y divide-[var(--border)]">
          {disciplines.map((d) => {
            const count = sessions.filter((s) => s.discipline_id === d.id).length;
            const active = d.id === activeId;
            return (
              <button
                key={d.id}
                className={cn(
                  'flex w-full items-center justify-between px-4 py-3 text-left text-sm transition-colors',
                  active ? 'bg-[var(--bg-subtle)] text-[var(--text)]' : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text)]',
                )}
                onClick={() => onSelectDiscipline(d.id)}
              >
                <span className="font-semibold">{d.name}</span>
                <Badge color={active ? 'blue' : 'gray'}>{count} buổi</Badge>
              </button>
            );
          })}
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
          <div>
            <h3 className="font-semibold text-[var(--text)]">{activeDiscipline?.name ?? 'Nội dung luyện tập'}</h3>
            <p className="text-xs text-[var(--text-muted)]">Các buổi tập thuộc nội dung này</p>
          </div>
          <div className="flex items-center gap-2">
            <Badge color="green">{disciplineSessions.length} buổi tập</Badge>
            <Button onClick={() => setLocalOpen(true)}><Plus size={14} /> Tạo buổi tập</Button>
          </div>
        </div>

        {disciplineSessions.length === 0 ? (
          <div className="p-6">
            <EmptyState title="Chưa có buổi tập" hint="Tạo buổi tập và chọn nội dung này để bắt đầu ghi điểm." />
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-left text-xs uppercase tracking-wide text-[var(--text-muted)]">
                <th className="px-4 py-2.5 font-semibold">Buổi tập</th>
                <th className="px-4 py-2.5 font-semibold">Ngày</th>
                <th className="px-4 py-2.5 font-semibold">Giáo án</th>
                <th className="px-4 py-2.5 font-semibold">Địa điểm</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {disciplineSessions.map((s) => (
                <tr
                  key={s.id}
                  className="cursor-pointer border-b border-[var(--border)] last:border-0 hover:bg-[var(--bg-subtle)]"
                  onClick={() => nav(`/sessions/${s.id}`)}
                >
                  <td className="px-4 py-3 font-semibold text-[var(--text)]">{s.title || 'Buổi tập'}</td>
                  <td className="px-4 py-3 tabular-nums text-[var(--text-muted)]">{s.session_date}</td>
                  <td className="px-4 py-3">
                    {s.plan_title ? <Badge color="amber">📘 {s.plan_title}</Badge> : <span className="text-[var(--text-muted)]">—</span>}
                  </td>
                  <td className="px-4 py-3 text-[var(--text-muted)]">{s.location || '—'}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      className="text-[var(--text-faint)] hover:text-[var(--ring-red)]"
                      onClick={(e) => {
                        e.stopPropagation();
                        void remove(s);
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <CreateSessionModal
        teamId={teamId}
        open={localOpen}
        initialDisciplineId={activeId ?? 0}
        onClose={() => setLocalOpen(false)}
        onDone={async () => {
          await qc.invalidateQueries({ queryKey: ['teams', 'sessions', teamId] });
          await qc.invalidateQueries({ queryKey: ['teams'] });
        }}
      />
    </div>
  );
}

function MembersTab({ teamId, members }: { teamId: number; members: TeamMemberRow[] }) {
  const qc = useQueryClient();
  const remove = async (m: TeamMemberRow) => {
    if (!confirm(`Gỡ ${m.full_name || 'VĐV'} khỏi đội?`)) return;
    await ipc('teams:removeMember', teamId, m.athlete_id);
    await qc.invalidateQueries({ queryKey: ['teams'] });
    await qc.invalidateQueries({ queryKey: ['athletes'] });
  };

  if (members.length === 0) {
    return <EmptyState title="Chưa có thành viên" hint="Thêm VĐV vào đội trước khi tạo buổi tập." />;
  }

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {members.map((m) => (
        <Card key={m.id} className="flex items-center justify-between p-4">
          <div className="flex items-center gap-3">
            <Avatar name={m.full_name || 'VĐV'} src={m.avatar_path ?? null} size={48} />
            <div>
              <div className="font-semibold text-[var(--text)]">{m.full_name}</div>
              <div className="mt-1 flex gap-1.5">
                <Badge color={m.role === 'captain' ? 'amber' : 'blue'}>
                  {m.role === 'captain' ? 'Đội trưởng' : 'Thành viên'}
                </Badge>
                <Badge color={m.status === 'active' ? 'green' : 'gray'}>
                  {m.status === 'active' ? 'Đang tập' : 'Nghỉ'}
                </Badge>
              </div>
            </div>
          </div>
          <button className="text-[var(--text-faint)] hover:text-[var(--ring-red)]" onClick={() => void remove(m)}>
            <Trash2 size={15} />
          </button>
        </Card>
      ))}
    </div>
  );
}

function StatsTab({ members, sessions }: { members: TeamMemberRow[]; sessions: TeamSession[] }) {
  const recent = sessions.slice(0, 5);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-4">
        <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-[var(--text-muted)]">Tổng quan đội</h3>
        <div className="space-y-2 text-sm">
          <Row label="Số thành viên" value={`${members.length} VĐV`} />
          <Row label="Số buổi tập" value={`${sessions.length} buổi`} />
          <Row label="Nội dung đã tập" value={`${countDisciplines(sessions)} nội dung`} />
          <Row label="Buổi gần nhất" value={sessions[0]?.session_date ?? '—'} />
        </div>
      </Card>
      <Card className="p-4">
        <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-[var(--text-muted)]">Buổi tập gần đây</h3>
        {recent.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)]">Chưa có buổi tập.</p>
        ) : (
          <div className="space-y-2">
            {recent.map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-sm">
                <span className="font-medium">{s.title || 'Buổi tập'}</span>
                <span className="text-[var(--text-muted)]">{s.session_date}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function AddMemberModal({
  teamId, open, onClose, onDone,
}: { teamId: number; open: boolean; onClose: () => void; onDone: () => Promise<void> }) {
  const { data: athletes } = useQuery({
    queryKey: ['teams', 'availableAthletes', teamId, open],
    queryFn: () => ipc<AthleteRow[]>('teams:availableAthletes', teamId),
    enabled: open,
  });
  const [athleteId, setAthleteId] = useState<number>(0);
  const [role, setRole] = useState('member');

  const submit = async () => {
    if (!athleteId) return;
    await ipc('teams:addMember', teamId, athleteId, role);
    setAthleteId(0);
    setRole('member');
    await onDone();
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Thêm VĐV vào đội">
      <div className="space-y-3">
        <div>
          <Label>Vận động viên</Label>
          <Select value={athleteId} onChange={(e) => setAthleteId(Number(e.target.value))}>
            <option value={0}>— Chọn VĐV —</option>
            {athletes?.map((a) => <option key={a.id} value={a.id}>{a.full_name}</option>)}
          </Select>
        </div>
        <div>
          <Label>Vai trò</Label>
          <Select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="member">Thành viên</option>
            <option value="captain">Đội trưởng</option>
          </Select>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" onClick={submit}>Thêm vào đội</Button>
        </div>
      </div>
    </Modal>
  );
}

function CreateSessionModal({
  teamId, open, onClose, onDone, initialDisciplineId,
}: {
  teamId: number; open: boolean; onClose: () => void; onDone: () => Promise<void>; initialDisciplineId?: number;
}) {
  const { data: disciplines } = useList<DisciplineRow>('disciplines');
  const { data: plans } = useList<TrainingPlanRow>('trainingPlans');
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    title: '', session_date: today, discipline_id: initialDisciplineId ?? 0, plan_id: 0, location: 'Trường bắn tỉnh', note: '',
    start_time: '08:00', end_time: '10:00',
  });

  // Update discipline_id when initialDisciplineId changes
  useEffect(() => {
    if (initialDisciplineId) {
      setForm((f) => ({ ...f, discipline_id: initialDisciplineId }));
    }
  }, [initialDisciplineId]);

  const teamDiscs = (disciplines ?? []).filter((d) => d.team_id == null || Number(d.team_id) === Number(teamId));
  const teamPlans = (plans ?? []).filter((p) => p.team_id == null || Number(p.team_id) === Number(teamId));

  const submit = async () => {
    if (!form.session_date) return;
    const session = await ipc<SessionRow>('teams:createSession', teamId, {
      title: form.title || `Buổi tập ngày ${form.session_date}`,
      session_date: form.session_date,
      discipline_id: form.discipline_id || null,
      plan_id: form.plan_id || null,
      location: form.location || null,
      note: form.note || null,
      start_time: form.start_time,
      end_time: form.end_time,
    });
    setForm({
      title: '', session_date: today, discipline_id: initialDisciplineId ?? 0, plan_id: 0,
      location: 'Trường bắn tỉnh', note: '', start_time: '08:00', end_time: '10:00',
    });
    await onDone();
    onClose();
    if (session?.id) window.setTimeout(() => { window.location.hash = `#/sessions/${session.id}`; }, 0);
  };

  return (
    <Modal open={open} onClose={onClose} title="Tạo buổi tập cho đội">
      <div className="space-y-3">
        <div>
          <Label>Tiêu đề</Label>
          <Input
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder={`Buổi tập ngày ${form.session_date}`}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Ngày tập <span className="text-[var(--ring-red)]">*</span></Label>
            <Input type="date" value={form.session_date} onChange={(e) => setForm({ ...form, session_date: e.target.value })} />
          </div>
          <div>
            <Label>Nội dung</Label>
            <Select value={form.discipline_id} onChange={(e) => setForm({ ...form, discipline_id: Number(e.target.value) })}>
              <option value={0}>— Chọn nội dung —</option>
              {teamDiscs.length > 0 ? teamDiscs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>) : <option disabled>— Không có nội dung —</option>}
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Bắt đầu</Label>
            <Input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} />
          </div>
          <div>
            <Label>Kết thúc</Label>
            <Input type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} />
          </div>
        </div>
        <div>
          <Label>Giáo án áp dụng</Label>
          <Select value={form.plan_id} onChange={(e) => setForm({ ...form, plan_id: Number(e.target.value) })}>
            <option value={0}>— Không gắn giáo án —</option>
            {teamPlans.length > 0 ? teamPlans.map((p) => <option key={p.id} value={p.id}>{p.title}</option>) : <option disabled>— Không có giáo án —</option>}
          </Select>
        </div>
        <div>
          <Label>Địa điểm</Label>
          <Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
        </div>
        <div>
          <Label>Ghi chú</Label>
          <Textarea rows={3} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </div>
        <div className="rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-muted)]">
          Sau khi tạo, app sẽ mở màn hình nhập điểm/chuyên cần cho buổi tập này.
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" onClick={submit}>Tạo và nhập điểm</Button>
        </div>
      </div>
    </Modal>
  );
}

function MiniStat({
  icon: Icon, color, label, value,
}: { icon: typeof Users; color: string; label: string; value: string | number }) {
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

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-[var(--border)] py-2 last:border-0">
      <span className="text-[var(--text-muted)]">{label}</span>
      <span className="font-semibold text-[var(--text)]">{value}</span>
    </div>
  );
}

function countDisciplines(sessions: TeamSession[]) {
  return new Set(sessions.map((s) => s.discipline_id).filter(Boolean)).size;
}
