// Sessions list: create a training session, filter by team, drill into records.
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, Target, ChevronRight, Search } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useList } from '@/lib/hooks';
import { minSessionDate, sessionDateError, defaultSessionDate } from '@/lib/dates';
import type { DisciplineRow, SessionRow, TeamDetailed, TrainingPlanRow } from '@/lib/types';
import { getSessionEquipmentStatus, matchesEquipmentFilter, type SessionEquipmentFilter } from '@/lib/session-equipment-status';
import {
  Card, PageHeader, Button, Input, Select, Label, Modal, Badge, Spinner, EmptyState,
} from '@/components/ui';
import { DatePicker } from '@/components/DatePicker';
import { formatDisplayDate } from '@shared/date-utils';

interface SessionDetailed extends SessionRow {
  discipline_name?: string | null;
  team_name?: string | null;
  plan_title?: string | null;
  equipment_gun_count?: number;
}

export function SessionsPage() {
  const nav = useNavigate();
  const { data, isLoading } = useQuery({
    queryKey: ['sessions', 'listDetailed'],
    queryFn: () => ipc<SessionDetailed[]>('sessions:listDetailed'),
  });
  const { data: teams } = useQuery({
    queryKey: ['teams', 'listDetailed'],
    queryFn: () => ipc<TeamDetailed[]>('teams:listDetailed'),
  });
  const { data: disciplines } = useList<DisciplineRow>('disciplines');
  const { data: plans } = useList<TrainingPlanRow>('trainingPlans');
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [teamFilter, setTeamFilter] = useState<number>(0);
  const [equipmentFilter, setEquipmentFilter] = useState<SessionEquipmentFilter>('all');
  const [f, setF] = useState({
    team_id: 0, session_date: defaultSessionDate(), discipline_id: 0, plan_id: 0, location: '', title: '',
    start_time: '08:00', end_time: '10:00',
  });
  const [dateError, setDateError] = useState<string | null>(null);

  const teamDiscs = (disciplines ?? []).filter((d) => !f.team_id || d.team_id == null || Number(d.team_id) === Number(f.team_id));
  const teamPlans = (plans ?? []).filter((p) => !f.team_id || p.team_id == null || Number(p.team_id) === Number(f.team_id));

  const filtered = useMemo(() => {
    return (data ?? []).filter((s) => {
      if (teamFilter && s.team_id !== teamFilter) return false;
      const equipStatus = getSessionEquipmentStatus(s).status;
      if (!matchesEquipmentFilter(equipStatus, equipmentFilter)) return false;
      if (q && !`${s.title ?? ''} ${s.team_name ?? ''} ${s.discipline_name ?? ''}`.toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    });
  }, [data, q, teamFilter, equipmentFilter]);

  const submit = async () => {
    const err = sessionDateError(f.session_date);
    if (err) {
      setDateError(err);
      return;
    }
    if (!f.team_id) return;
    const created = await ipc<SessionRow>('teams:createSession', f.team_id, {
      title: f.title || `Buổi tập ${formatDisplayDate(f.session_date)}`,
      session_date: f.session_date,
      discipline_id: f.discipline_id || null,
      plan_id: f.plan_id || null,
      location: f.location || null,
      start_time: f.start_time,
      end_time: f.end_time,
    });
    setOpen(false);
    setDateError(null);
    setF({
      team_id: 0, session_date: defaultSessionDate(), discipline_id: 0, plan_id: 0, location: '', title: '',
      start_time: '08:00', end_time: '10:00',
    });
    if ((created as SessionRow)?.id) nav(`/sessions/${(created as SessionRow).id}`, { state: { from: 'sessions' } });
  };

  return (
    <div>
      <PageHeader
        title="Buổi tập"
        subtitle="Ghi nhận kết quả, điểm số, ảnh xác nhận và nhận xét cho từng VĐV"
        actions={<Button variant="primary" onClick={() => setOpen(true)}><Plus size={16} /> Tạo buổi tập</Button>}
      />

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-faint)]" />
          <Input className="pl-9" placeholder="Tìm buổi tập, đội, nội dung..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select className="sm:w-64" value={teamFilter} onChange={(e) => setTeamFilter(Number(e.target.value))}>
          <option value={0}>Tất cả đội</option>
          {teams?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
        <Select
          className="sm:w-56"
          value={equipmentFilter}
          onChange={(e) => setEquipmentFilter(e.target.value as SessionEquipmentFilter)}
        >
          <option value="all">Tất cả thiết bị</option>
          <option value="configuring">Chưa cấu hình</option>
          <option value="not_finalized">Chưa chốt kho</option>
          <option value="completed">Hoàn thành</option>
        </Select>
      </div>

      {isLoading ? (
        <Spinner />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={equipmentFilter !== 'all' ? 'Không có buổi phù hợp bộ lọc' : 'Chưa có buổi tập'}
          hint={equipmentFilter !== 'all' ? 'Thử đổi bộ lọc thiết bị / kho hoặc đội.' : 'Tạo buổi tập từ trang Đội hoặc tại đây.'}
        />
      ) : (
        <div className="space-y-2">
          {filtered.map((s) => {
            const equipMeta = getSessionEquipmentStatus(s);
            return (
            <Card
              key={s.id}
              className="group p-0"
            >
              <div
                className="flex cursor-pointer items-center justify-between p-4 transition-colors group-hover:bg-[var(--bg-subtle)]"
                onClick={() => nav(`/sessions/${s.id}`, { state: { from: 'sessions' } })}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Target size={18} className="shrink-0 text-[var(--text-muted)]" />
                  <div className="min-w-0">
                    <div className="truncate font-medium">{s.title || 'Buổi tập'}</div>
                    <div className="text-sm text-[var(--text-muted)]">
                      {formatDisplayDate(s.session_date)} • {s.discipline_name || '—'}
                      {s.location ? ` • ${s.location}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge color={equipMeta.color}>{equipMeta.label}</Badge>
                  {s.plan_title && <Badge color="amber">📘 {s.plan_title}</Badge>}
                  <Badge color="blue">{s.team_name || 'Chưa gán đội'}</Badge>
                  <ChevronRight size={16} className="text-[var(--text-muted)]" />
                </div>
              </div>
            </Card>
            );
          })}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Tạo buổi tập">
        <div className="space-y-3">
          <div>
            <Label>Đội <span className="text-[var(--ring-red)]">*</span></Label>
            <Select value={f.team_id} onChange={(e) => setF({ ...f, team_id: Number(e.target.value), discipline_id: 0, plan_id: 0 })}>
              <option value={0}>— Chọn đội —</option>
              {teams?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </div>
          <div><Label>Tiêu đề</Label><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Buổi tập sáng" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Ngày <span className="text-[var(--ring-red)]">*</span></Label>
              <DatePicker
                min={minSessionDate()}
                value={f.session_date}
                onChange={(v) => {
                  setF({ ...f, session_date: v });
                  setDateError(null);
                }}
              />
              {dateError && <p className="mt-1 text-xs text-[var(--ring-red)]">{dateError}</p>}
              <p className="mt-1 text-xs text-[var(--text-faint)]">Từ đầu tuần hiện tại ({minSessionDate()}) trở đi</p>
            </div>
            <div>
              <Label>Nội dung</Label>
              <Select value={f.discipline_id} onChange={(e) => setF({ ...f, discipline_id: Number(e.target.value) })}>
                <option value={0}>— Chọn —</option>
                {teamDiscs.length > 0 ? teamDiscs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>) : <option disabled>— Không có nội dung —</option>}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Bắt đầu</Label><Input type="time" value={f.start_time} onChange={(e) => setF({ ...f, start_time: e.target.value })} /></div>
            <div><Label>Kết thúc</Label><Input type="time" value={f.end_time} onChange={(e) => setF({ ...f, end_time: e.target.value })} /></div>
          </div>
          <div>
            <Label>Giáo án áp dụng</Label>
            <Select value={f.plan_id} onChange={(e) => setF({ ...f, plan_id: Number(e.target.value) })}>
              <option value={0}>— Không gắn giáo án —</option>
              {teamPlans.length > 0 ? teamPlans.map((p) => <option key={p.id} value={p.id}>{p.title}</option>) : <option disabled>— Không có giáo án —</option>}
            </Select>
          </div>
          <div><Label>Địa điểm</Label><Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="Trường bắn" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setOpen(false)}>Hủy</Button>
            <Button variant="primary" onClick={submit} disabled={!f.team_id || !f.session_date}>Tạo & nhập kết quả</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}