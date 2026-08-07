// Team detail: members, sessions, quick session creation.
import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { useNavigate, useParams, Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Trash2, Users, CalendarDays, Target, Crown, ChevronRight, Pencil, Copy, FileDown } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useList } from '@/lib/hooks';
import { defaultSessionDate, minSessionDate, sessionDateError } from '@/lib/dates';
import { exportTeamExcel, exportTeamPdf } from '@/lib/team-export';
import type {
  AthleteRow, DisciplineRow, SessionRow, TeamDetailed, TeamMemberRow,
  TrainingPlanRow, TeamMemberScoreRow, TeamDashboardStats, TeamAlert,
} from '@/lib/types';
import {
  Avatar, Badge, Button, Card, EmptyState, Input, Label, Modal, PageHeader, Select, Spinner,
  Textarea, cn,
} from '@/components/ui';
import { DatePicker } from '@/components/DatePicker';
import { formatDisplayDate } from '@shared/date-utils';
import { TeamScoresTab } from '@/components/TeamScoresTab';
import { TeamStatsTab } from '@/components/TeamStatsTab';
import { TeamEditModal } from '@/components/TeamEditModal';
import { TeamSessionsTab } from '@/components/TeamSessionsTab';
import { TeamCalendarTab } from '@/components/TeamCalendarTab';
import { TeamAlertsBanner } from '@/components/TeamAlertsBanner';
import { TeamCompareTab } from '@/components/TeamCompareTab';
import { TeamHistoryTab } from '@/components/TeamHistoryTab';
import { useAppDialog } from '@/lib/app-dialog';

type Tab = 'sessions' | 'calendar' | 'members' | 'scores' | 'stats' | 'compare' | 'history';

const TEAM_TABS: Tab[] = ['sessions', 'calendar', 'members', 'scores', 'stats', 'compare', 'history'];

function parseTeamTab(raw: string | null): Tab {
  if (raw === 'training-content') return 'sessions';
  return TEAM_TABS.includes(raw as Tab) ? (raw as Tab) : 'sessions';
}

interface TeamSession extends SessionRow {
  discipline_name?: string | null;
  plan_title?: string | null;
}

