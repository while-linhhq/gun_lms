// Selection exam detail — participant list + score entry (all templates).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, ChevronDown, ChevronUp, PanelLeftClose, PanelLeftOpen, Pencil, Save, Trash2, UserPlus,
} from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useAppDialog } from '@/lib/app-dialog';
import { genderDisplay, SELECTION_ATTENDANCE_LABELS, SELECTION_ATTENDANCE_OPTIONS } from '@/lib/gender';
import { computeScoreSheet } from '@shared/selection-scoring/compute';
import { getTemplate } from '@shared/selection-scoring/registry';
import type { EvaluationTag } from '@/lib/types';
import { AthleteTagInput } from '@/components/AthleteTagInput';
import {
  normalizePayloadForTemplate,
  SelectionScoreForm,
} from '@/components/selection/SelectionScoreForm';
import { PairExamPanel } from '@/components/selection/PairExamPanel';
import {
  Avatar, Badge, Button, Card, EmptyState, Input, Modal, Select, Spinner, Textarea, Toast, cn,
} from '@/components/ui';
import { DatePicker } from '@/components/DatePicker';
import { formatDisplayDate } from '@shared/date-utils';

interface ParticipantRow {
  id: number;
  athlete_id: number;
  full_name: string;
  gender: string | null;
  athlete_code: string | null;
  avatar_path: string | null;
  attendance_status: string;
  rank: number | null;
  pass_override: number | null;
  pass_override_reason: string | null;
  score_payload_json: string;
  score_computed_json: string | null;
  tags: EvaluationTag[];
}

interface ExamDetail {
  exam: {
    id: number;
    name: string;
    exam_date: string;
    team_name: string | null;
    event_name: string;
    event_gender: string;
    scoring_template: string;
    config_json: string;
    location?: string | null;
    note?: string | null;
    team_id: number | null;
    content_id?: number | null;
    competition_name?: string | null;
    season_year?: number | null;
  };
  participants: ParticipantRow[];
}

function parseComputed(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try { return JSON.parse(raw) as Record<string, unknown>; } catch { return {}; }
}

function scoreSummary(templateId: string, comp: Record<string, unknown>): string | null {
  const tpl = getTemplate(templateId);
  if (!tpl) return null;
  const v = tpl.rankValue(comp);
  if (!v) return null;
  return `${v} đ`;
}

