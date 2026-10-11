// Athlete detail: profile header + overview + 3-dimension tabs (performance / psychology / health).
import { useEffect, useState } from 'react';
import { useParams, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidateEntityDomain } from '@/lib/query-invalidation';
import {
  ArrowLeft, Plus, Pencil, Phone, CalendarDays,
  TrendingUp, TrendingDown, Crosshair, Activity, Award, Medal,
  ChevronDown, Trophy, Shirt, RefreshCw, Tag, X, Trash2,
} from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from 'recharts';
import { useList, useCreate, useUpdate, useInvalidate } from '@/lib/hooks';
import { ipc } from '@/lib/ipc';
import { AthleteTagManageModal } from '@/components/AthleteTagManageModal';
import type { AthleteEvaluationHistory, AthleteTagSummary } from '@/lib/types';
import type { AthleteTagColor } from '@shared/athlete-tags';

const TAG_COLOR_CLASSES: Record<AthleteTagColor, string> = {
  red: 'bg-red-100 text-red-800 ring-red-200', orange: 'bg-orange-100 text-orange-800 ring-orange-200',
  yellow: 'bg-yellow-100 text-yellow-900 ring-yellow-200', green: 'bg-green-100 text-green-800 ring-green-200',
  blue: 'bg-blue-100 text-blue-800 ring-blue-200', purple: 'bg-purple-100 text-purple-800 ring-purple-200',
  pink: 'bg-pink-100 text-pink-800 ring-pink-200', teal: 'bg-teal-100 text-teal-800 ring-teal-200',
};

function TagChip({ tag, onClick }: { tag: AthleteTagSummary; onClick?: () => void }) {
  const lastUsed = tag.last_used_at ? ` · gần nhất ${tag.last_used_at}` : '';
  const chip = <span title={`${tag.name}: ${tag.usage_count} lần${lastUsed}`} className={`inline-flex flex-wrap items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold ring-1 ${TAG_COLOR_CLASSES[tag.color]}`}><Tag size={12} aria-hidden="true" />{tag.name}<span className="font-normal">Tổng {tag.usage_count}</span><span className="font-normal">Thi tuyển {tag.selection_usage_count}</span><span className="font-normal">Tập luyện {tag.training_usage_count}</span><span className="font-normal">{tag.last_used_at ? `Gần nhất ${tag.last_used_at}` : 'Chưa dùng'}</span></span>;
  return onClick ? <button type="button" onClick={onClick} aria-label={`Lọc lịch sử theo tag ${tag.name}`}>{chip}</button> : chip;
}

