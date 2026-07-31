import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, BookOpen, Pencil, X, ExternalLink, FileText, Copy, Printer } from 'lucide-react';
import { useGet, useList, useRemove } from '@/lib/hooks';
import { ipc } from '@/lib/ipc';
import { useAppDialog } from '@/lib/app-dialog';
import { skillGroupLabel, type SkillGroup } from '@/lib/skill-group';
import type {
  TrainingPlanRow,
  TrainingYearRow,
  PlanBoardColumn,
  PlanBoardCompetition,
  PlanBoardStage,
  PlanBoardAthlete,
  DisciplineRow,
  TeamRow,
  AmmoPlanUsage,
  AmmoPlanBucket,
} from '@/lib/types';
import {
  Card, Button, Badge, Spinner, EmptyState, PageHeader,
  Modal, Input, Label, Textarea, Select,
} from '@/components/ui';
import { PlanFileList } from '@/components/plan-files/PlanFileList';
import { PlanPrintDialog } from '@/components/plan-files/PlanPrintDialog';
import { CopyPlanModal } from '@/components/plan-files/CopyPlanModal';
import { AthleteStageCalendarModal } from '@/components/plan-files/AthleteStageCalendarModal';
import { AmmoPlanTemplateLibrary } from '@/components/plan-files/AmmoPlanTemplateLibrary';
import type { ReopenCalendarState } from '@/lib/plan-nav';

const BOARD_GROUPS: SkillGroup[] = ['group_1', 'group_2', 'group_3', 'unclassified'];

/** Hierarchy colors *inside* a column (not between skill-group columns). */
const LEVEL = {
  competition: {
    bg: 'color-mix(in srgb, var(--navy) 8%, white)',
    border: 'color-mix(in srgb, var(--navy) 22%, var(--border))',
    bar: 'var(--navy)',
    label: 'var(--navy)',
  },
  stage: {
    bg: 'color-mix(in srgb, var(--accent) 7%, white)',
    border: 'color-mix(in srgb, var(--accent) 28%, var(--border))',
    bar: 'var(--accent)',
    label: 'var(--accent)',
  },
  plan: {
    bg: 'var(--surface)',
    border: 'var(--border)',
    bar: 'var(--text-muted)',
    label: 'var(--text-muted)',
  },
} as const;

const stripHtml = (html: string) => {
  if (!html) return '';
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
};

/** Comma/semicolon-separated tags → unique trimmed tokens. */
const parseTags = (raw: string | null | undefined): string[] => {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,;|]/)) {
    const t = part.trim();
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
};

const planHasTag = (plan: TrainingPlanRow, tag: string) => {
  const want = tag.trim().toLowerCase();
  if (!want) return true;
  return parseTags(plan.tags).some((t) => t.toLowerCase() === want);
};

export function PlansPage() {
  const nav = useNavigate();
  const { yearId: rawYearId } = useParams();
  const yearId = Number(rawYearId);
  const [tab, setTab] = useState<'library' | 'board' | 'ammo'>('board');
  const { data: year, isLoading } = useQuery({
    queryKey: ['trainingYears', 'get', yearId],
    queryFn: () => ipc<TrainingYearRow | null>('trainingYears:get', yearId),
    enabled: Number.isInteger(yearId) && yearId > 0,
  });
  if (isLoading) return <Spinner />;
  if (!year) return <EmptyState title="Không tìm thấy năm" hint="Quay lại danh sách năm và chọn lại." />;
  return (
    <div className="space-y-4">
      <PageHeader
        title="Giáo án & Kế hoạch"
        subtitle={`Năm ${year.year} · giáo án, kế hoạch theo đẳng cấp và tiêu hao đạn`}
        actions={<Button onClick={() => nav('/plans')}>Quay lại danh sách năm</Button>}
      />
      <div role="tablist" aria-label="Giáo án và kế hoạch" className="mb-4 flex gap-1 overflow-x-auto border-b border-[var(--border)]">
        <TabBtn active={tab === 'board'} onClick={() => setTab('board')}>Kế hoạch</TabBtn>
        <TabBtn active={tab === 'library'} onClick={() => setTab('library')}>Thư viện giáo án</TabBtn>
        <TabBtn active={tab === 'ammo'} onClick={() => setTab('ammo')}>Kế hoạch đạn</TabBtn>
      </div>
      {tab === 'library' ? <LibraryTab yearId={yearId} /> : tab === 'ammo' ? <AmmoPlanTab year={year} /> : <PlanBoardTab yearId={yearId} />}
    </div>
  );
}

function TabBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-selected={active}
      role="tab"
      className={`-mb-px rounded-t-md border border-b-2 px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${active ? 'border-[var(--accent)] bg-[var(--accent)] font-semibold text-white' : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text)]'}`}
    >
      {children}
    </button>
  );
}