export function TeamDetailPage() {
  const { id } = useParams();
  const teamId = Number(id);
  const nav = useNavigate();
  const qc = useQueryClient();
  const { confirm } = useAppDialog();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = parseTeamTab(searchParams.get('tab'));
  const setTab = (key: Tab) => {
    if (key === 'sessions') setSearchParams({}, { replace: true });
    else setSearchParams({ tab: key }, { replace: true });
  };
  const [memberOpen, setMemberOpen] = useState(false);
  const [sessionOpen, setSessionOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [createSessionDisciplineId, setCreateSessionDisciplineId] = useState<number | undefined>();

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
  const { data: dashboard } = useQuery({
    queryKey: ['analytics', 'teamDashboard', teamId],
    queryFn: () => ipc<TeamDashboardStats>('analytics:teamDashboard', teamId),
    enabled: Number.isFinite(teamId),
    staleTime: 60_000,
  });
  const memberStats = dashboard?.memberScores ?? [];

  const exportReport = async (kind: 'excel' | 'pdf') => {
    const report = await ipc<{
      team: TeamDetailed;
      members: TeamMemberRow[];
      memberStats: TeamMemberScoreRow[];
      sessions: TeamSession[];
      alerts: TeamAlert[];
    } | null>('teams:reportData', teamId);
    if (!report) return;
    const input = {
      teamName: report.team.name,
      description: report.team.description,
      seasonGoals: report.team.season_goals,
      coachNotes: report.team.coach_notes,
      members: report.members,
      memberStats: report.memberStats,
      sessions: report.sessions,
      alerts: report.alerts,
    };
    if (kind === 'excel') await exportTeamExcel(input);
    else await exportTeamPdf(input);
  };

  if (isLoading) return <Spinner />;
  if (!team) return <p className="text-[var(--text-muted)]">Không tìm thấy đội.</p>;

  const removeTeam = async () => {
    if (!(await confirm({
      title: 'Xóa đội',
      message: `Xóa đội "${team.name}"?\n\nToàn bộ thành viên, buổi tập, nội dung bắn và form điểm gắn với đội này sẽ bị xóa. Thao tác không thể hoàn tác.`,
      danger: true,
      confirmLabel: 'Xóa đội',
    }))) return;
    await ipc('teams:delete', teamId);
    await qc.invalidateQueries({ queryKey: ['teams'] });
    await qc.invalidateQueries({ queryKey: ['disciplines'] });
    await qc.invalidateQueries({ queryKey: ['sessions'] });
    await qc.invalidateQueries({ queryKey: ['scoreForms'] });
    await qc.invalidateQueries({ queryKey: ['scheduleEvents'] });
    nav('/teams');
  };

  const tabs: { key: Tab; label: string }[] = [
    { key: 'sessions', label: 'Buổi tập' },
    { key: 'calendar', label: 'Lịch đội' },
    { key: 'members', label: 'Thành viên' },
    { key: 'scores', label: 'Điểm' },
    { key: 'stats', label: 'Thống kê' },
    { key: 'compare', label: 'So sánh' },
    { key: 'history', label: 'Lịch sử' },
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
        subtitle={team.description || undefined}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => setEditOpen(true)} title="Sửa thông tin đội">
              <Pencil size={16} />
            </Button>
            <Button variant="ghost" onClick={() => setDuplicateOpen(true)} title="Sao chép đội">
              <Copy size={16} />
            </Button>
            <Button variant="ghost" onClick={() => void exportReport('excel')} title="Xuất Excel">
              <FileDown size={16} /> Excel
            </Button>
            <Button variant="ghost" onClick={() => void exportReport('pdf')} title="Xuất PDF">
              <FileDown size={16} /> PDF
            </Button>
            <Button
              variant="danger"
              onClick={() => void removeTeam()}
            >
              <Trash2 size={16} /> Xóa đội
            </Button>
            <Button onClick={() => setMemberOpen(true)}><Plus size={16} /> Thêm VĐV</Button>
            <Button variant="primary" onClick={() => { setCreateSessionDisciplineId(undefined); setSessionOpen(true); }}><Plus size={16} /> Tạo buổi tập</Button>
          </div>
        }
      />

      {(team.season_goals || team.coach_notes) && (
        <div className="mb-5 grid gap-3 md:grid-cols-2">
          {team.season_goals && (
            <Card className="p-4">
              <div className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">Mục tiêu mùa giải</div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--text)]">{team.season_goals}</p>
            </Card>
          )}
          {team.coach_notes && (
            <Card className="p-4">
              <div className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">Ghi chú HLv</div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--text)]">{team.coach_notes}</p>
            </Card>
          )}
        </div>
      )}

      <TeamAlertsBanner teamId={teamId} />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3">
        <MiniStat icon={Users} color="var(--ring-blue)" label="Thành viên" value={members?.length ?? 0} />
        <MiniStat icon={CalendarDays} color="var(--ring-green)" label="Buổi tập" value={sessions?.length ?? 0} />
        <MiniStat icon={Target} color="var(--gold-deep)" label="Nội dung" value={teamDisciplines.length} />
      </div>

      <div role="tablist" aria-label="Quản lý đội" className="mb-5 flex gap-1 overflow-x-auto border-b border-[var(--border)]">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            role="tab"
            aria-selected={tab === t.key}
            className={cn(
              '-mb-px whitespace-nowrap rounded-t-md border border-b-2 px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
              tab === t.key
                ? 'border-[var(--accent)] bg-[var(--accent)] font-semibold text-white'
                : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text)]',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'sessions' && (
        <TeamSessionsTab
          teamId={teamId}
          sessions={sessions ?? []}
          disciplines={teamDisciplines}
          onCreateSession={(disciplineId) => {
            setCreateSessionDisciplineId(disciplineId);
            setSessionOpen(true);
          }}
        />
      )}
      {tab === 'calendar' && <TeamCalendarTab teamId={teamId} />}
      {tab === 'members' && (
        <MembersTab teamId={teamId} members={members ?? []} memberStats={memberStats} />
      )}
      {tab === 'scores' && (
        <TeamScoresTab teamId={teamId} teamName={team.name} />
      )}
      {tab === 'stats' && (
        <TeamStatsTab teamId={teamId} sessions={sessions ?? []} />
      )}
      {tab === 'compare' && (
        <TeamCompareTab teamId={teamId} members={members ?? []} />
      )}
      {tab === 'history' && <TeamHistoryTab teamId={teamId} />}

      <TeamEditModal team={team} open={editOpen} onClose={() => setEditOpen(false)} />
      <DuplicateTeamModal
        team={team}
        open={duplicateOpen}
        onClose={() => setDuplicateOpen(false)}
        onDone={(newId) => nav(`/teams/${newId}`)}
      />

      <AddMemberModal
        teamId={teamId}
        members={members ?? []}
        open={memberOpen}
        onClose={() => setMemberOpen(false)}
        onDone={async () => {
          await qc.invalidateQueries({ queryKey: ['teams'] });
          await qc.invalidateQueries({ queryKey: ['teams', 'members', teamId] });
          await qc.invalidateQueries({ queryKey: ['teams', 'activityLog', teamId] });
          await qc.invalidateQueries({ queryKey: ['athletes'] });
        }}
      />
      <CreateSessionModal
        teamId={teamId}
        open={sessionOpen}
        initialDisciplineId={createSessionDisciplineId}
        onClose={() => { setSessionOpen(false); setCreateSessionDisciplineId(undefined); }}
        onDone={async (newSessionId) => {
          await qc.invalidateQueries({ queryKey: ['teams'] });
          await qc.invalidateQueries({ queryKey: ['sessions'] });
          if (newSessionId) nav(`/sessions/${newSessionId}`, { state: { from: 'team', teamTab: 'sessions', teamId } });
        }}
      />
    </div>
  );
}