function HistoryTags({ tags }: { tags: Array<{ id: number; name: string; color: AthleteTagColor }> }) {
  return <div className="mt-1 flex flex-wrap gap-1">{tags.map((tag) => <span key={tag.id} className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ring-1 ${TAG_COLOR_CLASSES[tag.color]}`}>{tag.name}</span>)}</div>;
}

function TagSummaryAndHistory({ athleteId }: { athleteId: number }) {
  const [tagFilterId, setTagFilterId] = useState<number | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const summaryQuery = useQuery({
    queryKey: ['athleteTags', 'summary', athleteId],
    queryFn: () => ipc<AthleteTagSummary[]>('athleteTags:summary', { athlete_id: athleteId }),
    enabled: athleteId > 0,
  });
  const historyQuery = useQuery({
    queryKey: ['athletes', 'evaluationHistory', athleteId, tagFilterId],
    queryFn: () => ipc<AthleteEvaluationHistory>('athletes:evaluationHistory', { athlete_id: athleteId, ...(tagFilterId == null ? {} : { tag_id: tagFilterId }) }),
    enabled: athleteId > 0,
  });

  return (
    <div className="space-y-5">
      <div>
        <div className="mb-3 flex items-center justify-between gap-3">
          <SectionLabel><span className="inline-flex items-center gap-1.5"><Tag size={14} /> Tag đánh giá</span></SectionLabel>
          <Button size="sm" variant="primary" onClick={() => setManageOpen(true)}><Tag size={14} /> Quản lý tag</Button>
        </div>
        {summaryQuery.isLoading ? <Card className="h-20 animate-pulse" aria-label="Đang tải tag" /> : summaryQuery.isError ? (
          <Card className="flex items-center justify-between gap-3 p-4 text-sm text-red-600"><span>Không tải được tổng hợp tag.</span><Button size="sm" onClick={() => summaryQuery.refetch()}><RefreshCw size={14} /> Thử lại</Button></Card>
        ) : summaryQuery.data?.length ? (
          <Card className="flex flex-wrap gap-2 p-4">{summaryQuery.data.map((tag) => <TagChip key={tag.id} tag={tag} onClick={() => setTagFilterId(tag.id)} />)}</Card>
        ) : <Card className="p-4 text-sm text-[var(--text-muted)]">Chưa có tag đánh giá. Dùng “Quản lý tag” để chỉnh danh mục.</Card>}
      </div>

      <div>
        <div className="mb-3 flex items-center justify-between gap-3"><SectionLabel>Lịch sử đánh giá có tag</SectionLabel>{tagFilterId != null && <Button size="sm" variant="ghost" onClick={() => setTagFilterId(null)}><X size={14} /> Xóa bộ lọc</Button>}</div>
        {historyQuery.isLoading ? <Card className="h-24 animate-pulse" aria-label="Đang tải lịch sử đánh giá" /> : historyQuery.isError ? (
          <Card className="flex items-center justify-between gap-3 p-4 text-sm text-red-600"><span>Không tải được lịch sử đánh giá.</span><Button size="sm" onClick={() => historyQuery.refetch()}><RefreshCw size={14} /> Thử lại</Button></Card>
        ) : (
          <Card className="overflow-hidden">
            {!historyQuery.data?.selection.length && !historyQuery.data?.training.length ? <p className="p-6 text-center text-sm text-[var(--text-muted)]">Chưa có lịch sử đánh giá gắn tag.</p> : <div className="divide-y divide-[var(--border)]">
              {historyQuery.data.selection.map((row) => <div key={`selection-${row.participant_id}`} className="p-4 text-sm"><div className="flex flex-wrap justify-between gap-2"><span className="font-medium">Thi tuyển · {row.exam_name}</span><span className="text-[var(--text-muted)]">{formatDisplayDate(row.exam_date)}</span></div><p className="text-[var(--text-muted)]">{row.content_name || '—'}{row.note ? ` · ${row.note}` : ''}</p><HistoryTags tags={row.tags} /></div>)}
              {historyQuery.data.training.map((row) => <div key={`training-${row.session_record_id}`} className="p-4 text-sm"><div className="flex flex-wrap justify-between gap-2"><span className="font-medium">Tập luyện · {row.discipline_name || 'Buổi tập'}</span><span className="text-[var(--text-muted)]">{formatDisplayDate(row.session_date)}</span></div>{row.performance_score != null && <p className="text-[var(--text-muted)]">Điểm: {row.performance_score}{row.coach_comment ? ` · ${row.coach_comment}` : ''}</p>}<HistoryTags tags={row.tags} /></div>)}
            </div>}
          </Card>
        )}
      </div>
      <AthleteTagManageModal open={manageOpen} athleteId={athleteId} onClose={() => setManageOpen(false)} />
    </div>
  );
}


import { genderDisplay } from '@/lib/gender';
import { normalizeSkillGroup, skillGroupLabel, type SkillGroup } from '@/lib/skill-group';
import type {
  AthleteRow, DisciplineRow, PsychologyRow, HealthRow, FitnessRow, ProgressPoint,
  AthleteProfile, AthleteGunRow,
} from '@/lib/types';
import {
  Card, HeroCard, PageHeader, Button, Input, Textarea, Select, Label, Modal,
  Badge, Spinner, Avatar, AvatarUpload, SectionLabel, cn,
} from '@/components/ui';
import { fileToAvatarDataUrl } from '@/lib/image';
import { DatePicker } from '@/components/DatePicker';
import { formatDisplayDate, formatShortDate } from '@shared/date-utils';
import {
  ATHLETE_GEAR_GROUPS,
  athleteGearFromRow,
  athleteGearPayload,
  hasAnyAthleteGear,
  type AthleteGearFieldKey,
} from '@shared/athlete-competition-gear';
import { GunMetaFields } from '@/components/GunMetaFields';
import type { GunFieldKey } from '@shared/gun-field-suggestions';
import {
  athleteGunDraftFromRow,
  emptyAthleteGunDraft,
  formatAthleteGunMeta,
  formatAthleteGunTitle,
  type AthleteGunDraft,
} from '@shared/athlete-guns';

function skillGroupBadgeColor(value: string | null | undefined): 'gold' | 'blue' | 'green' | 'gray' {
  if (value === 'group_1') return 'gold';
  if (value === 'group_2') return 'blue';
  if (value === 'group_3') return 'green';
  return 'gray';
}

function SkillGroupSelect({
  value,
  onChange,
  disabled,
}: {
  value: string | null | undefined;
  onChange: (next: SkillGroup) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const current = normalizeSkillGroup(value);
  const options: { value: SkillGroup; label: string; color: 'gold' | 'blue' | 'green' | 'gray' }[] = [
    { value: 'group_1', label: 'Nhóm 1', color: 'gold' },
    { value: 'group_2', label: 'Nhóm 2', color: 'blue' },
    { value: 'group_3', label: 'Nhóm 3', color: 'green' },
    { value: 'unclassified', label: 'Chưa phân cấp', color: 'gray' },
  ];
  const active = options.find((o) => o.value === current) ?? options[3];

  return (
    <div className="relative inline-block">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(!open)}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all',
          'ring-1 ring-inset hover:brightness-110',
          disabled && 'opacity-60 pointer-events-none',
        )}
        style={{
          background: `color-mix(in srgb, var(--${active.color === 'gold' ? 'gold' : active.color === 'blue' ? 'ring-blue' : active.color === 'green' ? 'ring-green' : 'text-muted'}) 12%, transparent)`,
          color: `var(--${active.color === 'gold' ? 'gold-deep' : active.color === 'blue' ? 'ring-blue' : active.color === 'green' ? 'ring-green' : 'text-muted'})`,
          boxShadow: 'none',
          borderColor: 'transparent',
        }}
      >
        <Medal size={12} />
        {active.label}
        <ChevronDown size={12} className={cn('transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-full z-50 mt-1 min-w-[140px] rounded-lg border border-[var(--border)] bg-[var(--bg)] py-1 shadow-lg">
            {options.map((o) => (
              <button
                key={o.value}
                type="button"
                className={cn(
                  'flex w-full items-center gap-2 px-3 py-1.5 text-xs font-medium transition-colors',
                  o.value === current
                    ? 'bg-[var(--bg-subtle)] text-[var(--text)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text)]',
                )}
                onClick={() => { onChange(o.value); setOpen(false); }}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: `var(--${o.color === 'gold' ? 'gold' : o.color === 'blue' ? 'ring-blue' : o.color === 'green' ? 'ring-green' : 'text-muted'})` }}
                />
                {o.label}
                {o.value === current && <span className="ml-auto text-[var(--accent)]">✓</span>}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

type Tab = 'overview' | 'performance' | 'psychology' | 'health' | 'fitness';

function ageFromDob(dob?: string | null): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  const diff = Date.now() - d.getTime();
  return Math.floor(diff / (365.25 * 24 * 3600 * 1000));
}

export function AthleteDetailPage() {
  const qc = useQueryClient();
  const { id } = useParams();
  const athleteId = Number(id);
  const nav = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const returnTeamId = (location.state as { from?: string; teamId?: number; teamTab?: string } | null)?.teamId;
  const returnTeamTab = (location.state as { teamTab?: string } | null)?.teamTab;
  const returnFromSelection =
    (location.state as { from?: string } | null)?.from === 'selection'
    || searchParams.get('from') === 'selection';
  const returnSelectionGender = (() => {
    const fromState = (location.state as { gender?: string } | null)?.gender;
    const g = fromState ?? searchParams.get('gender');
    return g === 'male' || g === 'female' ? g : null;
  })();
  const [tab, setTab] = useState<Tab>('overview');
  const [editOpen, setEditOpen] = useState(false);
  const [gearEditOpen, setGearEditOpen] = useState(false);
  const [gunsEditOpen, setGunsEditOpen] = useState(false);
  const updateAthlete = useUpdate<AthleteRow>('athletes');

  const { data: profile, isLoading } = useQuery({
    queryKey: ['athletes', 'profile', athleteId],
    queryFn: () => ipc<AthleteProfile | null>('athletes:profile', athleteId),
    enabled: Number.isFinite(athleteId),
  });

  if (isLoading) return <Spinner />;
  if (!profile) return <p className="text-[var(--text-muted)]">Không tìm thấy VĐV.</p>;

  const { athlete, stats } = profile;
  const age = ageFromDob(athlete.dob);
  const skillGroup = normalizeSkillGroup(athlete.skill_group);

  const saveSkillGroup = async (next: SkillGroup) => {
    if (next === skillGroup) return;
    await updateAthlete.mutateAsync({
      id: athlete.id,
      payload: { skill_group: next },
    });
  };

  const tabs: { key: Tab; label: string }[] = [
    { key: 'overview', label: 'Tổng quan' },
    { key: 'performance', label: 'Thành tích' },
    { key: 'psychology', label: 'Tâm lý' },
    { key: 'health', label: 'Y sinh / Sức khỏe' },
    { key: 'fitness', label: 'Thể lực' },
  ];

  return (
    <div>
      <button
        className="mb-4 flex items-center gap-1 text-sm text-[var(--text-muted)] hover:text-[var(--text)]"
        onClick={() => {
          if (returnFromSelection) {
            const qs = returnSelectionGender ? `?gender=${returnSelectionGender}` : '';
            nav(`/selection/setup${qs}`);
          } else if (returnTeamId) {
            const resolved = returnTeamTab === 'training-content' ? 'sessions' : returnTeamTab;
            const tab = resolved && resolved !== 'sessions' ? `?tab=${resolved}` : '';
            nav(`/teams/${returnTeamId}${tab}`);
          } else nav('/athletes');
        }}
      >
        <ArrowLeft size={15} /> {returnFromSelection ? 'Pool thi tuyển' : returnTeamId ? 'Quay lại đội' : 'Danh sách VĐV'}
      </button>

      {/* Profile header */}
      <HeroCard className="mb-5 p-4 sm:p-5">
        <div className="flex gap-4">
          <Avatar name={athlete.full_name} src={athlete.avatar_path} size={80} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate text-xl font-bold text-[var(--text)] sm:text-2xl">{athlete.full_name}</h1>
                  <Badge color={athlete.status === 'active' ? 'green' : 'gray'}>
                    {athlete.status === 'active' ? 'Đang tập' : 'Nghỉ'}
                  </Badge>
                  <SkillGroupSelect
                    value={skillGroup}
                    disabled={updateAthlete.isPending}
                    onChange={(next) => { void saveSkillGroup(next); }}
                  />
                </div>
              </div>
              <Button variant="gold" size="sm" className="shrink-0" onClick={() => setEditOpen(true)}>
                <Pencil size={14} /> Sửa hồ sơ
              </Button>
            </div>

            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-6">
              <div className="min-w-0">
                <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">Giới tính</dt>
                <dd className="mt-0.5 text-sm font-semibold text-[var(--text)]">{genderDisplay(athlete.gender)}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">Tuổi</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-[var(--text)]">{age != null ? `${age} tuổi` : '—'}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">Ngày sinh</dt>
                <dd className="mt-0.5 text-sm font-medium tabular-nums text-[var(--text)]">{formatShortDate(athlete.dob) || '—'}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">Điện thoại</dt>
                <dd className="mt-0.5 flex items-center gap-1 text-sm font-medium text-[var(--text)]">
                  {athlete.phone ? (<><Phone size={13} className="shrink-0 text-[var(--text-muted)]" />{athlete.phone}</>) : '—'}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">Vào đội</dt>
                <dd className="mt-0.5 text-sm font-medium tabular-nums text-[var(--text)]">{formatShortDate(athlete.join_date) || '—'}</dd>
              </div>
              <div className="min-w-0 sm:col-span-2 lg:col-span-1">
                <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">Đội</dt>
                <dd className="mt-0.5 truncate text-sm font-medium text-[var(--text)]" title={athlete.team_names ?? undefined}>
                  {athlete.team_names || '—'}
                </dd>
              </div>
            </dl>

            {athlete.notes && (
              <p className="mt-3 line-clamp-2 rounded-md bg-[var(--bg-subtle)] px-3 py-1.5 text-xs text-[var(--text-muted)]">
                {athlete.notes}
              </p>
            )}
          </div>
        </div>

        {(() => {
          type DetailItem = { label: string; value: string };

          const chip = (label: string, value: string | null | undefined) => {
            if (value == null || String(value).trim() === '') return null;
            return { label, value: String(value).trim() };
          };

          const details: DetailItem[] = [
            chip('Mã VĐV', athlete.athlete_code),
            chip('CMND/CCCD', athlete.id_card),
            chip('Ngày cấp', formatShortDate(athlete.id_card_issue_date) || null),
            chip('Nơi cấp', athlete.id_card_issue_place),
            chip('Email', athlete.email),
            chip('Dân tộc', athlete.ethnic_group),
            chip('Chiều cao', athlete.height_cm != null ? `${athlete.height_cm} cm` : null),
            chip('Cân nặng', athlete.weight_kg != null ? `${athlete.weight_kg} kg` : null),
            chip('Ký túc xá', athlete.dormitory),
            chip('Thường trú', athlete.address),
            chip('Tạm trú', athlete.temporary_address),
          ].filter(Boolean) as DetailItem[];

          if (details.length === 0) return null;

          return (
            <div className="mt-4 border-t border-[var(--border)] pt-4">
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {details.map((d) => (
                  <div key={d.label} className="min-w-0">
                    <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">{d.label}</dt>
                    <dd className="mt-0.5 break-words text-sm font-medium text-[var(--text)]">{d.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          );
        })()}
      </HeroCard>

      {/* Tabs */}
      <div role="tablist" aria-label="Hồ sơ vận động viên" className="mb-5 flex gap-1 overflow-x-auto border-b border-[var(--border)]">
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

      {tab === 'overview' && (
        <OverviewTab
          profile={profile}
          onEditGear={() => setGearEditOpen(true)}
          onEditGuns={() => setGunsEditOpen(true)}
        />
      )}
      {tab === 'performance' && <PerformanceTab athleteId={athleteId} />}
      {tab === 'psychology' && <PsychologyTab athleteId={athleteId} />}
      {tab === 'health' && <HealthTab athleteId={athleteId} />}
      {tab === 'fitness' && <FitnessTab athleteId={athleteId} />}

      <EditModal open={editOpen} onClose={() => setEditOpen(false)} athlete={athlete} />
      <CompetitionGearEditModal open={gearEditOpen} onClose={() => setGearEditOpen(false)} athlete={athlete} />
      <AthleteGunsEditModal
        open={gunsEditOpen}
        onClose={() => setGunsEditOpen(false)}
        athleteId={athlete.id}
        guns={profile.guns ?? []}
      />
    </div>
  );
}

// ---- Overview: stat cards + per-discipline breakdown + latest psych/health ----
function OverviewTab({
  profile, onEditGear, onEditGuns,
}: { profile: AthleteProfile; onEditGear: () => void; onEditGuns: () => void }) {
  const { stats, byDiscipline, latestPsych, latestHealth, latestFitness, selectionExams } = profile;

  const cards = [
    { label: 'Buổi tập', value: stats.session_count, icon: CalendarDays, ring: 'var(--ring-blue)' },
    { label: 'Chuyên cần', value: `${stats.attendance_rate}%`, icon: Activity, ring: 'var(--ring-green)' },
    { label: 'Điểm TB', value: stats.avg_score ?? '—', icon: Crosshair, ring: 'var(--gold-deep)' },
    { label: 'Điểm cao nhất', value: stats.best_score ?? '—', icon: Award, ring: 'var(--ring-red)' },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => (
          <Card key={c.label} className="p-4">
            <div className="flex items-center gap-3">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-lg"
                style={{ background: `color-mix(in srgb, ${c.ring} 15%, transparent)` }}
              >
                <c.icon size={20} style={{ color: c.ring }} />
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-[var(--text-muted)]">{c.label}</p>
                <p className="tabular text-2xl font-bold text-[var(--text)]">{c.value}</p>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <div>
        <SectionLabel>Thành tích theo nội dung</SectionLabel>
        {byDiscipline.length === 0 ? (
          <Card className="p-6 text-center text-sm text-[var(--text-muted)]">Chưa có dữ liệu điểm số.</Card>
        ) : (
          <Card className="overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-left text-xs uppercase tracking-wide text-[var(--text-muted)]">
                  <th className="px-4 py-2.5 font-medium">Nội dung</th>
                  <th className="px-4 py-2.5 font-medium">Số buổi</th>
                  <th className="px-4 py-2.5 font-medium">Điểm TB</th>
                  <th className="px-4 py-2.5 font-medium">Cao nhất</th>
                </tr>
              </thead>
              <tbody>
                {byDiscipline.map((d) => (
                  <tr key={d.discipline_id} className="border-b border-[var(--border)] last:border-0">
                    <td className="px-4 py-2.5 font-medium text-[var(--text)]">{d.discipline_name}</td>
                    <td className="tabular px-4 py-2.5 text-[var(--text-muted)]">{d.session_count}</td>
                    <td className="tabular px-4 py-2.5 font-semibold text-[var(--accent)]">{d.avg_score ?? '—'}</td>
                    <td className="tabular px-4 py-2.5 text-[var(--text-muted)]">{d.best_score ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>

      {/* Selection / exam history */}
      <div>
        <SectionLabel>Lịch sử thi tuyển</SectionLabel>
        {selectionExams.length === 0 ? (
          <Card className="p-6 text-center text-sm text-[var(--text-muted)]">Chưa tham gia kỳ thi tuyển nào.</Card>
        ) : (
          <Card className="overflow-x-auto">
            <table className="min-w-[820px] w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-left text-xs uppercase tracking-wide text-[var(--text-muted)]">
                  <th className="px-4 py-2.5 font-medium">Kỳ thi</th>
                  <th className="px-4 py-2.5 font-medium">Nội dung</th>
                  <th className="px-4 py-2.5 font-medium">Giải</th>
                  <th className="px-4 py-2.5 font-medium">Ngày</th>
                  <th className="px-4 py-2.5 text-center font-medium">Xếp hạng</th>
                  <th className="px-4 py-2.5 text-center font-medium">Trạng thái</th>
                  <th className="px-4 py-2.5 font-medium">Tag</th>
                </tr>
              </thead>
              <tbody>
                {selectionExams.map((ex) => (
                  <tr key={ex.exam_id} className="border-b border-[var(--border)] last:border-0">
                    <td className="px-4 py-2.5 font-medium text-[var(--text)]">{ex.exam_name}</td>
                    <td className="px-4 py-2.5 text-[var(--text-muted)]">{ex.content_name ?? '—'}</td>
                    <td className="px-4 py-2.5 text-[var(--text-muted)]">
                      {ex.competition_name ?? '—'}
                      {ex.season_year ? ` (${ex.season_year})` : ''}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-[var(--text-muted)]">{formatDisplayDate(ex.exam_date)}</td>
                    <td className="px-4 py-2.5 text-center">
                      {ex.rank != null ? (
                        <Badge color={ex.rank <= 3 ? 'gold' : 'gray'}>#{ex.rank}</Badge>
                      ) : (
                        <span className="text-[var(--text-faint)]">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <Badge color={
                        ex.attendance_status === 'present' ? 'green'
                          : ex.attendance_status === 'absent' ? 'red'
                          : 'gray'
                      }>
                        {ex.attendance_status === 'present' ? 'Có mặt'
                          : ex.attendance_status === 'absent' ? 'Vắng'
                          : ex.attendance_status === 'late' ? 'Muộn'
                          : 'Chờ'}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      {ex.tags.length ? <HistoryTags tags={ex.tags} /> : <span className="text-[var(--text-faint)]">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>

      <TagSummaryAndHistory athleteId={profile.athlete.id} />

      <CompetitionGearSection athlete={profile.athlete} onEdit={onEditGear} />

      <AthleteGunsSection guns={profile.guns ?? []} onEdit={onEditGuns} />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <div>
          <SectionLabel>Tâm lý gần nhất</SectionLabel>
          {latestPsych ? (
            <Card className="p-4">
              <p className="mb-2 text-xs text-[var(--text-muted)]">{latestPsych.assessed_at}</p>
              <div className="flex flex-wrap gap-1.5">
                <Badge color="blue">Tự tin {latestPsych.confidence}</Badge>
                <Badge color="amber">Lo âu {latestPsych.anxiety}</Badge>
                <Badge color="green">Tập trung {latestPsych.focus}</Badge>
                <Badge color="blue">Động lực {latestPsych.motivation}</Badge>
              </div>
              {latestPsych.note && <p className="mt-2 text-sm text-[var(--text-muted)]">{latestPsych.note}</p>}
            </Card>
          ) : (
            <Card className="p-4 text-sm text-[var(--text-muted)]">Chưa có đánh giá.</Card>
          )}
        </div>
        <div>
          <SectionLabel>Sức khỏe gần nhất</SectionLabel>
          {latestHealth ? (
            <Card className="p-4">
              <p className="mb-2 text-xs text-[var(--text-muted)]">{latestHealth.recorded_at}</p>
              <div className="flex flex-wrap gap-4 text-sm text-[var(--text-muted)]">
                {latestHealth.height && <span>Cao: {latestHealth.height}cm</span>}
                {latestHealth.weight && <span>Nặng: {latestHealth.weight}kg</span>}
                {latestHealth.resting_hr && <span>Nhịp tim: {latestHealth.resting_hr}bpm</span>}
              </div>
              {latestHealth.injury_status && <div className="mt-2"><Badge color="red">{latestHealth.injury_status}</Badge></div>}
            </Card>
          ) : (
            <Card className="p-4 text-sm text-[var(--text-muted)]">Chưa có dữ liệu.</Card>
          )}
        </div>
        <div>
          <SectionLabel>Thể lực gần nhất</SectionLabel>
          {latestFitness ? (
            <Card className="p-4">
              <p className="mb-2 text-xs text-[var(--text-muted)]">{latestFitness.assessed_at}</p>
              <div className="flex flex-wrap gap-1.5">
                <Badge color="green">Sức bền {latestFitness.endurance}</Badge>
                <Badge color="green">Sức mạnh {latestFitness.strength}</Badge>
                <Badge color="green">Tốc độ {latestFitness.speed}</Badge>
                <Badge color="green">Độ dẻo {latestFitness.flexibility}</Badge>
                <Badge color="green">Thăng bằng {latestFitness.balance}</Badge>
              </div>
              {latestFitness.note && <p className="mt-2 text-sm text-[var(--text-muted)]">{latestFitness.note}</p>}
            </Card>
          ) : (
            <Card className="p-4 text-sm text-[var(--text-muted)]">Chưa có đánh giá.</Card>
          )}
        </div>
      </div>
    </div>
  );
}

function CompetitionGearSection({ athlete, onEdit }: { athlete: AthleteRow; onEdit: () => void }) {
  const hasAny = hasAnyAthleteGear(athlete);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <SectionLabel>
          <span className="inline-flex items-center gap-1.5">
            <Shirt size={14} />
            Trang phục thi đấu
          </span>
        </SectionLabel>
        <Button size="sm" onClick={onEdit}>
          <Pencil size={14} /> Sửa trang phục
        </Button>
      </div>
      {!hasAny ? (
        <Card className="p-6 text-center text-sm text-[var(--text-muted)]">
          Chưa cập nhật trang phục thi đấu.
        </Card>
      ) : (
        <Card className="p-4">
          <p className="mb-3 text-sm font-semibold text-[var(--text)]">{ATHLETE_GEAR_GROUPS[0].title}</p>
          <dl className="grid gap-2.5 sm:grid-cols-2">
            {ATHLETE_GEAR_GROUPS[0].fields.map((field) => {
              const raw = athlete[field.key];
              const text = raw != null && String(raw).trim() ? String(raw).trim() : null;
              return (
                <div key={field.key}>
                  <dt className="text-xs text-[var(--text-muted)]">{field.label}</dt>
                  <dd className="mt-0.5 text-sm text-[var(--text)]">{text ?? '—'}</dd>
                </div>
              );
            })}
          </dl>
        </Card>
      )}
    </div>
  );
}

function AthleteGunsSection({ guns, onEdit }: { guns: AthleteGunRow[]; onEdit: () => void }) {
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <SectionLabel>
          <span className="inline-flex items-center gap-1.5">
            <Crosshair size={14} />
            Súng của VĐV
          </span>
        </SectionLabel>
        <Button size="sm" onClick={onEdit}>
          <Pencil size={14} /> Sửa súng
        </Button>
      </div>
      {!guns.length ? (
        <Card className="p-6 text-center text-sm text-[var(--text-muted)]">
          Chưa cập nhật súng trên hồ sơ VĐV.
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {guns.map((gun) => (
            <Card key={gun.id} className="p-4">
              <p className="text-sm font-semibold text-[var(--text)]">{formatAthleteGunTitle(gun)}</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">{formatAthleteGunMeta(gun) || '—'}</p>
              {gun.note?.trim() && (
                <p className="mt-2 text-sm text-[var(--text-muted)]">Ghi chú: {gun.note.trim()}</p>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function AthleteGunsEditModal({
  open, onClose, athleteId, guns,
}: { open: boolean; onClose: () => void; athleteId: number; guns: AthleteGunRow[] }) {
  const invalidate = useInvalidate();
  const qc = useQueryClient();
  const [drafts, setDrafts] = useState<AthleteGunDraft[]>([]);
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);

  const { data: gunSuggestions = {} as Partial<Record<GunFieldKey, string[]>> } = useQuery({
    queryKey: ['gunFieldSuggestions'],
    queryFn: () => ipc<Partial<Record<GunFieldKey, string[]>>>('gunFieldSuggestions:list'),
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    setDrafts(guns.length ? guns.map(athleteGunDraftFromRow) : [emptyAthleteGunDraft()]);
    setSaveError('');
  }, [open, guns]);

  const updateDraft = (index: number, next: AthleteGunDraft) => {
    setDrafts((current) => current.map((row, i) => (i === index ? next : row)));
  };

  const updateDraftMeta = (index: number, meta: Record<GunFieldKey, string>) => {
    setDrafts((current) => current.map((row, i) => (i === index ? { ...row, ...meta } : row)));
  };

  const submit = async () => {
    setSaveError('');
    setSaving(true);
    try {
      await ipc('athleteGuns:syncForAthlete', athleteId, drafts);
      invalidateEntityDomain(qc, 'athleteGuns');
      invalidate(['gunFieldSuggestions']);
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Không lưu được danh sách súng.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => { if (!saving) onClose(); }}
      title="Sửa súng của VĐV"
      xl
    >
      <fieldset disabled={saving} className="space-y-4">
        <p className="text-sm text-[var(--text-muted)]">
          Mỗi khẩu súng VĐV sử dụng. Phân bổ súng buổi tập vẫn lấy từ kho đội, tách khỏi hồ sơ này.
        </p>
        {drafts.map((draft, index) => (
          <section
            key={draft.id ?? `new-${index}`}
            className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)]/30 p-4"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
                <Crosshair size={15} />
                Khẩu {index + 1}
              </h3>
              {drafts.length > 1 && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-red-600 hover:text-red-700"
                  onClick={() => setDrafts((current) => current.filter((_, i) => i !== index))}
                >
                  <Trash2 size={14} /> Xóa
                </Button>
              )}
            </div>
            <GunMetaFields
              value={draft}
              onChange={(next) => updateDraftMeta(index, next)}
              suggestions={gunSuggestions}
              disabled={saving}
            />
            <div className="mt-3">
              <Label htmlFor={`athlete-gun-note-${index}`}>Ghi chú</Label>
              <Input
                id={`athlete-gun-note-${index}`}
                value={draft.note}
                onChange={(e) => updateDraft(index, { ...draft, note: e.target.value })}
                placeholder="Tình trạng, cấu hình phụ kiện..."
              />
            </div>
          </section>
        ))}
        <Button
          size="sm"
          onClick={() => setDrafts((current) => [...current, emptyAthleteGunDraft()])}
        >
          <Plus size={14} /> Thêm khẩu
        </Button>
        {saveError && <p role="alert" className="text-sm font-medium text-red-600">{saveError}</p>}
        <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
          <Button onClick={onClose} disabled={saving}>Hủy</Button>
          <Button variant="primary" onClick={() => { void submit(); }} disabled={saving}>
            {saving ? 'Đang lưu…' : 'Lưu súng'}
          </Button>
        </div>
      </fieldset>
    </Modal>
  );
}

// ---- Edit profile modal ----
function EditModal({
  open, onClose, athlete,
}: { open: boolean; onClose: () => void; athlete: AthleteRow }) {
  const update = useUpdate<AthleteRow>('athletes');
  const emptyFrom = (a: AthleteRow) => ({
    full_name: a.full_name,
    gender: a.gender ?? 'male',
    dob: a.dob ?? '',
    phone: a.phone ?? '',
    join_date: a.join_date ?? '',
    status: a.status ?? 'active',
    skill_group: normalizeSkillGroup(a.skill_group),
    notes: a.notes ?? '',
    avatar_path: a.avatar_path ?? '',
    athlete_code: a.athlete_code ?? '',
    ethnic_group: a.ethnic_group ?? '',
    id_card: a.id_card ?? '',
    id_card_issue_date: a.id_card_issue_date ?? '',
    id_card_issue_place: a.id_card_issue_place ?? '',
    email: a.email ?? '',
    address: a.address ?? '',
    temporary_address: a.temporary_address ?? '',
    dormitory: a.dormitory ?? '',
    height_cm: a.height_cm != null ? String(a.height_cm) : '',
    weight_kg: a.weight_kg != null ? String(a.weight_kg) : '',
  });
  const [f, setF] = useState(() => emptyFrom(athlete));
  const [avatarErr, setAvatarErr] = useState<string | null>(null);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (!open) return;
    setF(emptyFrom(athlete));
    setAvatarErr(null);
    setSaveError('');
  }, [open, athlete]);

  const pickAvatar = async (file: File) => {
    setAvatarErr(null);
    try {
      const dataUrl = await fileToAvatarDataUrl(file);
      setF((prev) => ({ ...prev, avatar_path: dataUrl }));
    } catch (err) {
      setAvatarErr(err instanceof Error ? err.message : 'Lỗi xử lý ảnh.');
    }
  };

  const submit = async () => {
    const fullName = f.full_name.trim();
    const height = f.height_cm === '' ? null : Number(f.height_cm);
    const weight = f.weight_kg === '' ? null : Number(f.weight_kg);
    if (!fullName) {
      setSaveError('Họ và tên là bắt buộc.');
      return;
    }
    if ((height != null && (!Number.isFinite(height) || height < 0)) || (weight != null && (!Number.isFinite(weight) || weight < 0))) {
      setSaveError('Chiều cao và cân nặng phải là số hợp lệ.');
      return;
    }
    setSaveError('');
    try {
      await update.mutateAsync({
        id: athlete.id,
        payload: {
          full_name: fullName,
          gender: f.gender,
          dob: f.dob || null,
          phone: f.phone.trim() || null,
          join_date: f.join_date || null,
          status: f.status,
          skill_group: f.skill_group,
          notes: f.notes.trim() || null,
          avatar_path: f.avatar_path || null,
          athlete_code: f.athlete_code.trim() || null,
          ethnic_group: f.ethnic_group.trim() || null,
          id_card: f.id_card.trim() || null,
          id_card_issue_date: f.id_card_issue_date || null,
          id_card_issue_place: f.id_card_issue_place.trim() || null,
          email: f.email.trim() || null,
          address: f.address.trim() || null,
          temporary_address: f.temporary_address.trim() || null,
          dormitory: f.dormitory.trim() || null,
          height_cm: height,
          weight_kg: weight,
        },
      });
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Không lưu được hồ sơ vận động viên.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => { if (!update.isPending) onClose(); }}
      title="Sửa hồ sơ vận động viên"
      xl2
    >
      <fieldset disabled={update.isPending} className="space-y-5">
        <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)]/40 p-4">
          <h3 className="mb-4 text-sm font-bold text-[var(--text)]">Ảnh và thông tin nhận diện</h3>
          <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
            <AvatarUpload
              name={f.full_name || 'VĐV'}
              value={f.avatar_path || null}
              onFile={pickAvatar}
              onClear={() => setF({ ...f, avatar_path: '' })}
              error={avatarErr}
            />
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <Label htmlFor="athlete-code">Mã số VĐV</Label>
                <Input id="athlete-code" value={f.athlete_code} onChange={(e) => setF({ ...f, athlete_code: e.target.value })} placeholder="VDV-001" />
              </div>
              <div>
                <Label htmlFor="athlete-name">Họ và tên *</Label>
                <Input id="athlete-name" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} autoFocus />
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-lg border border-[var(--border)] p-4">
          <h3 className="mb-4 text-sm font-bold text-[var(--text)]">Thông tin cá nhân</h3>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <div><Label htmlFor="athlete-gender">Giới tính</Label><Select id="athlete-gender" value={f.gender} onChange={(e) => setF({ ...f, gender: e.target.value })}><option value="male">Nam</option><option value="female">Nữ</option></Select></div>
            <div><Label htmlFor="athlete-dob">Ngày sinh</Label><DatePicker id="athlete-dob" format="short" value={f.dob} onChange={(dob) => setF({ ...f, dob })} /></div>
            <div><Label htmlFor="athlete-join-date">Ngày vào đội</Label><DatePicker id="athlete-join-date" format="short" value={f.join_date} onChange={(join_date) => setF({ ...f, join_date })} /></div>
            <div><Label htmlFor="athlete-id-card">CMND/CCCD</Label><Input id="athlete-id-card" value={f.id_card} onChange={(e) => setF({ ...f, id_card: e.target.value })} /></div>
            <div><Label htmlFor="athlete-id-card-date">Ngày cấp</Label><DatePicker id="athlete-id-card-date" format="short" value={f.id_card_issue_date} onChange={(id_card_issue_date) => setF({ ...f, id_card_issue_date })} /></div>
            <div><Label htmlFor="athlete-id-card-place">Nơi cấp</Label><Input id="athlete-id-card-place" value={f.id_card_issue_place} onChange={(e) => setF({ ...f, id_card_issue_place: e.target.value })} placeholder="Công an quận/huyện..." /></div>
            <div><Label htmlFor="athlete-ethnic-group">Dân tộc</Label><Input id="athlete-ethnic-group" value={f.ethnic_group} onChange={(e) => setF({ ...f, ethnic_group: e.target.value })} /></div>
            <div><Label>Đẳng cấp</Label><SkillGroupSelect value={f.skill_group} disabled={update.isPending} onChange={(next) => setF({ ...f, skill_group: next })} /></div>
            <div><Label htmlFor="athlete-status">Trạng thái</Label><Select id="athlete-status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="active">Đang tập</option><option value="inactive">Nghỉ</option></Select></div>
          </div>
        </section>

        <section className="rounded-lg border border-[var(--border)] p-4">
          <h3 className="mb-4 text-sm font-bold text-[var(--text)]">Liên hệ và nơi ở</h3>
          <div className="grid gap-4 md:grid-cols-2">
            <div><Label htmlFor="athlete-phone">Số điện thoại</Label><Input id="athlete-phone" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
            <div><Label htmlFor="athlete-email">Email</Label><Input id="athlete-email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
            <div className="md:col-span-2"><Label htmlFor="athlete-address">Địa chỉ thường trú</Label><Input id="athlete-address" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="Số nhà, đường, quận/huyện..." /></div>
            <div className="md:col-span-2"><Label htmlFor="athlete-temporary-address">Địa chỉ tạm trú</Label><Input id="athlete-temporary-address" value={f.temporary_address} onChange={(e) => setF({ ...f, temporary_address: e.target.value })} placeholder="Nơi ở hiện tại (nếu khác thường trú)..." /></div>
            <div className="md:col-span-2"><Label htmlFor="athlete-dormitory">Ký túc xá</Label><Input id="athlete-dormitory" value={f.dormitory} onChange={(e) => setF({ ...f, dormitory: e.target.value })} placeholder="Phòng, tầng, khu..." /></div>
          </div>
        </section>

        <section className="rounded-lg border border-[var(--border)] p-4">
          <h3 className="mb-4 text-sm font-bold text-[var(--text)]">Thể trạng và ghi chú</h3>
          <div className="grid gap-4 md:grid-cols-2">
            <div><Label htmlFor="athlete-height">Chiều cao (cm)</Label><Input id="athlete-height" type="number" min="0" value={f.height_cm} onChange={(e) => setF({ ...f, height_cm: e.target.value })} placeholder="170" /></div>
            <div><Label htmlFor="athlete-weight">Cân nặng (kg)</Label><Input id="athlete-weight" type="number" min="0" value={f.weight_kg} onChange={(e) => setF({ ...f, weight_kg: e.target.value })} placeholder="65" /></div>
            <div className="md:col-span-2"><Label htmlFor="athlete-notes">Ghi chú</Label><Textarea id="athlete-notes" rows={4} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
          </div>
        </section>

        {saveError && <p role="alert" className="text-sm font-medium text-red-600">{saveError}</p>}
        <div className="sticky bottom-0 -mx-5 flex justify-end gap-2 border-t border-[var(--border)] bg-[var(--surface)] px-5 pt-4">
          <Button onClick={onClose} disabled={update.isPending}>Hủy</Button>
          <Button variant="primary" onClick={() => { void submit(); }} disabled={update.isPending || !f.full_name.trim()}>
            {update.isPending ? 'Đang lưu…' : 'Lưu hồ sơ'}
          </Button>
        </div>
      </fieldset>
    </Modal>
  );
}

function CompetitionGearEditModal({
  open, onClose, athlete,
}: { open: boolean; onClose: () => void; athlete: AthleteRow }) {
  const update = useUpdate<AthleteRow>('athletes');
  const [form, setForm] = useState(() => athleteGearFromRow(athlete));
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (!open) return;
    setForm(athleteGearFromRow(athlete));
    setSaveError('');
  }, [open, athlete]);

  const submit = async () => {
    setSaveError('');
    try {
      await update.mutateAsync({
        id: athlete.id,
        payload: athleteGearPayload(form),
      });
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Không lưu được trang phục thi đấu.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => { if (!update.isPending) onClose(); }}
      title="Sửa trang phục thi đấu"
      xl
    >
      <fieldset disabled={update.isPending} className="space-y-4">
        {ATHLETE_GEAR_GROUPS.map((group) => (
          <section key={group.title} className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)]/30 p-4">
            <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-[var(--text)]">
              <Shirt size={15} /> {group.title}
            </h3>
            <div className="grid gap-4 md:grid-cols-2">
              {group.fields.map((field) => {
                const inputId = `athlete-${field.key}`;
                return (
                  <div key={field.key}>
                    <Label htmlFor={inputId}>{field.label}</Label>
                    <Input
                      id={inputId}
                      value={form[field.key as AthleteGearFieldKey]}
                      onChange={(e) => setForm((current) => ({ ...current, [field.key]: e.target.value }))}
                      placeholder="Nhập mô tả, kích cỡ hoặc tình trạng..."
                    />
                  </div>
                );
              })}
            </div>
          </section>
        ))}
        {saveError && <p role="alert" className="text-sm font-medium text-red-600">{saveError}</p>}
        <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-4">
          <Button onClick={onClose} disabled={update.isPending}>Hủy</Button>
          <Button variant="primary" onClick={() => { void submit(); }} disabled={update.isPending}>
            {update.isPending ? 'Đang lưu…' : 'Lưu trang phục'}
          </Button>
        </div>
      </fieldset>
    </Modal>
  );
}

// ---- Performance tab (progress chart) ----
function PerformanceTab({ athleteId }: { athleteId: number }) {
  const { data: disciplines } = useList<DisciplineRow>('disciplines');
  const [discId, setDiscId] = useState<number | null>(null);
  const active = discId ?? disciplines?.[0]?.id ?? null;

  const { data: points } = useQuery({
    queryKey: ['progress', athleteId, active],
    queryFn: () => ipc<ProgressPoint[]>('analytics:progress', athleteId, active),
    enabled: active != null,
  });

  const delta = points && points.length >= 2
    ? +(points[points.length - 1].score - points[0].score).toFixed(1)
    : null;

  return (
    <div className="space-y-4">
      <div className="flex items-end gap-4">
        <div className="w-64">
          <Label>Nội dung bắn</Label>
          <Select value={active ?? ''} onChange={(e) => setDiscId(Number(e.target.value))}>
            {disciplines?.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </Select>
        </div>
        {delta != null && (
          <Badge color={delta >= 0 ? 'green' : 'red'}>
            {delta >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
            {delta >= 0 ? '+' : ''}{delta} điểm
          </Badge>
        )}
      </div>
      <Card className="p-4">
        <p className="mb-3 text-sm font-medium">Biểu đồ tiến bộ</p>
        {points && points.length > 0 ? (
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={points.map((p) => ({ ...p, date: p.session_date.slice(5) }))}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="date" fontSize={12} stroke="var(--text-muted)" />
              <YAxis domain={['auto', 'auto']} fontSize={12} stroke="var(--text-muted)" />
              <Tooltip />
              <Line type="monotone" dataKey="score" stroke="var(--accent)" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <p className="py-12 text-center text-sm text-[var(--text-muted)]">Chưa có dữ liệu điểm số.</p>
        )}
      </Card>
    </div>
  );
}

// ---- Psychology tab ----
function PsychologyTab({ athleteId }: { athleteId: number }) {
  const { data: rows } = useList<PsychologyRow>('athletePsychology', { athlete_id: athleteId });
  const create = useCreate<PsychologyRow>('athletePsychology');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ assessed_at: '', confidence: 5, anxiety: 5, focus: 5, motivation: 5, note: '' });

  const submit = async () => {
    await create.mutateAsync({ ...f, athlete_id: athleteId, assessed_at: f.assessed_at || new Date().toISOString().slice(0, 10) });
    setOpen(false);
  };

  const chartData = (rows ?? [])
    .slice()
    .sort((a, b) => a.assessed_at.localeCompare(b.assessed_at))
    .map((r) => ({
      date: r.assessed_at.slice(5),
      confidence: r.confidence,
      anxiety: r.anxiety,
      focus: r.focus,
      motivation: r.motivation,
    }));

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button variant="primary" onClick={() => setOpen(true)}><Plus size={16} /> Thêm đánh giá</Button>
      </div>
      {chartData.length > 0 && (
        <Card className="p-4">
          <p className="mb-3 text-sm font-medium">Diễn biến tâm lý theo thời gian</p>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="date" fontSize={12} stroke="var(--text-muted)" />
              <YAxis domain={[0, 10]} fontSize={12} stroke="var(--text-muted)" />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="confidence" name="Tự tin" stroke="#2563eb" strokeWidth={2} dot={{ r: 2 }} />
              <Line type="monotone" dataKey="anxiety" name="Lo âu" stroke="#f59e0b" strokeWidth={2} dot={{ r: 2 }} />
              <Line type="monotone" dataKey="focus" name="Tập trung" stroke="#16a34a" strokeWidth={2} dot={{ r: 2 }} />
              <Line type="monotone" dataKey="motivation" name="Động lực" stroke="#8b5cf6" strokeWidth={2} dot={{ r: 2 }} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      )}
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
          <div><Label>Ngày đánh giá</Label><DatePicker value={f.assessed_at} onChange={(assessed_at) => setF({ ...f, assessed_at })} /></div>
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

// ---- Health tab ----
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

  const chartData = (rows ?? [])
    .slice()
    .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at))
    .map((r) => ({
      date: r.recorded_at.slice(5),
      height: r.height,
      weight: r.weight,
      resting_hr: r.resting_hr,
    }));

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button variant="primary" onClick={() => setOpen(true)}><Plus size={16} /> Thêm bản ghi</Button>
      </div>
      {chartData.length > 0 && (
        <Card className="p-4">
          <p className="mb-3 text-sm font-medium">Diễn biến sức khỏe theo thời gian</p>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="date" fontSize={12} stroke="var(--text-muted)" />
              <YAxis domain={['auto', 'auto']} fontSize={12} stroke="var(--text-muted)" />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="height" name="Chiều cao (cm)" stroke="#2563eb" strokeWidth={2} dot={{ r: 2 }} connectNulls />
              <Line type="monotone" dataKey="weight" name="Cân nặng (kg)" stroke="#16a34a" strokeWidth={2} dot={{ r: 2 }} connectNulls />
              <Line type="monotone" dataKey="resting_hr" name="Nhịp tim nghỉ" stroke="#dc2626" strokeWidth={2} dot={{ r: 2 }} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      )}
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
          <div><Label>Ngày ghi nhận</Label><DatePicker value={f.recorded_at} onChange={(recorded_at) => setF({ ...f, recorded_at })} /></div>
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

// ---- Fitness tab ----
const FITNESS_KEYS = ['endurance', 'strength', 'speed', 'flexibility', 'balance'] as const;
const FITNESS_LABELS: Record<(typeof FITNESS_KEYS)[number], string> = {
  endurance: 'Sức bền',
  strength: 'Sức mạnh',
  speed: 'Tốc độ',
  flexibility: 'Độ dẻo',
  balance: 'Thăng bằng',
};

function FitnessTab({ athleteId }: { athleteId: number }) {
  const { data: rows } = useList<FitnessRow>('athleteFitness', { athlete_id: athleteId });
  const create = useCreate<FitnessRow>('athleteFitness');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    assessed_at: '', endurance: 5, strength: 5, speed: 5, flexibility: 5, balance: 5, note: '',
  });

  const submit = async () => {
    await create.mutateAsync({
      ...f,
      athlete_id: athleteId,
      assessed_at: f.assessed_at || new Date().toISOString().slice(0, 10),
    });
    setOpen(false);
  };

  const chartData = (rows ?? [])
    .slice()
    .sort((a, b) => a.assessed_at.localeCompare(b.assessed_at))
    .map((r) => ({
      date: r.assessed_at.slice(5),
      endurance: r.endurance,
      strength: r.strength,
      speed: r.speed,
      flexibility: r.flexibility,
      balance: r.balance,
    }));

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button variant="primary" onClick={() => setOpen(true)}><Plus size={16} /> Thêm đánh giá</Button>
      </div>
      {chartData.length > 0 && (
        <Card className="p-4">
          <p className="mb-3 text-sm font-medium">Diễn biến thể lực theo thời gian</p>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="date" fontSize={12} stroke="var(--text-muted)" />
              <YAxis domain={[0, 10]} fontSize={12} stroke="var(--text-muted)" />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="endurance" name="Sức bền" stroke="#2563eb" strokeWidth={2} dot={{ r: 2 }} />
              <Line type="monotone" dataKey="strength" name="Sức mạnh" stroke="#dc2626" strokeWidth={2} dot={{ r: 2 }} />
              <Line type="monotone" dataKey="speed" name="Tốc độ" stroke="#f59e0b" strokeWidth={2} dot={{ r: 2 }} />
              <Line type="monotone" dataKey="flexibility" name="Độ dẻo" stroke="#16a34a" strokeWidth={2} dot={{ r: 2 }} />
              <Line type="monotone" dataKey="balance" name="Thăng bằng" stroke="#8b5cf6" strokeWidth={2} dot={{ r: 2 }} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      )}
      {!rows || rows.length === 0 ? (
        <p className="py-12 text-center text-sm text-[var(--text-muted)]">Chưa có đánh giá thể lực.</p>
      ) : (
        rows.map((r) => (
          <Card key={r.id} className="p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-medium">{r.assessed_at}</span>
              <div className="flex flex-wrap gap-1.5">
                {FITNESS_KEYS.map((k) => (
                  <Badge key={k} color="green">{FITNESS_LABELS[k]} {r[k] ?? '—'}</Badge>
                ))}
              </div>
            </div>
            {r.note && <p className="text-sm text-[var(--text-muted)]">{r.note}</p>}
          </Card>
        ))
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Đánh giá thể lực">
        <div className="space-y-3">
          <div><Label>Ngày đánh giá</Label><DatePicker value={f.assessed_at} onChange={(assessed_at) => setF({ ...f, assessed_at })} /></div>
          <div className="grid grid-cols-2 gap-3">
            {FITNESS_KEYS.map((k) => (
              <div key={k}>
                <Label>{FITNESS_LABELS[k]} (1-10)</Label>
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