function LibraryTab({ yearId }: { yearId: number }) {
  const nav = useNavigate();
  const { confirm } = useAppDialog();
  const { data, isLoading, isError, error } = useList<TrainingPlanRow>('trainingPlans', { year_id: yearId });
  if (isError) return <EmptyState title="Không tải được giáo án" hint={(error as Error)?.message ?? 'Lỗi không xác định'} />;
  const remove = useRemove('trainingPlans');
  const [copyPlanId, setCopyPlanId] = useState<number | null>(null);

  const handleDelete = async (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    if (await confirm({ message: 'Bạn có chắc chắn muốn xóa giáo án này?', danger: true, confirmLabel: 'Xóa' })) {
      remove.mutate(id);
    }
  };

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button variant="primary" onClick={() => nav(`/plans/library/create?yearId=${yearId}`)}>
          <Plus size={16} /> Thêm giáo án
        </Button>
      </div>
      {isLoading ? <Spinner /> : !data || data.length === 0 ? (
        <EmptyState title="Chưa có giáo án" hint="Tạo giáo án đầu tiên" />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {data.map((p) => (
            <Card
              key={p.id}
              className="transition-all hover:bg-[var(--bg-subtle)] hover:shadow-sm"
            >
              <div className="cursor-pointer p-4" onClick={() => nav(`/plans/library/${p.id}?yearId=${yearId}`)}>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2 font-medium">
                    <BookOpen size={15} className="text-[var(--accent)]" />
                    {p.title}
                  </div>
                  <div className="flex gap-1">
                    <button
                      className="text-[var(--text-muted)] hover:text-[var(--accent)]"
                      title="Copy sang năm"
                      onClick={(e) => { e.stopPropagation(); setCopyPlanId(p.id); }}
                    >
                      <Copy size={14} />
                    </button>
                    <button
                      className="text-[var(--text-muted)] hover:text-red-600"
                      onClick={(e) => handleDelete(e, p.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
                {p.content && (
                  <p className="mt-2 line-clamp-3 text-sm text-[var(--text-muted)]">
                    {stripHtml(p.content)}
                  </p>
                )}
                {p.tags && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {parseTags(p.tags).map((t) => (
                      <Badge key={t} color="gray">{t}</Badge>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
      {copyPlanId != null && (
        <CopyPlanModal
          planId={copyPlanId}
          sourceYearId={yearId}
          open
          onClose={() => setCopyPlanId(null)}
        />
      )}
    </div>
  );
}

// ---- Ammo plan (training vs competition usage by athlete) ----

function AmmoPlanTab({ year }: { year: TrainingYearRow }) {
  const { data: teams = [] } = useList<TeamRow>('teams');
  const yearStart = `${year.year}-01-01`;
  const yearEnd = `${year.year}-12-31`;
  const [teamId, setTeamId] = useState(0);
  const [from, setFrom] = useState(yearStart);
  const [to, setTo] = useState(yearEnd);
  const [section, setSection] = useState<'training' | 'competition' | 'individual_plan'>('training');

  useEffect(() => {
    setFrom(yearStart);
    setTo(yearEnd);
  }, [yearStart, yearEnd]);

  const filter = useMemo(() => ({
    year: year.year,
    teamId: teamId > 0 ? teamId : null,
    from,
    to,
  }), [year.year, teamId, from, to]);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['ammoPlan', 'usage', filter],
    queryFn: () => ipc<AmmoPlanUsage>('ammoPlan:usage', filter),
  });

  const bucket = section === 'training'
    ? data?.training
    : section === 'competition'
      ? data?.competition
      : data?.individual_plan?.purpose === 'individual_plan'
        ? data.individual_plan
        : undefined;

  const sectionHint = section === 'individual_plan'
    ? 'Chỉ lấy khối kế hoạch đạn còn hiển thị trên lịch VĐV (trong giai đoạn, đúng nhóm đẳng cấp).'
    : 'Tập luyện theo đội / Thi đấu = tiêu hao thực tế từ buổi tập (có mặt). Thi đấu = buổi gắn lịch loại «thi đấu». Loại đạn lấy từ thiết bị buổi (kho).';

  return (
    <div className="space-y-4">
      <AmmoPlanTemplateLibrary year={year} />

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label>Đội</Label>
            <Select value={teamId} onChange={(e) => setTeamId(Number(e.target.value))}>
              <option value={0}>Tất cả đội</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Từ ngày</Label>
            <Input type="date" min={yearStart} max={yearEnd} value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <Label>Đến ngày</Label>
            <Input type="date" min={yearStart} max={yearEnd} value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="flex items-end">
            <Button
              className="w-full"
              onClick={() => { setTeamId(0); setFrom(yearStart); setTo(yearEnd); }}
            >
              Xóa lọc
            </Button>
          </div>
        </div>
        <p className="mt-2 text-[11px] text-[var(--text-muted)]">
          {sectionHint}
        </p>
      </Card>

      <div className="grid gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => setSection('training')}
          className={`rounded-xl border p-4 text-left transition ${
            section === 'training'
              ? 'border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_8%,white)] shadow-sm'
              : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Tập luyện theo đội</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-[var(--text)]">
            {data?.training.total_live_ammo ?? '—'}
            <span className="ml-1 text-sm font-medium text-[var(--text-muted)]">viên</span>
          </div>
          <div className="mt-1 text-xs text-[var(--text-muted)]">
            {data?.training.athlete_count ?? 0} VĐV · khô {data?.training.total_dry_fire ?? 0}
          </div>
        </button>
        <button
          type="button"
          onClick={() => setSection('individual_plan')}
          className={`rounded-xl border p-4 text-left transition ${
            section === 'individual_plan'
              ? 'border-orange-300 bg-orange-50 shadow-sm'
              : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Tập luyện cá nhân</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-[var(--text)]">
            {data?.individual_plan.total_live_ammo ?? '—'}
            <span className="ml-1 text-sm font-medium text-[var(--text-muted)]">viên kế hoạch</span>
          </div>
          <div className="mt-1 text-xs text-[var(--text-muted)]">
            {data?.individual_plan.athlete_count ?? 0} VĐV · từ lịch Kế hoạch
          </div>
        </button>
        <button
          type="button"
          onClick={() => setSection('competition')}
          className={`rounded-xl border p-4 text-left transition ${
            section === 'competition'
              ? 'border-[var(--navy)] bg-[color-mix(in_srgb,var(--navy)_8%,white)] shadow-sm'
              : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Thi đấu</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-[var(--text)]">
            {data?.competition.total_live_ammo ?? '—'}
            <span className="ml-1 text-sm font-medium text-[var(--text-muted)]">viên</span>
          </div>
          <div className="mt-1 text-xs text-[var(--text-muted)]">
            {data?.competition.athlete_count ?? 0} VĐV · khô {data?.competition.total_dry_fire ?? 0}
          </div>
        </button>
      </div>

      {isLoading ? (
        <Spinner />
      ) : isError ? (
        <EmptyState title="Không tải được" hint={(error as Error)?.message ?? 'Lỗi không xác định'} />
      ) : !bucket || bucket.athletes.length === 0 ? (
        <EmptyState
          title={
            section === 'training'
              ? 'Chưa có tiêu hao tập luyện theo đội'
              : section === 'individual_plan'
                ? 'Chưa có kế hoạch đạn cá nhân'
                : 'Chưa có tiêu hao thi đấu'
          }
          hint={
            section === 'individual_plan'
              ? 'Thêm kế hoạch đạn trên lịch VĐV (tab Kế hoạch) trong khoảng ngày đã lọc.'
              : 'Ghi đạn trên buổi tập (có mặt) và gắn loại đạn ở thiết bị buổi để hiện chi tiết.'
          }
        />
      ) : (
        <AmmoPlanAthleteTable key={section} bucket={bucket} section={section} />
      )}
    </div>
  );
}

function AmmoPlanAthleteTable({
  bucket,
  section,
}: {
  bucket: AmmoPlanBucket;
  section: 'training' | 'competition' | 'individual_plan';
}) {
  const isIndividual = section === 'individual_plan';
  const sectionTitle = section === 'training'
    ? 'Tập luyện theo đội'
    : isIndividual
      ? 'Tập luyện cá nhân'
      : 'Thi đấu';

  if (isIndividual && bucket.purpose !== 'individual_plan') {
    return (
      <EmptyState
        title="Không tải được kế hoạch cá nhân"
        hint="Thử tải lại trang. Dữ liệu tab này chỉ lấy từ lịch VĐV (tab Kế hoạch)."
      />
    );
  }

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-[var(--border)] px-4 py-3">
        <h3 className="text-sm font-semibold text-[var(--text)]">
          {sectionTitle} — chi tiết theo VĐV
        </h3>
        {isIndividual && (
          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
            Gộp theo loại đạn từ lịch VĐV. Mỗi dòng: tên đạn · tổng viên · số khối trên lịch.
          </p>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-[var(--bg-subtle)] text-xs uppercase tracking-wide text-[var(--text-muted)]">
            <tr>
              <th className="px-3 py-2 font-semibold">Vận động viên</th>
              <th className="px-3 py-2 font-semibold">{isIndividual ? 'Nhóm' : 'Đội'}</th>
              <th className="px-3 py-2 font-semibold">{isIndividual ? 'Chi tiết đạn kế hoạch' : 'Đạn đã dùng'}</th>
              <th className="px-3 py-2 font-semibold text-right">{isIndividual ? 'Tổng viên' : 'Thật'}</th>
              {!isIndividual && <th className="px-3 py-2 font-semibold text-right">Khô</th>}
              <th className="px-3 py-2 font-semibold text-right">{isIndividual ? 'Số kế hoạch' : 'Buổi'}</th>
            </tr>
          </thead>
          <tbody>
            {bucket.athletes.map((a) => (
              <tr key={a.athlete_id} className="border-t border-[var(--border)] align-top">
                <td className="px-3 py-2.5">
                  <div className="font-medium text-[var(--text)]">{a.athlete_name}</div>
                  {!isIndividual && a.skill_group && (
                    <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      {skillGroupLabel(a.skill_group as SkillGroup)}
                    </div>
                  )}
                </td>
                <td className="px-3 py-2.5 text-[var(--text-muted)]">
                  {isIndividual
                    ? skillGroupLabel(a.skill_group as SkillGroup)
                    : (a.team_name ?? '—')}
                </td>
                <td className="px-3 py-2.5">
                  {isIndividual ? (
                    !a.ammo_lines.length ? (
                      <span className="text-xs text-[var(--text-muted)]">—</span>
                    ) : (
                      <ul className="space-y-1.5">
                        {a.ammo_lines.filter((line) => line.live_ammo > 0).map((line) => (
                          <li
                            key={`${a.athlete_id}-${line.ammo_name}`}
                            className="rounded-md border border-orange-100 bg-orange-50/60 px-2.5 py-1.5"
                          >
                            <div className="text-xs font-semibold text-[var(--text)]">{line.ammo_name}</div>
                            <div className="mt-0.5 text-[11px] tabular-nums text-[var(--text-muted)]">
                              {line.live_ammo} viên
                              {line.session_count > 0 ? ` · ${line.session_count} kế hoạch` : ''}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )
                  ) : a.ammo_lines.length === 0 ? (
                    <span className="text-xs text-[var(--text-muted)]">—</span>
                  ) : (
                    <ul className="space-y-1">
                      {a.ammo_lines.map((line) => (
                        <li key={`${a.athlete_id}-${line.ammo_name}`} className="flex flex-wrap items-center gap-1.5">
                          <Badge color="gray">{line.ammo_name}</Badge>
                          <span className="text-xs tabular-nums text-[var(--text-muted)]">
                            {line.live_ammo} thật
                            {line.dry_fire > 0 ? ` · ${line.dry_fire} khô` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </td>
                <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-[var(--text)]">
                  {a.live_ammo}
                </td>
                {!isIndividual && (
                  <td className="px-3 py-2.5 text-right tabular-nums text-[var(--text-muted)]">
                    {a.dry_fire}
                  </td>
                )}
                <td className="px-3 py-2.5 text-right tabular-nums text-[var(--text-muted)]">
                  {a.session_count}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-[var(--border)] bg-[var(--bg-subtle)] text-sm font-semibold">
              <td className="px-3 py-2" colSpan={3}>
                Tổng ({bucket.athlete_count} VĐV)
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{bucket.total_live_ammo}</td>
              {!isIndividual && (
                <td className="px-3 py-2 text-right tabular-nums">{bucket.total_dry_fire}</td>
              )}
              <td className="px-3 py-2" />
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );
}

// ---- Plan board ----

type NameModalState =
  | { kind: 'create-comp'; skill_group: SkillGroup }
  | { kind: 'edit-comp'; id: number; name: string; note: string }
  | { kind: 'create-stage'; competition_id: number }
  | { kind: 'edit-stage'; id: number; name: string; note: string }
  | null;

function PlanBoardTab({ yearId }: { yearId: number }) {
  const nav = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const { confirm } = useAppDialog();
  const { data: tree, isLoading, isError, error } = useQuery({
    queryKey: ['planBoard', 'tree', yearId],
    queryFn: () => ipc<PlanBoardColumn[]>('planBoard:tree', yearId),
  });
  if (isError) return <EmptyState title="Không tải được kế hoạch" hint={(error as Error)?.message ?? 'Lỗi không xác định'} />;
  const { data: library } = useList<TrainingPlanRow>('trainingPlans', { year_id: yearId });

  const [nameModal, setNameModal] = useState<NameModalState>(null);
  const [nameVal, setNameVal] = useState('');
  const [noteVal, setNoteVal] = useState('');
  const [assignTarget, setAssignTarget] = useState<{ stage: PlanBoardStage; athlete: PlanBoardAthlete } | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [assignQ, setAssignQ] = useState('');
  const [assignTags, setAssignTags] = useState<string[]>([]);
  const [assignError, setAssignError] = useState('');
  const [viewPlanId, setViewPlanId] = useState<number | null>(null);
  const [calendarTarget, setCalendarTarget] = useState<{ stage: PlanBoardStage; athlete: PlanBoardAthlete } | null>(null);
  const [stageDateError, setStageDateError] = useState('');

  useEffect(() => {
    const reopen = (location.state as ReopenCalendarState | null)?.reopenCalendar;
    if (!reopen || !tree) return;
    for (const column of tree) {
      for (const competition of column.competitions) {
        for (const stage of competition.stages) {
          if (stage.id !== reopen.stageId) continue;
          const athlete = stage.athletes.find((a) => a.id === reopen.athleteId);
          if (!athlete) continue;
          setCalendarTarget({ stage, athlete });
          setViewPlanId(reopen.viewPlanId);
          nav(location.pathname, { replace: true, state: null });
          return;
        }
      }
    }
  }, [tree, location.state, location.pathname, nav]);

  const openCalendar = (stage: PlanBoardStage, athlete: PlanBoardAthlete) => {
    if (!stage.start_date || !stage.end_date) {
      setStageDateError('Giai đoạn chưa có ngày — hãy bổ sung ngày trước khi mở calendar');
      return;
    }
    setStageDateError('');
    setCalendarTarget({ stage, athlete });
  };

  const stageDateLabel = (stage: PlanBoardStage) => {
    if (!stage.start_date || !stage.end_date) return 'Chưa có ngày';
    const fmt = (value: string) => `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`;
    return `${fmt(stage.start_date)}–${fmt(stage.end_date)} · ${stage.week_count ?? '—'} tuần`;
  };

  const [stageStart, setStageStart] = useState('');
  const [stageEnd, setStageEnd] = useState('');


  const submitStageModal = async () => {
    const name = nameVal.trim();
    if (!name || !nameModal || (nameModal.kind !== 'create-stage' && nameModal.kind !== 'edit-stage')) return;
    if (!stageStart || !stageEnd) { setStageDateError('Ngày bắt đầu và kết thúc là bắt buộc'); return; }
    setStageDateError('');
    const note = noteVal.trim() || null;
    if (nameModal.kind === 'create-stage') await createStage.mutateAsync({ competition_id: nameModal.competition_id, name, note, start_date: stageStart, end_date: stageEnd });
    else await updateStage.mutateAsync({ id: nameModal.id, payload: { name, note, start_date: stageStart, end_date: stageEnd } });
    setNameModal(null);
  };

  const invalidate = () => qc.invalidateQueries({ queryKey: ['planBoard'] });

  const createComp = useMutation({
    mutationFn: (payload: { skill_group: string; name: string; note?: string | null }) =>
      ipc('planCompetitions:create', { ...payload, year_id: yearId }),
    onSuccess: invalidate,
  });
  const updateComp = useMutation({
    mutationFn: (vars: { id: number; payload: Record<string, unknown> }) =>
      ipc('planCompetitions:update', vars.id, vars.payload),
    onSuccess: invalidate,
  });
  const deleteComp = useMutation({
    mutationFn: (id: number) => ipc('planCompetitions:delete', id),
    onSuccess: invalidate,
  });
  const createStage = useMutation({
    mutationFn: (payload: { competition_id: number; name: string; note?: string | null; start_date: string; end_date: string }) =>
      ipc('planStages:create', payload),
    onSuccess: invalidate,
  });
  const updateStage = useMutation({
    mutationFn: (vars: { id: number; payload: Record<string, unknown> }) =>
      ipc('planStages:update', vars.id, vars.payload),
    onSuccess: invalidate,
  });
  const deleteStage = useMutation({
    mutationFn: (id: number) => ipc('planStages:delete', id),
    onSuccess: invalidate,
  });
  const setPlans = useMutation({
    mutationFn: (vars: { stageId: number; athleteId: number; planIds: number[] }) =>
      ipc('planStageAthletes:setPlans', vars.stageId, vars.athleteId, vars.planIds),
    onSuccess: invalidate,
  });

  const columns = useMemo(() => {
    const by = new Map((tree ?? []).map((c) => [c.skill_group, c]));
    return BOARD_GROUPS.map((sg) => by.get(sg) ?? { skill_group: sg, competitions: [] as PlanBoardCompetition[] });
  }, [tree]);

  const openCreateComp = (skill_group: SkillGroup) => {
    setNameModal({ kind: 'create-comp', skill_group });
    setNameVal('');
    setNoteVal('');
  };
  const openEditComp = (c: PlanBoardCompetition) => {
    setNameModal({ kind: 'edit-comp', id: c.id, name: c.name, note: c.note ?? '' });
    setNameVal(c.name);
    setNoteVal(c.note ?? '');
  };
  const openCreateStage = (competition_id: number) => {
    setNameModal({ kind: 'create-stage', competition_id });
    setNameVal('');
    setNoteVal('');
    setStageStart('');
    setStageEnd('');
    setStageDateError('');
  };
  const openEditStage = (s: PlanBoardStage) => {
    setNameModal({ kind: 'edit-stage', id: s.id, name: s.name, note: s.note ?? '' });
    setNameVal(s.name);
    setNoteVal(s.note ?? '');
    setStageStart(s.start_date ?? '');
    setStageEnd(s.end_date ?? '');
    setStageDateError('');
  };
  const openAssign = (stage: PlanBoardStage, athlete: PlanBoardAthlete) => {
    setAssignTarget({ stage, athlete });
    setPicked(athlete.plans.map((plan) => plan.id));
    setAssignQ('');
    setAssignTags([]);
    setAssignError('');
  };

  const availableTags = useMemo(() => {
    const map = new Map<string, string>(); // lower → display
    for (const p of library ?? []) {
      for (const t of parseTags(p.tags)) {
        const k = t.toLowerCase();
        if (!map.has(k)) map.set(k, t);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [library]);

  const filteredLibrary = useMemo(() => {
    const q = assignQ.trim().toLowerCase();
    return (library ?? []).filter((p) => {
      if (assignTags.length > 0 && !assignTags.every((t) => planHasTag(p, t))) return false;
      if (!q) return true;
      return (p.title ?? '').toLowerCase().includes(q);
    });
  }, [library, assignQ, assignTags]);

  const toggleAssignTag = (tag: string) => {
    setAssignTags((prev) => {
      const k = tag.toLowerCase();
      const has = prev.some((t) => t.toLowerCase() === k);
      return has ? prev.filter((t) => t.toLowerCase() !== k) : [...prev, tag];
    });
  };

  const submitNameModal = async () => {
    const name = nameVal.trim();
    if (!name || !nameModal) return;
    const note = noteVal.trim() || null;
    if (nameModal.kind === 'create-comp') {
      await createComp.mutateAsync({ skill_group: nameModal.skill_group, name, note });
    } else if (nameModal.kind === 'edit-comp') {
      await updateComp.mutateAsync({ id: nameModal.id, payload: { name, note } });
    } else if (nameModal.kind === 'create-stage') {
      if (!stageStart || !stageEnd) { setStageDateError('Ngày bắt đầu và kết thúc là bắt buộc'); return; }
      await createStage.mutateAsync({ competition_id: nameModal.competition_id, name, note, start_date: stageStart, end_date: stageEnd });
    } else {
      if (!stageStart || !stageEnd) { setStageDateError('Ngày bắt đầu và kết thúc là bắt buộc'); return; }
      await updateStage.mutateAsync({ id: nameModal.id, payload: { name, note, start_date: stageStart, end_date: stageEnd } });
    }
    setNameModal(null);
  };

  const submitAssign = async () => {
    if (!assignTarget) return;
    setAssignError('');
    try {
      await setPlans.mutateAsync({
        stageId: assignTarget.stage.id,
        athleteId: assignTarget.athlete.id,
        planIds: picked,
      });
      setAssignTarget(null);
    } catch (error) {
      setAssignError(error instanceof Error ? error.message : 'Không lưu được giáo án');
    }
  };

  const togglePick = (id: number) => {
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const removePlanFromAthlete = async (stage: PlanBoardStage, athlete: PlanBoardAthlete, planId: number) => {
    const next = athlete.plans.filter((plan) => plan.id !== planId).map((plan) => plan.id);
    await setPlans.mutateAsync({ stageId: stage.id, athleteId: athlete.id, planIds: next });
  };

  if (isLoading) return <Spinner />;

  const nameModalTitle =
    nameModal?.kind === 'create-comp' ? 'Tạo giải'
      : nameModal?.kind === 'edit-comp' ? 'Sửa giải'
        : nameModal?.kind === 'create-stage' ? 'Tạo giai đoạn'
          : nameModal?.kind === 'edit-stage' ? 'Sửa giai đoạn' : '';

  const pending =
    createComp.isPending || updateComp.isPending || createStage.isPending || updateStage.isPending || setPlans.isPending;

  return (
    <div className="space-y-3">
      {/* Hierarchy legend (inside a group, not between groups) */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text-muted)]">
        <span className="font-semibold uppercase tracking-wide text-[var(--text)]">Phân cấp trong nhóm:</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: LEVEL.competition.bar }} />
          Giải
        </span>
        <span className="text-[var(--text-faint)]">→</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: LEVEL.stage.bar }} />
          Giai đoạn
        </span>
        <span className="text-[var(--text-faint)]">→</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-[var(--border)]" style={{ background: LEVEL.plan.bg }} />
          Giáo án
        </span>
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="grid min-w-[1040px] grid-cols-4 gap-3">
          {columns.map((col) => {
            const nComp = col.competitions.length;
            const nStage = col.competitions.reduce((s, c) => s + c.stages.length, 0);
            const nPlan = col.competitions.reduce(
              (sum, competition) => sum + competition.stages.reduce(
                (stageSum, stage) => stageSum + stage.athletes.reduce(
                  (athleteSum, athlete) => athleteSum + athlete.plans.length,
                  0,
                ),
                0,
              ),
              0,
            );
            return (
              <div
                key={col.skill_group}
                className="flex min-h-[30rem] flex-col overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)]"
              >
                {/* Neutral admin column header */}
                <div className="sticky top-0 z-[1] border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-[var(--text)]">
                        {skillGroupLabel(col.skill_group)}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                        {nComp} giải · {nStage} giai đoạn · {nPlan} giáo án
                      </div>
                    </div>
                    <Button
                      variant="primary"
                      className="!px-2 !py-1 text-xs shrink-0"
                      onClick={() => openCreateComp(col.skill_group as SkillGroup)}
                    >
                      <Plus size={14} /> Giải
                    </Button>
                  </div>
                </div>

                <div className="flex flex-1 flex-col gap-2.5 p-2.5">
                  {col.competitions.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-8 text-center">
                      <p className="text-xs text-[var(--text-muted)]">Chưa có giải</p>
                      <button
                        className="text-xs font-semibold text-[var(--accent)] hover:underline"
                        onClick={() => openCreateComp(col.skill_group as SkillGroup)}
                      >
                        + Tạo giải đầu tiên
                      </button>
                    </div>
                  ) : (
                    col.competitions.map((comp) => (
                      <article
                        key={comp.id}
                        className="overflow-hidden rounded-md border bg-[var(--surface)]"
                        style={{ borderColor: LEVEL.competition.border }}
                      >
                        {/* Level 1: Giải */}
                        <header
                          className="flex items-start justify-between gap-2 border-b px-3 py-2"
                          style={{
                            background: LEVEL.competition.bg,
                            borderColor: LEVEL.competition.border,
                            borderLeft: `3px solid ${LEVEL.competition.bar}`,
                          }}
                        >
                          <div className="min-w-0">
                            <h3
                              className="truncate text-sm font-semibold"
                              style={{ color: LEVEL.competition.label }}
                            >
                              {comp.name}
                            </h3>
                            {comp.note && (
                              <p className="mt-0.5 line-clamp-2 text-xs text-[var(--text-muted)]">{comp.note}</p>
                            )}
                          </div>
                          <div className="flex shrink-0 gap-0.5 pt-0.5">
                            <button
                              className="rounded p-1 text-[var(--text-muted)] hover:bg-white/60 hover:text-[var(--text)]"
                              title="Sửa giải"
                              onClick={() => openEditComp(comp)}
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              className="rounded p-1 text-[var(--text-muted)] hover:bg-red-50 hover:text-red-600"
                              title="Xóa giải"
                              onClick={() => {
                                void (async () => {
                                  if (await confirm({
                                    message: `Xóa giải "${comp.name}" và mọi giai đoạn bên trong?`,
                                    danger: true,
                                    confirmLabel: 'Xóa',
                                  })) deleteComp.mutate(comp.id);
                                })();
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </header>

                        {/* Level 2: Giai đoạn */}
                        <div className="space-y-2 p-2">
                          {comp.stages.length === 0 ? (
                            <p className="px-1 py-2 text-center text-[11px] text-[var(--text-faint)]">
                              Chưa có giai đoạn
                            </p>
                          ) : (
                            comp.stages.map((stage) => (
                              <div
                                key={stage.id}
                                className="rounded-md border"
                                style={{
                                  borderColor: LEVEL.stage.border,
                                  background: LEVEL.stage.bg,
                                  borderLeft: `3px solid ${LEVEL.stage.bar}`,
                                }}
                              >
                                <div
                                  className="flex items-start justify-between gap-1 border-b px-2.5 py-1.5"
                                  style={{ borderColor: LEVEL.stage.border }}
                                >
                                  <div className="min-w-0">
                                    <div
                                      className="truncate text-xs font-semibold"
                                      style={{ color: LEVEL.stage.label }}
                                    >
                                      {stage.name}
                                    </div>
                                    <div className="truncate text-[10px] text-[var(--text-muted)]">{stageDateLabel(stage)}</div>
                                  </div>
                                  <div className="flex shrink-0 gap-0.5">
                                    <button
                                      className="rounded p-1 text-[var(--text-muted)] hover:bg-white/70 hover:text-[var(--text)]"
                                      title="Sửa giai đoạn"
                                      onClick={() => openEditStage(stage)}
                                    >
                                      <Pencil size={12} />
                                    </button>
                                    <button
                                      className="rounded p-1 text-[var(--text-muted)] hover:bg-red-50 hover:text-red-600"
                                      title="Xóa giai đoạn"
                                      onClick={() => {
                                        void (async () => {
                                          if (await confirm({
                                            message: `Xóa giai đoạn "${stage.name}"?`,
                                            danger: true,
                                            confirmLabel: 'Xóa',
                                          })) deleteStage.mutate(stage.id);
                                        })();
                                      }}
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </div>
                                </div>

                                {/* Level 3: VĐV + giáo án riêng */}
                                <div className="space-y-2 px-2.5 py-2">
                                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                                    Vận động viên ({stage.athletes.length})
                                  </div>
                                  {stage.athletes.length === 0 ? (
                                    <p className="text-[11px] text-[var(--text-faint)]">Chưa có VĐV active trong nhóm</p>
                                  ) : (
                                    <ul className="space-y-1.5">
                                      {stage.athletes.map((athlete) => (
                                        <li key={athlete.id} className="rounded border bg-[var(--surface)] px-2 py-1.5" style={{ borderColor: LEVEL.plan.border }}>
                                          <div className="flex items-center gap-1.5">
                                            <div className="min-w-0 flex-1">
                                              <div className="truncate text-[11px] font-semibold text-[var(--text)]">{athlete.full_name} · {athlete.plans.length} giáo án</div>
                                              {athlete.athlete_code && <div className="text-[10px] text-[var(--text-muted)]">{athlete.athlete_code}</div>}
                                            </div>
                                            <button
                                              type="button"
                                              className="shrink-0 rounded border border-dashed border-[var(--border)] px-1.5 py-1 text-[10px] font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
                                              onClick={() => openCalendar(stage, athlete)}
                                              title="Mở calendar cá nhân"
                                            >
                                              Calendar
                                            </button>
                                          </div>
                                          {athlete.plans.length === 0 ? (
                                            <p className="mt-1 text-[10px] text-[var(--text-faint)]">Chưa gán giáo án</p>
                                          ) : (
                                            <ul className="mt-1 space-y-1">
                                              {athlete.plans.map((plan) => (
                                                <li key={plan.id} className="flex items-center gap-1 rounded border bg-[var(--bg-subtle)] px-1.5 py-1">
                                                  <button className="min-w-0 flex-1 truncate text-left text-[10px] font-medium text-[var(--text)] hover:underline" onClick={() => setViewPlanId(plan.id)} title={`Xem chi tiết: ${plan.title}`}>
                                                    {plan.title}
                                                  </button>
                                                  <button className="shrink-0 rounded p-0.5 text-[var(--text-muted)] hover:text-red-600" title="Gỡ giáo án" onClick={() => { void removePlanFromAthlete(stage, athlete, plan.id); }}>
                                                    <X size={10} />
                                                  </button>
                                                </li>
                                              ))}
                                            </ul>
                                          )}
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
                              </div>
                            ))
                          )}

                          <button
                            type="button"
                            className="w-full rounded border border-dashed border-[var(--border)] px-2 py-2 text-xs font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text)]"
                            onClick={() => openCreateStage(comp.id)}
                          >
                            + Thêm giai đoạn
                          </button>
                        </div>
                      </article>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <Modal open={!!nameModal} onClose={() => setNameModal(null)} title={nameModalTitle}>
        <div className="space-y-3">
          <div>
            <Label>Tên</Label>
            <Input
              value={nameVal}
              onChange={(e) => setNameVal(e.target.value)}
              placeholder={nameModal?.kind.includes('comp') ? 'VD: Giải quốc gia 2026' : 'VD: Giai đoạn chuẩn bị'}
              autoFocus
            />
          </div>
          {(nameModal?.kind === 'create-stage' || nameModal?.kind === 'edit-stage') && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label>Ngày bắt đầu</Label><Input type="date" value={stageStart} onChange={(e) => setStageStart(e.target.value)} /></div>
              <div><Label>Ngày kết thúc</Label><Input type="date" value={stageEnd} onChange={(e) => setStageEnd(e.target.value)} /></div>
            </div>
          )}
          <div>
            <Label>Ghi chú</Label>
            <Textarea rows={2} value={noteVal} onChange={(e) => setNoteVal(e.target.value)} />
          </div>
          {stageDateError && <p className="text-sm text-red-600">{stageDateError}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <Button onClick={() => setNameModal(null)}>Hủy</Button>
            <Button variant="primary" disabled={!nameVal.trim() || pending} onClick={() => { void submitNameModal(); }}>
              Lưu
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!assignTarget}
        onClose={() => setAssignTarget(null)}
        title={assignTarget ? `Gán giáo án — ${assignTarget.athlete.full_name} · ${assignTarget.stage.name}` : 'Gán giáo án'}
        wide
      >
        <div className="space-y-3">
          {!library || library.length === 0 ? (
            <EmptyState title="Thư viện trống" hint="Tạo giáo án ở tab Thư viện giáo án trước." />
          ) : (
            <>
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <Label>Lọc theo thẻ (tag)</Label>
                  {assignTags.length > 0 && (
                    <button
                      type="button"
                      className="text-xs font-medium text-[var(--text-muted)] hover:underline"
                      onClick={() => setAssignTags([])}
                    >
                      Xóa thẻ đã chọn
                    </button>
                  )}
                </div>
                {availableTags.length === 0 ? (
                  <p className="rounded-md border border-[var(--border)] px-3 py-2 text-xs text-[var(--text-muted)]">Chưa có thẻ.</p>
                ) : (
                  <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)]/40 p-2">
                    {availableTags.map((tag) => {
                      const active = assignTags.some((t) => t.toLowerCase() === tag.toLowerCase());
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => toggleAssignTag(tag)}
                          className={
                            active
                              ? 'rounded-full bg-[var(--navy)] px-2.5 py-1 text-xs font-semibold text-white'
                              : 'rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:border-[var(--navy)]/40'
                          }
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <Label>Tìm theo tên</Label>
                <Input
                  value={assignQ}
                  onChange={(e) => setAssignQ(e.target.value)}
                  placeholder="Tên giáo án…"
                  autoFocus
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                <span>
                  Hiển thị {filteredLibrary.length}/{library.length} · Đã chọn {picked.length}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="font-medium text-[var(--accent)] hover:underline"
                    onClick={() => setPicked((prev) => {
                      const ids = filteredLibrary.map((p) => p.id);
                      return Array.from(new Set([...prev, ...ids]));
                    })}
                    disabled={filteredLibrary.length === 0}
                  >
                    Chọn tất cả đang lọc
                  </button>
                  <button
                    type="button"
                    className="font-medium text-[var(--text-muted)] hover:underline"
                    onClick={() => {
                      const drop = new Set(filteredLibrary.map((p) => p.id));
                      setPicked((prev) => prev.filter((id) => !drop.has(id)));
                    }}
                    disabled={filteredLibrary.length === 0}
                  >
                    Bỏ chọn đang lọc
                  </button>
                </div>
              </div>

              <div className="max-h-[46vh] space-y-1 overflow-y-auto">
                {filteredLibrary.length === 0 ? (
                  <p className="py-8 text-center text-sm text-[var(--text-muted)]">
                    Không có giáo án khớp bộ lọc.
                  </p>
                ) : (
                  filteredLibrary.map((p) => {
                    const checked = picked.includes(p.id);
                    const tags = parseTags(p.tags);
                    return (
                      <label
                        key={p.id}
                        className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--border)] px-3 py-2 hover:bg-[var(--bg-subtle)]"
                      >
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={checked}
                          onChange={() => togglePick(p.id)}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-[var(--text)]">{p.title}</span>
                          {tags.length > 0 ? (
                            <span className="mt-1.5 flex flex-wrap gap-1">
                              {tags.map((t) => {
                                const on = assignTags.some((x) => x.toLowerCase() === t.toLowerCase());
                                return (
                                  <span
                                    key={t}
                                    className={
                                      on
                                        ? 'rounded-full bg-[var(--navy)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--navy)] ring-1 ring-[var(--navy)]/25'
                                        : 'rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)]'
                                    }
                                  >
                                    {t}
                                  </span>
                                );
                              })}
                            </span>
                          ) : (
                            <span className="mt-1 block text-[11px] text-[var(--text-faint)]">Chưa có thẻ</span>
                          )}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </>
          )}
          {assignError && <p className="text-sm text-red-600">{assignError}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <Button onClick={() => setAssignTarget(null)}>Hủy</Button>
            <Button variant="primary" disabled={pending || !library?.length} onClick={() => { void submitAssign(); }}>
              Lưu gán ({picked.length})
            </Button>
          </div>
        </div>
      </Modal>

      {stageDateError && !nameModal && <p className="text-sm text-red-600">{stageDateError}</p>}
      <AthleteStageCalendarModal
        stage={calendarTarget?.stage ?? ({ id: 0, name: '', start_date: null, end_date: null } as PlanBoardStage)}
        athlete={calendarTarget?.athlete ?? ({ id: 0, full_name: '', athlete_code: null, avatar_path: null, plans: [] } as PlanBoardAthlete)}
        open={calendarTarget != null}
        onClose={() => setCalendarTarget(null)}
        onOpenPlan={(id) => { setViewPlanId(id); }}
      />
      <PlanDetailModal
        planId={viewPlanId}
        open={viewPlanId != null}
        onClose={() => { setViewPlanId(null); }}
        onEdit={(id) => {
          if (!calendarTarget) {
            setViewPlanId(null);
            nav(`/plans/library/${id}?yearId=${yearId}`);
            return;
          }
          nav(`/plans/library/${id}?yearId=${yearId}`, {
            state: {
              from: 'calendar',
              yearId,
              planId: id,
              stageId: calendarTarget.stage.id,
              athleteId: calendarTarget.athlete.id,
            },
          });
        }}
      />
    </div>
  );
}

function PlanDetailModal({
  planId,
  open,
  onClose,
  onEdit,
}: {
  planId: number | null;
  open: boolean;
  onClose: () => void;
  onEdit: (id: number) => void;
}) {
  const { data: plan, isLoading, isError } = useGet<TrainingPlanRow>('trainingPlans', open ? planId : null);
  const { data: disciplines = [] } = useList<DisciplineRow>('disciplines');
  const { data: teams = [] } = useList<TeamRow>('teams');

  const discName = plan?.discipline_id
    ? disciplines.find((d) => d.id === plan.discipline_id)?.name
    : null;
  const teamName = plan?.team_id
    ? teams.find((t) => t.id === plan.team_id)?.name
    : null;
  const tags = parseTags(plan?.tags);
  const [printOpen, setPrintOpen] = useState(false);

  return (
    <>
    <Modal
      open={open}
      onClose={onClose}
      title={plan?.title ? `Giáo án: ${plan.title}` : 'Chi tiết giáo án'}
      xl
      elevated
    >
      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : isError || !plan ? (
        <EmptyState title="Không tải được giáo án" hint="Giáo án có thể đã bị xóa khỏi thư viện." />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-2">
              <h3 className="text-lg font-bold text-[var(--text)]">{plan.title}</h3>
              <div className="flex flex-wrap gap-1.5">
                {teamName && <Badge color="navy">{teamName}</Badge>}
                {discName && <Badge color="blue">{discName}</Badge>}
                {tags.map((t) => <Badge key={t} color="gray">{t}</Badge>)}
                {!teamName && !discName && tags.length === 0 && (
                  <span className="text-xs text-[var(--text-muted)]">Chưa gắn đội / môn / thẻ</span>
                )}
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button onClick={onClose}>Đóng</Button>
              <Button onClick={() => setPrintOpen(true)}>
                <Printer size={14} /> In giáo án
              </Button>
              <Button variant="primary" onClick={() => onEdit(plan.id)}>
                <ExternalLink size={14} /> Sửa trong thư viện
              </Button>
            </div>
          </div>

          <PlanFileList planId={plan.id} />

          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)]/40">
            <div className="flex items-center gap-1.5 border-b border-[var(--border)] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              <FileText size={13} />
              Ghi chú
            </div>
            {plan.content && plan.content.replace(/<[^>]*>/g, '').trim() ? (
              <div
                className="plan-preview prose prose-sm max-w-none px-4 py-3 text-sm text-[var(--text)]
                  [&_h1]:text-xl [&_h1]:font-bold [&_h2]:text-lg [&_h2]:font-bold [&_h3]:text-base [&_h3]:font-semibold
                  [&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5
                  [&_img]:max-h-80 [&_img]:rounded-lg [&_table]:w-full [&_table]:border-collapse
                  [&_td]:border [&_td]:border-[var(--border)] [&_td]:px-2 [&_td]:py-1
                  [&_th]:border [&_th]:border-[var(--border)] [&_th]:bg-[var(--bg-subtle)] [&_th]:px-2 [&_th]:py-1"
                // Coach-authored HTML from Quill (local offline LMS)
                dangerouslySetInnerHTML={{ __html: plan.content }}
              />
            ) : (
              <p className="px-4 py-8 text-center text-sm text-[var(--text-muted)]">Chưa có ghi chú.</p>
            )}
          </div>
        </div>
      )}
    </Modal>
    <PlanPrintDialog
      open={printOpen}
      onClose={() => setPrintOpen(false)}
      plan={plan ?? null}
      teamName={teamName}
      disciplineName={discName}
      tags={tags}
    />
    </>
  );
}