export function SelectionExamDetailView({
  examId,
  embedded = false,
  readOnly = false,
  backLabel: backLabelProp,
  onBack,
  onDeleted,
}: {
  examId: number;
  embedded?: boolean;
  /** View-only: hide mutate actions, forms non-editable. */
  readOnly?: boolean;
  /** Override label for embedded back link (e.g. return to Tổng hợp). */
  backLabel?: string;
  onBack?: () => void;
  onDeleted?: () => void;
}) {
  const nav = useNavigate();
  const location = useLocation();
  const fromSelectionModule = location.pathname.startsWith('/selection/');
  const isSetupExplorer = location.pathname.startsWith('/selection/setup');
  const isResultsExplorer = location.pathname.startsWith('/selection/results');
  const scoringSearch = (() => {
    const sp = new URLSearchParams(location.search);
    if (isSetupExplorer && !sp.get('view')) sp.set('view', 'scoring');
    const qs = sp.toString();
    return qs ? `?${qs}` : '';
  })();
  const scoringListPath = isResultsExplorer
    ? `/selection/results${location.search}`
    : isSetupExplorer
      ? `/selection/setup${scoringSearch}`
      : fromSelectionModule
        ? `/selection/setup${location.search}`
        : '/scores';
  const listBackLabel = backLabelProp ?? (
    embedded
      ? (readOnly ? 'Danh sách phiên' : 'Danh sách phiếu')
      : (fromSelectionModule ? 'Danh sách phiên chấm' : 'Điểm (legacy)')
  );
  const qc = useQueryClient();
  const { confirm } = useAppDialog();
  const [activeParticipantId, setActiveParticipantId] = useState<number | null>(null);
  const [draftPayload, setDraftPayload] = useState<unknown>(null);
  const draftPayloadRef = useRef<unknown>(null);
  const [draftTags, setDraftTags] = useState<EvaluationTag[]>([]);
  const draftTagsRef = useRef<EvaluationTag[]>([]);
  const tagsDirtyRef = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const [toast, setToast] = useState<string | null>(null);
  const [toastVisible, setToastVisible] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [listCollapsed, setListCollapsed] = useState(false);
  const [addIds, setAddIds] = useState<number[]>([]);
  const [editForm, setEditForm] = useState({
    name: '', exam_date: '', location: '', note: '',
  });

  const { data, isPending, error } = useQuery({
    queryKey: ['selectionExams', 'getDetail', examId],
    queryFn: () => ipc<ExamDetail | null>('selectionExams:getDetail', examId),
    enabled: examId > 0,
  });

  useEffect(() => {
    draftPayloadRef.current = draftPayload;
  }, [draftPayload]);

  useEffect(() => {
    draftTagsRef.current = draftTags;
  }, [draftTags]);

  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    if (!activeParticipantId || dirty) return;
    const participant = data?.participants.find((p) => p.id === activeParticipantId);
    if (!participant) return;
    setDraftTags(participant.tags ?? []);
    draftTagsRef.current = participant.tags ?? [];
    tagsDirtyRef.current = false;
  }, [activeParticipantId, data?.participants, dirty]);

  const showToast = (msg: string) => {
    setToast(msg);
    setToastVisible(true);
    window.setTimeout(() => setToastVisible(false), 2200);
  };

  const { data: teamMembers } = useQuery({
    queryKey: ['teams', 'members', data?.exam.team_id],
    queryFn: () => ipc<{ athlete_id: number; full_name: string; gender: string | null }[]>(
      'teams:members',
      data!.exam.team_id!,
    ),
    enabled: !!data?.exam.team_id,
  });

  const { data: poolMembers } = useQuery({
    queryKey: ['selectionPool', 'listDetailed', data?.exam.event_gender],
    queryFn: () => ipc<{ athlete_id: number; full_name: string; gender: string | null }[]>(
      'selectionPool:listDetailed',
      { gender: data!.exam.event_gender as 'male' | 'female' },
    ),
    enabled: !!data?.exam && !data.exam.team_id,
  });

  const exam = data?.exam;
  const tpl = exam ? getTemplate(exam.scoring_template) : null;
  const activeParticipant = data?.participants.find((p) => p.id === activeParticipantId) ?? null;

  const liveComputed = useMemo(() => {
    if (!exam || draftPayload == null) return null;
    return computeScoreSheet(exam.scoring_template, draftPayload, exam.config_json);
  }, [exam, draftPayload]);

  const livePassed = (() => {
    if (liveComputed) return liveComputed.passed === true;
    if (!activeParticipant) return false;
    return parseComputed(activeParticipant.score_computed_json).passed === true;
  })();

  const loadParticipantDraft = (p: ParticipantRow) => {
    setActiveParticipantId(p.id);
    let raw: unknown = {};
    try { raw = JSON.parse(p.score_payload_json); } catch { /* ignore */ }
    if (!exam) return;
    const normalized = normalizePayloadForTemplate(exam.scoring_template, raw, exam.config_json);
    setDraftPayload(normalized);
    draftPayloadRef.current = normalized;
    setDraftTags(p.tags ?? []);
    draftTagsRef.current = p.tags ?? [];
    tagsDirtyRef.current = false;
    setDirty(false);
    dirtyRef.current = false;
  };

  const handlePayloadChange = (next: unknown) => {
    setDraftPayload(next);
    draftPayloadRef.current = next;
    setDirty(true);
    dirtyRef.current = true;
  };

  const handleTagsChange = (next: EvaluationTag[]) => {
    setDraftTags(next);
    draftTagsRef.current = next;
    tagsDirtyRef.current = true;
    setDirty(true);
    dirtyRef.current = true;
  };

  const syncPayloadFromRow = (row: { score_payload_json?: string; tags?: EvaluationTag[] }) => {
    if (!exam || !row.score_payload_json) return;
    try {
      const raw = JSON.parse(row.score_payload_json);
      const normalized = normalizePayloadForTemplate(exam.scoring_template, raw, exam.config_json);
      setDraftPayload(normalized);
      draftPayloadRef.current = normalized;
      if (row.tags) {
        setDraftTags(row.tags);
        draftTagsRef.current = row.tags;
      }
      tagsDirtyRef.current = false;
      setDirty(false);
      dirtyRef.current = false;
    } catch { /* ignore */ }
  };

  const saveScore = async (opts?: { silent?: boolean }) => {
    const payloadToSave = draftPayloadRef.current ?? draftPayload;
    const tagsToSave = draftTagsRef.current;
    if (!activeParticipantId || payloadToSave == null || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      // Chỉ gửi tag_ids khi HLV sửa tag — tránh autosave điểm (10x…) dính lỗi tag lệch VĐV.
      const patch: { score_payload: unknown; tag_ids?: number[] } = { score_payload: payloadToSave };
      if (tagsDirtyRef.current) {
        patch.tag_ids = tagsToSave.map((tag) => Number(tag.id));
      }
      const updated = await ipc<{ score_payload_json?: string; tags?: EvaluationTag[] }>(
        'selectionExamParticipants:update',
        activeParticipantId,
        patch,
      );
      syncPayloadFromRow(updated);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['selectionExams', 'detail', examId] }),
        qc.invalidateQueries({ queryKey: ['selectionExams', 'getDetail', examId] }),
        qc.invalidateQueries({ queryKey: ['selectionExams', 'listDetailed'] }),
        qc.invalidateQueries({ queryKey: ['athleteTags', 'list', activeParticipant?.athlete_id] }),
        qc.invalidateQueries({ queryKey: ['athleteTags', 'summary', activeParticipant?.athlete_id] }),
        qc.invalidateQueries({ queryKey: ['athletes', 'evaluationHistory', activeParticipant?.athlete_id] }),
      ]);
      if (!opts?.silent) showToast('Đã lưu phiếu điểm');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Không lưu được phiếu điểm';
      if (/tag.*ẩn|tag.*inactive|tag.*archiv/i.test(message)) {
        await qc.invalidateQueries({ queryKey: ['athleteTags', 'list', activeParticipant?.athlete_id] });
      }
      showToast(message);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const saveScoreRef = useRef(saveScore);
  saveScoreRef.current = saveScore;

  // Autosave: debounce after edits; flush when switching athlete.
  useEffect(() => {
    if (readOnly || !dirty || !activeParticipantId || draftPayload == null) return;
    const timer = window.setTimeout(() => {
      void saveScoreRef.current({ silent: true });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [dirty, draftPayload, draftTags, activeParticipantId, readOnly]);

  const openParticipant = (p: ParticipantRow) => {
    void (async () => {
      if (
        dirtyRef.current
        && activeParticipantId != null
        && activeParticipantId !== p.id
        && !readOnly
      ) {
        await saveScoreRef.current({ silent: true });
      }
      loadParticipantDraft(p);
    })();
  };

  const updateAttendance = async (participantId: number, status: string) => {
    await ipc('selectionExamParticipants:update', participantId, { attendance_status: status });
    await qc.invalidateQueries({ queryKey: ['selectionExams', 'getDetail', examId] });
  };

  const removeParticipant = async (participantId: number, name: string) => {
    if (!(await confirm({ message: `Xóa "${name}" khỏi kỳ thi?`, danger: true, confirmLabel: 'Xóa' }))) return;
    await ipc('selectionExamParticipants:remove', participantId);
    if (activeParticipantId === participantId) {
      setActiveParticipantId(null);
      setDraftPayload(null);
      setDraftTags([]);
      draftTagsRef.current = [];
      tagsDirtyRef.current = false;
    }
    await qc.invalidateQueries({ queryKey: ['selectionExams', 'getDetail', examId] });
  };

  const deleteExam = async () => {
    if (!(await confirm({ message: `Xóa kỳ thi "${exam?.name}"?`, danger: true, confirmLabel: 'Xóa' }))) return;
    await ipc('selectionExams:delete', examId);
    await qc.invalidateQueries({ queryKey: ['selectionExams'] });
    if (embedded) {
      onDeleted?.();
      return;
    }
    nav(fromSelectionModule && exam?.content_id
      ? `/selection/setup${location.search || `?contentId=${exam.content_id}&view=scoring`}`
      : scoringListPath);
  };

  const openEditExam = () => {
    if (!exam) return;
    setEditForm({
      name: exam.name,
      exam_date: exam.exam_date,
      location: exam.location ?? '',
      note: exam.note ?? '',
    });
    setEditOpen(true);
  };

  const saveExamMeta = async () => {
    if (!exam || !editForm.name.trim()) return;
    await ipc('selectionExams:update', examId, {
      name: editForm.name.trim(),
      exam_date: editForm.exam_date,
      location: editForm.location.trim() || null,
      note: editForm.note.trim() || null,
    });
    await qc.invalidateQueries({ queryKey: ['selectionExams', 'getDetail', examId] });
    await qc.invalidateQueries({ queryKey: ['selectionExams', 'listDetailed'] });
    setEditOpen(false);
  };

  const addAthletes = async () => {
    if (!addIds.length) return;
    await ipc('selectionExamParticipants:addAthletes', examId, addIds);
    setAddOpen(false);
    setAddIds([]);
    await qc.invalidateQueries({ queryKey: ['selectionExams', 'getDetail', examId] });
  };

  const availableToAdd = useMemo(() => {
    if (!data) return [];
    const existing = new Set(data.participants.map((p) => p.athlete_id));
    const source = data.exam.team_id ? teamMembers : poolMembers;
    return (source ?? []).filter((m) => {
      if (existing.has(m.athlete_id)) return false;
      return m.gender === data.exam.event_gender;
    });
  }, [data, teamMembers, poolMembers]);

  if (isPending) return <Spinner />;
  if (error || !data || !exam) {
    return (
      <div className="space-y-4">
        <EmptyState title="Không tìm thấy kỳ thi" hint="Quay lại danh sách thi tuyển." />
        {embedded ? (
          <Button onClick={() => onBack?.()}><ArrowLeft size={16} /> {listBackLabel}</Button>
        ) : (
          <Button onClick={() => nav(scoringListPath)}><ArrowLeft size={16} /> {listBackLabel}</Button>
        )}
      </div>
    );
  }

  const { participants } = data;
  const activeIndex = participants.findIndex((p) => p.id === activeParticipantId);
  const templateReady = tpl?.implemented ?? false;

  return (
    <div className="space-y-4">
      <div className={cn(
        'flex flex-wrap items-start justify-between gap-3',
        !embedded && 'border-b border-[var(--border)] pb-4',
      )}>
        <div>
          {embedded ? (
            <button
              type="button"
              onClick={() => onBack?.()}
              className="mb-2 inline-flex items-center gap-1 text-sm text-[var(--text-muted)] hover:text-[var(--accent)]"
            >
              <ArrowLeft size={14} /> {listBackLabel}
            </button>
          ) : (
            <Link
              to={scoringListPath}
              className="mb-2 inline-flex items-center gap-1 text-sm text-[var(--text-muted)] hover:text-[var(--accent)]"
            >
              <ArrowLeft size={14} /> {listBackLabel}
            </Link>
          )}
          <h2 className={embedded ? 'text-lg font-bold' : 'text-xl font-bold'}>{exam.name}</h2>
          <p className="text-sm text-[var(--text-muted)]">
            {exam.competition_name ? `${exam.competition_name} · ` : ''}
            {exam.event_name} · {genderDisplay(exam.event_gender)} · {formatDisplayDate(exam.exam_date)}
            {exam.team_name ? ` · ${exam.team_name}` : ''}
          </p>
          {exam.location && (
            <p className="text-xs text-[var(--text-faint)]">{exam.location}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge color="green">Form {exam.scoring_template}</Badge>
          {readOnly && <Badge color="blue">Chỉ xem</Badge>}
          {!readOnly && (
            <>
              <Button onClick={openEditExam}><Pencil size={14} /> Sửa</Button>
              <Button variant="danger" onClick={() => void deleteExam()}><Trash2 size={14} /> Xóa kỳ thi</Button>
            </>
          )}
        </div>
      </div>

      {exam.scoring_template === 'PAIR' ? (
        <PairExamPanel
          exam={exam}
          participants={participants as unknown as Parameters<typeof PairExamPanel>[0]['participants']}
          readOnly={readOnly}
        />
      ) : (
      <div className={cn(
        'grid gap-4 transition-[grid-template-columns] duration-200',
        listCollapsed
          ? 'xl:grid-cols-[52px_minmax(0,1fr)]'
          : embedded
            ? 'xl:grid-cols-[220px_minmax(0,1fr)]'
            : 'xl:grid-cols-[260px_minmax(0,1fr)]',
      )}>
        {listCollapsed ? (
          <Card className="flex flex-col items-center gap-2 overflow-hidden p-2">
            <button
              type="button"
              onClick={() => setListCollapsed(false)}
              className="rounded-md p-2 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
              title="Mở danh sách VĐV"
              aria-label="Mở danh sách VĐV"
            >
              <PanelLeftOpen size={18} />
            </button>
            <button
              type="button"
              disabled={activeIndex <= 0}
              onClick={() => activeIndex > 0 && openParticipant(participants[activeIndex - 1])}
              className="rounded-md p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-30"
              title="VĐV trước"
            >
              <ChevronUp size={16} />
            </button>
            {activeParticipant ? (
              <Avatar name={activeParticipant.full_name} src={activeParticipant.avatar_path} size={36} />
            ) : null}
            <button
              type="button"
              disabled={activeIndex < 0 || activeIndex >= participants.length - 1}
              onClick={() => {
                if (activeIndex >= 0 && activeIndex < participants.length - 1) {
                  openParticipant(participants[activeIndex + 1]);
                }
              }}
              className="rounded-md p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-30"
              title="VĐV sau"
            >
              <ChevronDown size={16} />
            </button>
            <span
              className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]"
              style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
            >
              {participants.length} VĐV
            </span>
          </Card>
        ) : (
        <Card className={cn('overflow-hidden p-0', !embedded && 'xl:max-h-[calc(100vh-12rem)]')}>
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2.5">
            <span className="text-sm font-semibold">Danh sách VĐV ({participants.length})</span>
            <div className="flex items-center gap-1">
              {!readOnly && (
                <Button className="px-2 py-1.5 text-xs" onClick={() => setAddOpen(true)}>
                  <UserPlus size={14} />
                </Button>
              )}
              <button
                type="button"
                onClick={() => setListCollapsed(true)}
                className="rounded-md p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
                title="Thu gọn danh sách — form chấm rộng hơn"
                aria-label="Thu gọn danh sách VĐV"
              >
                <PanelLeftClose size={16} />
              </button>
            </div>
          </div>
          <ul className="max-h-[520px] overflow-y-auto">
            {participants.length === 0 ? (
              <li className="px-4 py-8 text-center text-sm text-[var(--text-muted)]">Chưa có VĐV</li>
            ) : (
              participants.map((p) => {
                const comp = parseComputed(p.score_computed_json);
                const active = p.id === activeParticipantId;
                return (
                  <li
                    key={p.id}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 border-b border-[var(--border)] px-4 py-3 last:border-0 transition',
                      active ? 'bg-[var(--accent)]/8' : 'hover:bg-[var(--bg-subtle)]',
                    )}
                    onClick={() => openParticipant(p)}
                  >
                    <Avatar name={p.full_name} src={p.avatar_path} size={40} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{p.full_name}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
                        {p.rank != null && <span>Hạng {p.rank}</span>}
                        {scoreSummary(exam.scoring_template, comp) && (
                          <span>{scoreSummary(exam.scoring_template, comp)}</span>
                        )}
                        <PassBadge passed={comp.passed === true} />
                      </div>
                    </div>
                    {!readOnly && (
                      <button
                        type="button"
                        className="shrink-0 text-[var(--text-faint)] hover:text-[var(--ring-red)]"
                        onClick={(e) => {
                          e.stopPropagation();
                          void removeParticipant(p.id, p.full_name);
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </li>
                );
              })
            )}
          </ul>
        </Card>
        )}

        <Card className="min-w-0 overflow-x-auto p-4">
          {!activeParticipant ? (
            <EmptyState title="Chưa chọn VĐV" />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={activeParticipant.full_name} src={activeParticipant.avatar_path} size={48} />
                  <div className="min-w-0">
                    {listCollapsed && participants.length > 1 ? (
                      <Select
                        className="max-w-[260px] font-semibold"
                        value={activeParticipant.id}
                        onChange={(e) => {
                          const next = participants.find((p) => p.id === Number(e.target.value));
                          if (next) openParticipant(next);
                        }}
                      >
                        {participants.map((p) => (
                          <option key={p.id} value={p.id}>{p.full_name}</option>
                        ))}
                      </Select>
                    ) : (
                      <h2 className="font-semibold">{activeParticipant.full_name}</h2>
                    )}
                    <p className="text-xs text-[var(--text-muted)]">
                      {activeParticipant.athlete_code ?? `VĐV-${activeParticipant.athlete_id}`}
                      {activeParticipant.rank != null && ` · Hạng ${activeParticipant.rank}`}
                    </p>
                  </div>
                </div>
                <div className="w-48">
                  <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Điểm danh thi</span>
                  {readOnly ? (
                    <p className="rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-2 text-sm">
                      {SELECTION_ATTENDANCE_LABELS[activeParticipant.attendance_status as keyof typeof SELECTION_ATTENDANCE_LABELS]
                        ?? activeParticipant.attendance_status}
                    </p>
                  ) : (
                    <Select
                      value={activeParticipant.attendance_status}
                      onChange={(e) => void updateAttendance(activeParticipant.id, e.target.value)}
                    >
                      {SELECTION_ATTENDANCE_OPTIONS.map((s) => (
                        <option key={s} value={s}>{SELECTION_ATTENDANCE_LABELS[s]}</option>
                      ))}
                    </Select>
                  )}
                </div>
              </div>

              {!templateReady ? (
                <EmptyState title={`Form ${exam.scoring_template} chưa hỗ trợ`} hint="Liên hệ quản trị hệ thống." />
              ) : draftPayload != null ? (
                <>
                  <SelectionScoreForm
                    templateId={exam.scoring_template}
                    configJson={exam.config_json}
                    payload={draftPayload}
                    onChange={readOnly ? () => {} : handlePayloadChange}
                    livePreview={!readOnly}
                    savedComputed={parseComputed(activeParticipant.score_computed_json)}
                    readOnly={readOnly}
                    contentId={exam.content_id}
                  />

                  {readOnly ? (
                    <div className="space-y-2">
                      <span className="block text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Tag đánh giá</span>
                      {draftTags.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {draftTags.map((tag) => <Badge key={tag.id} color="gray">{tag.name}</Badge>)}
                        </div>
                      ) : (
                        <p className="text-sm text-[var(--text-faint)]">Chưa có tag</p>
                      )}
                    </div>
                  ) : (
                    <AthleteTagInput
                      athleteId={activeParticipant.athlete_id}
                      value={draftTags}
                      disabled={saving}
                      onChange={handleTagsChange}
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">Kết quả</span>
                      <Badge color={livePassed ? 'green' : 'red'}>
                        {livePassed ? 'Đạt' : 'Không đạt'}
                      </Badge>
                      <span className="text-xs text-[var(--text-muted)]">
                        (tổng điểm so với ngưỡng đạt trong Form điểm)
                      </span>
                    </div>
                  </div>

                  {!readOnly && (
                    <div className="flex items-center justify-end gap-2">
                      <span className="text-xs text-[var(--text-muted)]">
                        {saving ? 'Đang lưu...' : dirty ? 'Chưa lưu — sẽ tự lưu' : 'Đã tự lưu'}
                      </span>
                      <Button
                        variant={dirty ? 'primary' : 'ghost'}
                        onClick={() => void saveScore()}
                        disabled={saving || !dirty}
                        title="Lưu ngay (không bắt buộc — hệ thống tự lưu)"
                      >
                        <Save size={16} /> {saving ? 'Đang lưu...' : dirty ? 'Lưu ngay' : 'Đã lưu'}
                      </Button>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          )}
        </Card>
      </div>
      )}

      {!readOnly && (
        <>
          <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Thêm VĐV vào kỳ thi">
            <div className="space-y-3">
              <p className="text-sm text-[var(--text-muted)]">
                {data.exam.team_id
                  ? `Chỉ hiển thị VĐV trong đội có giới tính khớp (${genderDisplay(exam.event_gender)}).`
                  : `Chỉ hiển thị VĐV trong pool thi tuyển (${genderDisplay(exam.event_gender)}).`}
              </p>
              {availableToAdd.length === 0 ? (
                <p className="text-sm text-[var(--text-faint)]">Không còn VĐV phù hợp để thêm.</p>
              ) : (
                <ul className="max-h-64 space-y-1 overflow-y-auto">
                  {availableToAdd.map((m) => (
                    <li key={m.athlete_id}>
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-[var(--bg-subtle)]">
                        <input
                          type="checkbox"
                          checked={addIds.includes(m.athlete_id)}
                          onChange={(e) => {
                            setAddIds((prev) =>
                              e.target.checked
                                ? [...prev, m.athlete_id]
                                : prev.filter((id) => id !== m.athlete_id),
                            );
                          }}
                        />
                        <span>{m.full_name}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex justify-end gap-2">
                <Button onClick={() => setAddOpen(false)}>Hủy</Button>
                <Button variant="primary" onClick={() => void addAthletes()} disabled={!addIds.length}>
                  Thêm ({addIds.length})
                </Button>
              </div>
            </div>
          </Modal>

          <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Sửa kỳ thi">
            <div className="space-y-3">
              <div>
                <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Tên kỳ thi</span>
                <Input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
              </div>
              <div>
                <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Ngày thi</span>
                <DatePicker value={editForm.exam_date} onChange={(exam_date) => setEditForm({ ...editForm, exam_date })} />
              </div>
              <div>
                <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Địa điểm</span>
                <Input value={editForm.location} onChange={(e) => setEditForm({ ...editForm, location: e.target.value })} />
              </div>
              <div>
                <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Ghi chú</span>
                <Textarea rows={2} value={editForm.note} onChange={(e) => setEditForm({ ...editForm, note: e.target.value })} />
              </div>
              <div className="flex justify-end gap-2">
                <Button onClick={() => setEditOpen(false)}>Hủy</Button>
                <Button variant="primary" onClick={() => void saveExamMeta()} disabled={!editForm.name.trim()}>
                  Lưu
                </Button>
              </div>
            </div>
          </Modal>
        </>
      )}

      <Toast message={toast} visible={toastVisible} />
    </div>
  );
}

function PassBadge({ passed }: { passed: boolean }) {
  return <Badge color={passed ? 'green' : 'red'}>{passed ? 'Đạt' : 'Không đạt'}</Badge>;
}

export function SelectionExamDetailPage() {
  const { id } = useParams();
  const examId = Number(id);
  if (!examId) return null;
  return <SelectionExamDetailView examId={examId} />;
}