function MembersTab({
  teamId, members, memberStats,
}: {
  teamId: number;
  members: TeamMemberRow[];
  memberStats: TeamMemberScoreRow[];
}) {
  const qc = useQueryClient();
  const { confirm } = useAppDialog();
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const currentCaptain = members.find((m) => m.role === 'captain');

  const statMap = useMemo(() => new Map(memberStats.map((s) => [s.athlete_id, s])), [memberStats]);

  const filtered = members.filter((m) => {
    if (roleFilter === 'captain' && m.role !== 'captain') return false;
    if (roleFilter === 'member' && m.role === 'captain') return false;
    if (statusFilter === 'active' && m.status !== 'active') return false;
    if (statusFilter === 'inactive' && m.status === 'active') return false;
    if (q && !(m.full_name ?? '').toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });

  const remove = async (m: TeamMemberRow, e: MouseEvent) => {
    e.stopPropagation();
    if (!(await confirm({
      message: `Gỡ ${m.full_name || 'VĐV'} khỏi đội?`,
      danger: true,
      confirmLabel: 'Gỡ',
    }))) return;
    await ipc('teams:removeMember', teamId, m.athlete_id);
    await qc.invalidateQueries({ queryKey: ['teams'] });
    await qc.invalidateQueries({ queryKey: ['teams', 'members', teamId] });
    await qc.invalidateQueries({ queryKey: ['teams', 'activityLog', teamId] });
    await qc.invalidateQueries({ queryKey: ['athletes'] });
  };

  const assignCaptain = async (m: TeamMemberRow, e: MouseEvent) => {
    e.stopPropagation();
    if (m.role === 'captain') return;
    if (currentCaptain && currentCaptain.athlete_id !== m.athlete_id) {
      const ok = await confirm({
        message: `Đội đã có đội trưởng là "${currentCaptain.full_name}".\n\nĐổi đội trưởng sang "${m.full_name}"?`,
      });
      if (!ok) return;
    }
    await ipc('teams:setCaptain', teamId, m.athlete_id);
    await qc.invalidateQueries({ queryKey: ['teams'] });
    await qc.invalidateQueries({ queryKey: ['teams', 'members', teamId] });
    await qc.invalidateQueries({ queryKey: ['teams', 'activityLog', teamId] });
  };

  if (members.length === 0) {
    return <EmptyState title="Chưa có thành viên" hint="Thêm VĐV vào đội trước khi tạo buổi tập." />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          className="max-w-xs"
          placeholder="Tìm thành viên..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Select className="max-w-[160px]" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
          <option value="all">Mọi vai trò</option>
          <option value="captain">Đội trưởng</option>
          <option value="member">Thành viên</option>
        </Select>
        <Select className="max-w-[160px]" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">Mọi trạng thái</option>
          <option value="active">Đang tập</option>
          <option value="inactive">Nghỉ</option>
        </Select>
        <span className="text-sm text-[var(--text-muted)]">{filtered.length}/{members.length} VĐV</span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="Không có kết quả" hint="Thử đổi bộ lọc hoặc từ khóa tìm kiếm." />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filtered.map((m) => {
            const st = statMap.get(m.athlete_id);
            return (
              <Card
                key={m.id}
                className="group flex items-center justify-between gap-2 p-4 transition-colors hover:bg-[var(--bg-subtle)]"
              >
                <Link
                  to={`/athletes/${m.athlete_id}`}
                  state={{ from: 'team', teamId, teamTab: 'members' }}
                  className="flex min-w-0 flex-1 items-center gap-3"
                >
                  <Avatar name={m.full_name || 'VĐV'} src={m.avatar_path ?? null} size={48} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-semibold text-[var(--text)] group-hover:text-[var(--accent)]">
                        {m.full_name}
                      </span>
                      <ChevronRight size={14} className="shrink-0 text-[var(--text-faint)]" />
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <Badge color={m.role === 'captain' ? 'amber' : 'blue'}>
                        {m.role === 'captain' ? 'Đội trưởng' : 'Thành viên'}
                      </Badge>
                      <Badge color={m.status === 'active' ? 'green' : 'gray'}>
                        {m.status === 'active' ? 'Đang tập' : 'Nghỉ'}
                      </Badge>
                    </div>
                    {st && (
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[var(--text-muted)]">
                        <span>ĐTB: <strong className="text-[var(--text)]">{st.avg_score ?? '—'}</strong></span>
                        <span>Có mặt: <strong className="text-[var(--text)]">{st.attendance_rate}%</strong></span>
                        <span>{st.session_count} buổi</span>
                      </div>
                    )}
                  </div>
                </Link>
                <div className="flex shrink-0 items-center gap-1">
                  {m.role !== 'captain' && (
                    <button
                      type="button"
                      className="rounded-lg p-2 text-[var(--text-muted)] hover:bg-amber-50 hover:text-amber-700"
                      title="Phân làm đội trưởng"
                      onClick={(e) => void assignCaptain(m, e)}
                    >
                      <Crown size={16} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="rounded-lg p-2 text-[var(--text-faint)] hover:bg-red-50 hover:text-[var(--ring-red)]"
                    title="Gỡ khỏi đội"
                    onClick={(e) => void remove(m, e)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function DuplicateTeamModal({
  team, open, onClose, onDone,
}: {
  team: TeamDetailed;
  open: boolean;
  onClose: () => void;
  onDone: (newId: number) => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [copyMembers, setCopyMembers] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setName(`${team.name} (bản sao)`);
      setCopyMembers(false);
    }
  }, [open, team.name]);

  const submit = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const res = await ipc<{ id: number }>('teams:duplicate', team.id, { name: name.trim(), copyMembers });
      await qc.invalidateQueries({ queryKey: ['teams'] });
      onClose();
      onDone(res.id);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Sao chép đội">
      <div className="space-y-4 text-sm">
        <p className="text-[var(--text-muted)]">
          Tạo đội mới từ cấu trúc đội hiện tại: nội dung bắn, form điểm, giáo án, kế hoạch kỳ.
          <strong> Không</strong> sao chép buổi tập và lịch sử chấm điểm.
        </p>
        <div>
          <Label>Tên đội mới</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={copyMembers} onChange={(e) => setCopyMembers(e.target.checked)} />
          <span>Sao chép danh sách thành viên (cùng VĐV)</span>
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Hủy</Button>
          <Button variant="primary" disabled={busy || !name.trim()} onClick={() => void submit()}>
            Sao chép
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function AddMemberModal({
  teamId, members, open, onClose, onDone,
}: {
  teamId: number;
  members: TeamMemberRow[];
  open: boolean;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const { confirm } = useAppDialog();
  const { data: athletes } = useQuery({
    queryKey: ['teams', 'availableAthletes', teamId, open],
    queryFn: () => ipc<AthleteRow[]>('teams:availableAthletes', teamId),
    enabled: open,
  });
  const [athleteId, setAthleteId] = useState<number>(0);
  const [role, setRole] = useState('member');

  const currentCaptain = members.find((m) => m.role === 'captain');
  const selectedName = athletes?.find((a) => a.id === athleteId)?.full_name
    ?? members.find((m) => m.athlete_id === athleteId)?.full_name;

  const submit = async () => {
    if (!athleteId) return;
    if (role === 'captain' && currentCaptain && currentCaptain.athlete_id !== athleteId) {
      const ok = await confirm({
        message: `Đội đã có đội trưởng là "${currentCaptain.full_name}".\n\nĐổi đội trưởng sang "${selectedName ?? 'VĐV này'}"?`,
      });
      if (!ok) return;
    }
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
          {role === 'captain' && currentCaptain && (
            <p className="mt-1 text-xs text-amber-700">
              Hiện tại: {currentCaptain.full_name} — chọn Đội trưởng sẽ được hỏi xác nhận đổi.
            </p>
          )}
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
  teamId: number; open: boolean; onClose: () => void;
  onDone: (newSessionId?: number, disciplineId?: number) => Promise<void>;
  initialDisciplineId?: number;
}) {
  const { data: disciplines } = useList<DisciplineRow>('disciplines');
  const { data: plans } = useList<TrainingPlanRow>('trainingPlans');
  const [dateError, setDateError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '', session_date: defaultSessionDate(), discipline_id: initialDisciplineId ?? 0, plan_id: 0, location: 'Trường bắn tỉnh', note: '',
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
    const err = sessionDateError(form.session_date);
    if (err) {
      setDateError(err);
      return;
    }
    const session = await ipc<SessionRow>('teams:createSession', teamId, {
      title: form.title || `Buổi tập ngày ${formatDisplayDate(form.session_date)}`,
      session_date: form.session_date,
      discipline_id: form.discipline_id || null,
      plan_id: form.plan_id || null,
      location: form.location || null,
      note: form.note || null,
      start_time: form.start_time,
      end_time: form.end_time,
    });
    setDateError(null);
    setForm({
      title: '', session_date: defaultSessionDate(), discipline_id: initialDisciplineId ?? 0, plan_id: 0,
      location: 'Trường bắn tỉnh', note: '', start_time: '08:00', end_time: '10:00',
    });
    await onDone(session?.id, form.discipline_id || undefined);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Tạo buổi tập cho đội">
      <div className="space-y-3">
        <div>
          <Label>Tiêu đề</Label>
          <Input
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder={`Buổi tập ngày ${formatDisplayDate(form.session_date)}`}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Ngày tập <span className="text-[var(--ring-red)]">*</span></Label>
            <DatePicker
              min={minSessionDate()}
              value={form.session_date}
              onChange={(v) => {
                setForm({ ...form, session_date: v });
                setDateError(null);
              }}
            />
            {dateError && <p className="mt-1 text-xs text-[var(--ring-red)]">{dateError}</p>}
            <p className="mt-1 text-xs text-[var(--text-faint)]">Từ đầu tuần hiện tại ({minSessionDate()}) trở đi</p>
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
          Sau khi tạo, bạn sẽ được chuyển sang trang buổi tập để nhập điểm &amp; điểm danh.
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" onClick={submit}>Tạo buổi tập</Button>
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
