// Session detail: meta sections first, attendance collapsed by default.
import { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Calendar, MapPin, Settings } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useList } from '@/lib/hooks';
import type { SessionRow, DisciplineRow, TeamRow, TrainingPlanRow, SessionEquipmentLine } from '@/lib/types';
import { Spinner, Input, Label, Select, Textarea, Toast, Modal, cn } from '@/components/ui';
import { SessionEvaluation } from '@/components/SessionEvaluation';
import { SessionEquipmentPanel } from '@/components/SessionEquipmentPanel';
import { CollapsibleSection } from '@/components/CollapsibleSection';
import { teamBackUrl } from '@/lib/team-nav';

export function SessionDetailPage() {
  const { id } = useParams();
  const sessionId = Number(id);
  const nav = useNavigate();
  const location = useLocation();
  const returnTo = (location.state as {
    from?: string;
    teamTab?: string;
    ledgerResourceId?: number;
    openEquipment?: boolean;
  } | null)?.from;
  const ledgerResourceId = (location.state as { ledgerResourceId?: number } | null)?.ledgerResourceId;
  const openEquipmentOnLoad = (location.state as { openEquipment?: boolean } | null)?.openEquipment;
  const returnTeamTab = (location.state as { teamTab?: string } | null)?.teamTab;
  const qc = useQueryClient();
  const [toast, setToast] = useState<string | null>(null);
  const [toastVisible, setToastVisible] = useState(false);
  const [equipmentOpen, setEquipmentOpen] = useState(!!openEquipmentOnLoad);

  useEffect(() => {
    if (openEquipmentOnLoad) setEquipmentOpen(true);
  }, [openEquipmentOnLoad, sessionId]);

  const { data: session } = useQuery({
    queryKey: ['sessions', 'get', sessionId],
    queryFn: () => ipc<SessionRow>('sessions:get', sessionId),
  });
  const { data: team } = useQuery({
    queryKey: ['teams', 'get', session?.team_id],
    queryFn: () => ipc<TeamRow | null>('teams:get', session?.team_id),
    enabled: !!session?.team_id,
  });
  const { data: disciplines } = useList<DisciplineRow>('disciplines');
  const { data: plans } = useList<TrainingPlanRow>('trainingPlans');

  const { data: equipmentLines = [] } = useQuery({
    queryKey: ['sessions', 'equipment', sessionId],
    queryFn: () => ipc<SessionEquipmentLine[]>('sessions:equipmentList', sessionId),
    enabled: sessionId > 0,
  });

  const ammoTypeLabel = useMemo(() => {
    const gun = equipmentLines.find((l) => l.line_kind === 'gun');
    return gun?.ammo_resource_name
      ?? equipmentLines.find((l) => l.line_kind === 'ammo')?.resource_name
      ?? null;
  }, [equipmentLines]);

  const teamId = session?.team_id ?? 0;
  const teamDiscs = (disciplines ?? []).filter((d) => d.team_id === teamId);
  const teamPlans = (plans ?? []).filter((p) => p.team_id === teamId);

  const [form, setForm] = useState({
    title: '',
    session_date: '',
    discipline_id: 0,
    plan_id: 0,
    location: '',
    note: '',
    start_time: '08:00',
    end_time: '10:00',
  });

  useEffect(() => {
    if (!session) return;
    setForm({
      title: session.title ?? '',
      session_date: session.session_date,
      discipline_id: session.discipline_id ?? 0,
      plan_id: session.plan_id ?? 0,
      location: session.location ?? '',
      note: session.note ?? '',
      start_time: session.start_datetime?.slice(11, 16) ?? '08:00',
      end_time: session.end_datetime?.slice(11, 16) ?? '10:00',
    });
  }, [session]);

  const saveMeta = async () => {
    if (!form.session_date) return;
    await ipc('teams:updateSession', sessionId, {
      title: form.title || `Buổi tập ngày ${form.session_date}`,
      session_date: form.session_date,
      discipline_id: form.discipline_id || null,
      plan_id: form.plan_id || null,
      location: form.location || null,
      note: form.note || null,
      start_time: form.start_time,
      end_time: form.end_time,
    });
    await qc.invalidateQueries({ queryKey: ['sessions', 'get', sessionId] });
    await qc.invalidateQueries({ queryKey: ['teams', 'sessions', teamId] });
    await qc.invalidateQueries({ queryKey: ['teams'] });
    await qc.invalidateQueries({ queryKey: ['sessions'] });
    await qc.invalidateQueries({ queryKey: ['scheduleEvents'] });
  };

  const returnTeamId = (location.state as { from?: string; teamId?: number; teamTab?: string } | null)?.teamId ?? teamId;
  const planNavState = {
    from: 'team' as const,
    teamId: returnTeamId,
    teamTab: returnTeamTab ?? 'sessions',
    sessionId,
  };
  const teamBackUrlPath = teamId ? teamBackUrl(teamId, returnTeamTab) : '/teams';

  const handleAfterSave = () => {
    setToast('Đã lưu điểm danh & đánh giá.');
    setToastVisible(true);
    window.setTimeout(() => {
      setToastVisible(false);
      if (returnTo === 'team' && teamId) nav(teamBackUrlPath);
      else nav('/sessions');
    }, 1500);
  };

  const plan = plans?.find((p) => p.id === session?.plan_id);
  const discipline = disciplines?.find((d) => d.id === session?.discipline_id);

  if (!session) return <Spinner />;

  const backLabel = returnTo === 'ledger'
    ? 'Lịch sử trang thiết bị'
    : returnTo === 'team' && team?.name
      ? `Quản lý đội — ${team.name}`
      : 'Danh sách buổi tập';

  const goBack = () => {
    if (returnTo === 'ledger' && ledgerResourceId) {
      nav('/resources', { state: { openLedgerResourceId: ledgerResourceId } });
    } else if (returnTo === 'team' && teamId) {
      nav(teamBackUrlPath);
    } else {
      nav('/sessions');
    }
  };

  return (
    <div className="space-y-4">
      <button
        onClick={goBack}
        className="flex items-center gap-1 text-sm text-[var(--text-muted)] hover:text-[var(--text)]"
      >
        <ArrowLeft size={15} /> {backLabel}
      </button>

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">
            {session.title?.trim() || `Buổi tập ngày ${session.session_date}`}
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
            {team?.name && (
              <span className="font-medium text-[var(--text)]">{team.name}</span>
            )}
            {team?.name && (session.session_date || session.location || form.location) && (
              <span className="hidden text-[var(--text-faint)] sm:inline" aria-hidden>•</span>
            )}
            {session.session_date && (
              <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                <Calendar size={15} className="shrink-0 text-[var(--accent)]" aria-hidden />
                {session.session_date}
              </span>
            )}
            {(session.location || form.location) && (
              <>
                {session.session_date && (
                  <span className="hidden text-[var(--text-faint)] sm:inline" aria-hidden>•</span>
                )}
                <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                  <MapPin size={15} className="shrink-0 text-[var(--accent)]" aria-hidden />
                  {session.location || form.location}
                </span>
              </>
            )}
          </div>
        </div>
        <button
          type="button"
          title="Trang thiết bị buổi tập"
          onClick={() => setEquipmentOpen(true)}
          className={cn(
            'relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-all',
            'border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]',
            'hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)] hover:text-[var(--accent)] hover:shadow-sm',
            equipmentOpen && 'border-[var(--accent)] text-[var(--accent)] shadow-sm',
          )}
        >
          <Settings size={18} />
          {!session.inventory_finalized_at && (
            <span
              className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--surface)] bg-amber-500"
              aria-hidden
            />
          )}
          {session.inventory_finalized_at && (
            <span
              className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--surface)] bg-emerald-500"
              aria-hidden
            />
          )}
        </button>
      </div>

      <Modal
        open={equipmentOpen}
        onClose={() => setEquipmentOpen(false)}
        title="Trang thiết bị buổi tập"
        xl
      >
        <SessionEquipmentPanel
          inModal
          sessionId={sessionId}
          teamName={team?.name}
          finalizedAt={session.inventory_finalized_at}
          defaultLiveAmmoPerAthlete={session.default_live_ammo_per_athlete ?? 0}
          defaultDryFirePerAthlete={session.default_dry_fire_per_athlete ?? 0}
          onFinalizedChange={() => {
            qc.invalidateQueries({ queryKey: ['sessions', 'get', sessionId] });
            qc.invalidateQueries({ queryKey: ['sessions', 'equipment', sessionId] });
          }}
          onSaved={() => {
            setToast('Đã lưu cấu hình thiết bị buổi tập.');
            setToastVisible(true);
            window.setTimeout(() => setToastVisible(false), 2000);
          }}
        />
      </Modal>

      {plan && session.plan_id && (
        <button
          type="button"
          onClick={() => nav(`/plans/library/${session.plan_id}`, { state: planNavState })}
          className={cn(
            'group w-full rounded-xl border border-violet-200/80 border-l-4 border-l-violet-500',
            'bg-gradient-to-r from-violet-50/90 to-[var(--surface)] p-4 text-left',
            'transition-all duration-200 hover:border-violet-300 hover:shadow-md hover:from-violet-50',
          )}
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-violet-600/90">Giáo án áp dụng</div>
          <div className="mt-0.5 font-semibold text-[var(--text)] transition-colors group-hover:text-violet-800">
            {plan.title}
          </div>
          <div className="mt-1.5 text-xs text-violet-600/0 transition-all duration-200 group-hover:text-violet-600/90">
            Bấm để xem hoặc chỉnh sửa giáo án →
          </div>
        </button>
      )}

      <CollapsibleSection
        title="Nội dung chi tiết"
        subtitle="Thông số bắn, ghi chú buổi tập và nội dung giáo án"
        defaultOpen={false}
      >
        <div className="space-y-4">
          {discipline && (
            <div className="rounded-lg bg-[var(--bg-subtle)] p-3">
              <div className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">Nội dung bắn</div>
              <div className="mt-1 font-semibold text-[var(--text)]">{discipline.name}</div>
              <div className="mt-2 flex flex-wrap gap-3 text-sm text-[var(--text-muted)]">
                {discipline.distance_m != null && <span>Cự ly: <strong className="text-[var(--text)]">{discipline.distance_m}m</strong></span>}
                {discipline.series_count != null && <span>Loạt: <strong className="text-[var(--text)]">{discipline.series_count}</strong></span>}
                {discipline.shots_per_series != null && <span>Phát/loạt: <strong className="text-[var(--text)]">{discipline.shots_per_series}</strong></span>}
                {discipline.max_score != null && <span>Điểm tối đa: <strong className="text-[var(--text)]">{discipline.max_score}</strong></span>}
              </div>
            </div>
          )}
          {form.note && (
            <div>
              <div className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">Ghi chú buổi tập</div>
              <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--text)]">{form.note}</p>
            </div>
          )}
          {plan?.content && (
            <div>
              <div className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">Nội dung giáo án</div>
              <p className="mt-1 max-h-48 overflow-y-auto whitespace-pre-wrap text-sm text-[var(--text-muted)]">{plan.content}</p>
            </div>
          )}
          {!discipline && !form.note && !plan?.content && (
            <p className="text-sm text-[var(--text-muted)]">Chưa có nội dung chi tiết. Thêm ghi chú hoặc gắn giáo án trong phần thông tin buổi tập.</p>
          )}
        </div>
      </CollapsibleSection>

      <CollapsibleSection
        title="Thông tin buổi tập"
        subtitle="Tiêu đề, ngày giờ, địa điểm — chỉnh khi cần"
        defaultOpen={false}
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2">
            <Label>Tiêu đề</Label>
            <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Buổi tập..." />
          </div>
          <div>
            <Label>Ngày tập</Label>
            <Input type="date" value={form.session_date} onChange={(e) => setForm({ ...form, session_date: e.target.value })} />
          </div>
          <div>
            <Label>Nội dung</Label>
            <Select value={form.discipline_id} onChange={(e) => setForm({ ...form, discipline_id: Number(e.target.value) })}>
              <option value={0}>— Chọn —</option>
              {teamDiscs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </div>
          <div>
            <Label>Giáo án</Label>
            <Select value={form.plan_id} onChange={(e) => setForm({ ...form, plan_id: Number(e.target.value) })}>
              <option value={0}>— Không gắn —</option>
              {teamPlans.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </Select>
          </div>
          <div>
            <Label>Địa điểm</Label>
            <Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
          </div>
          <div>
            <Label>Bắt đầu</Label>
            <Input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} />
          </div>
          <div>
            <Label>Kết thúc</Label>
            <Input type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <Label>Ghi chú</Label>
            <Textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </div>
        </div>
      </CollapsibleSection>

      <SessionEvaluation
        sessionId={sessionId}
        teamId={teamId}
        scoreColumnsJson={session.score_columns_json}
        inventoryLocked={!!session.inventory_finalized_at}
        ammoTypeLabel={ammoTypeLabel}
        defaultLiveAmmo={session.default_live_ammo_per_athlete ?? 0}
        defaultDryFire={session.default_dry_fire_per_athlete ?? 0}
        onColumnsSaved={() => qc.invalidateQueries({ queryKey: ['sessions', 'get', sessionId] })}
        onBeforeSave={saveMeta}
        onAfterSave={handleAfterSave}
      />

      <Toast message={toast} visible={toastVisible} />
    </div>
  );
}
