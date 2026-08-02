// Per-session athlete evaluation — compact, attendance-first layout.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus, Save, Trash2, Users, X, Camera, ChevronLeft, ChevronRight,
  Columns, ChevronDown,
} from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { AthleteTagInput } from '@/components/AthleteTagInput';
import { useAppDialog } from '@/lib/app-dialog';
import type { EvaluationTag, SessionRecordDetailRow, TeamMemberRow } from '@/lib/types';
import { fileToResultPhotoDataUrl, imageDisplaySrc } from '@/lib/image';
import {
  MAX_RESULT_PHOTOS,
  parseConfirmPhotos,
  stringifyConfirmPhotos,
} from '@/lib/session-photos';
import {
  Avatar, Button, Card, Input, Textarea, Label, Badge, Spinner, cn,
} from '@/components/ui';
import {
  type ScoreColumnDef,
  parseScoreColumns,
  parseScoreValues,
  stringifyScoreColumns,
  stringifyScoreValues,
  calcPerformanceScore,
  newColumnId,
  DEFAULT_SCORE_COLUMNS,
} from '@/lib/session-scores';

interface RecordDraft {
  id?: number;
  athlete_id: number;
  athlete_name: string;
  avatar_path: string | null;
  attendance_status: string;
  late_minutes: number;
  score_values: Record<string, string>;
  live_ammo: string;
  dry_fire: string;
  confirm_photos: string[];
  coach_comment: string;
  tags: EvaluationTag[];
}

const ATT_OPTIONS = [
  {
    value: 'present',
    label: 'Có mặt',
    ring: 'ring-emerald-500',
    bg: 'bg-emerald-500',
    bgLight: 'bg-emerald-50',
    border: 'border-emerald-200',
  },
  {
    value: 'late',
    label: 'Đi trễ',
    ring: 'ring-amber-500',
    bg: 'bg-amber-500',
    bgLight: 'bg-amber-50',
    border: 'border-amber-200',
  },
  {
    value: 'absent',
    label: 'Vắng',
    ring: 'ring-red-500',
    bg: 'bg-red-500',
    bgLight: 'bg-red-50',
    border: 'border-red-200',
  },
] as const;

function attMeta(status: string) {
  return ATT_OPTIONS.find((o) => o.value === status) ?? ATT_OPTIONS[0];
}

interface SessionEvaluationProps {
  sessionId: number;
  teamId: number;
  scoreColumnsJson: string | null | undefined;
  inventoryLocked?: boolean;
  ammoTypeLabel?: string | null;
  defaultLiveAmmo?: number;
  defaultDryFire?: number;
  onColumnsSaved?: () => void;
  onBeforeSave?: () => Promise<void>;
  onAfterSave?: () => void;
}

export function SessionEvaluation({
  sessionId, teamId, scoreColumnsJson, inventoryLocked, ammoTypeLabel,
  defaultLiveAmmo = 0, defaultDryFire = 0,
  onColumnsSaved, onBeforeSave, onAfterSave,
}: SessionEvaluationProps) {
  const qc = useQueryClient();
  const { confirm } = useAppDialog();
  const [columns, setColumns] = useState<ScoreColumnDef[]>(() => parseScoreColumns(scoreColumnsJson));
  const [colName, setColName] = useState('');
  const [colError, setColError] = useState('');
  const [drafts, setDrafts] = useState<Record<number, RecordDraft> | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [sectionOpen, setSectionOpen] = useState(true);

  const { data: members } = useQuery({
    queryKey: ['teams', 'members', teamId],
    queryFn: () => ipc<TeamMemberRow[]>('teams:members', teamId),
    enabled: teamId > 0,
  });
  const { data: records, isLoading } = useQuery({
    queryKey: ['sessionRecords', sessionId],
    queryFn: () => ipc<SessionRecordDetailRow[]>('sessionRecords:listBySession', sessionId),
    enabled: sessionId > 0,
  });

  const active = useMemo(
    () => (members ?? []).filter((m) => m.status === 'active' || m.status == null),
    [members],
  );

  useEffect(() => {
    setColumns(parseScoreColumns(scoreColumnsJson));
  }, [scoreColumnsJson]);

  useEffect(() => {
    if (!members || records === undefined) return;
    const parsedCols = parseScoreColumns(scoreColumnsJson);
    const map: Record<number, RecordDraft> = {};
    for (const a of active) {
      const rec = records.find((r) => r.athlete_id === a.athlete_id);
      let scoreValues = parseScoreValues(rec?.score_detail_json);
      if (!Object.keys(scoreValues).length && rec?.performance_score != null) {
        const colId = parsedCols[0]?.id ?? 'default';
        scoreValues = { [colId]: String(rec.performance_score) };
      }
      map[a.athlete_id] = {
        id: rec?.id,
        athlete_id: a.athlete_id,
        athlete_name: a.full_name || 'VĐV',
        avatar_path: a.avatar_path ?? null,
        attendance_status: rec?.attendance_status ?? 'present',
        late_minutes: rec?.late_minutes ?? 0,
        score_values: scoreValues,
        live_ammo: rec?.live_ammo != null ? String(rec.live_ammo) : '',
        dry_fire: rec?.dry_fire != null ? String(rec.dry_fire) : '',
        confirm_photos: parseConfirmPhotos(rec?.confirm_photo_path),
        coach_comment: rec?.coach_comment ?? '',
        tags: rec?.tags ?? [],
      };
    }
    setDrafts((prev) => {
      if (!prev) return map;
      const out = { ...map };
      for (const aid of Object.keys(out)) {
        const id = Number(aid);
        const p = prev[id];
        if (!p) continue;
        const prevPhotos = p.confirm_photos ?? [];
        if (prevPhotos.length > out[id].confirm_photos.length) {
          out[id] = { ...out[id], confirm_photos: prevPhotos };
        }
        const draftDirty =
          p.attendance_status !== out[id].attendance_status
          || p.late_minutes !== out[id].late_minutes
          || p.coach_comment !== out[id].coach_comment
          || p.live_ammo !== out[id].live_ammo
          || p.dry_fire !== out[id].dry_fire
          || JSON.stringify(p.score_values) !== JSON.stringify(out[id].score_values)
          || JSON.stringify(p.tags) !== JSON.stringify(out[id].tags);
        if (draftDirty) {
          out[id] = {
            ...out[id],
            id: p.id ?? out[id].id,
            attendance_status: p.attendance_status,
            late_minutes: p.late_minutes,
            score_values: p.score_values,
            live_ammo: p.live_ammo,
            dry_fire: p.dry_fire,
            coach_comment: p.coach_comment,
            tags: p.tags,
            confirm_photos: prevPhotos.length > out[id].confirm_photos.length ? prevPhotos : out[id].confirm_photos,
          };
        }
      }
      return out;
    });
  }, [members, records, scoreColumnsJson, sessionId, active]);

  const saveColumns = async (next: ScoreColumnDef[]) => {
    setColumns(next);
    await ipc('teams:updateSession', sessionId, { score_columns_json: stringifyScoreColumns(next) });
    await qc.invalidateQueries({ queryKey: ['sessions'] });
    await qc.invalidateQueries({ queryKey: ['teams', 'sessions'] });
    onColumnsSaved?.();
  };

  const addColumn = async () => {
    const name = colName.trim();
    if (!name) { setColError('Vui lòng nhập tên cột'); return; }
    if (columns.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      setColError('Tên cột đã tồn tại'); return;
    }
    setColError('');
    const next = [...columns, { id: newColumnId(), name, max: null }];
    setColName('');
    await saveColumns(next);
  };

  const removeColumn = async (colId: string) => {
    if (columns.length <= 1) return;
    if (!(await confirm({ message: 'Xóa cột điểm này?', danger: true, confirmLabel: 'Xóa' }))) return;
    const next = columns.filter((c) => c.id !== colId);
    await saveColumns(next);
    setDrafts((prev) => {
      if (!prev) return prev;
      const out = { ...prev };
      for (const aid of Object.keys(out)) {
        const { [colId]: _, ...rest } = out[Number(aid)].score_values;
        out[Number(aid)] = { ...out[Number(aid)], score_values: rest };
      }
      return out;
    });
  };

  const patch = (aid: number, p: Partial<RecordDraft>) =>
    setDrafts((prev) => {
      if (!prev) return prev;
      const next = { ...prev[aid], ...p };
      if ('attendance_status' in p) {
        const absent = p.attendance_status === 'absent';
        next.live_ammo = absent ? '0' : String(defaultLiveAmmo);
        next.dry_fire = absent ? '0' : String(defaultDryFire);
      }
      return { ...prev, [aid]: next };
    });

  const patchScore = (aid: number, colId: string, value: string) =>
    setDrafts((prev) => {
      if (!prev) return prev;
      return { ...prev, [aid]: { ...prev[aid], score_values: { ...prev[aid].score_values, [colId]: value } } };
    });

  const saveRow = async (d: RecordDraft) => {
    const absent = d.attendance_status === 'absent';
    const saved = await ipc<SessionRecordDetailRow>('sessionRecords:save', {
      id: d.id,
      session_id: sessionId,
      athlete_id: d.athlete_id,
      attendance_status: d.attendance_status,
      late_minutes: d.late_minutes,
      performance_score: absent ? null : calcPerformanceScore(d.score_values),
      score_detail_json: absent ? null : stringifyScoreValues(d.score_values),
      live_ammo: absent ? 0 : (d.live_ammo === '' ? 0 : Number(d.live_ammo)),
      dry_fire: absent ? 0 : (d.dry_fire === '' ? 0 : Number(d.dry_fire)),
      confirm_photo_path: absent ? null : stringifyConfirmPhotos(d.confirm_photos),
      coach_comment: d.coach_comment,
    });
    return saved?.id ?? d.id;
  };

  const saveAll = async () => {
    if (!drafts || saving) return;
    setSaving(true);
    setSaveError(null);
    const snapshot = Object.values(drafts).map((d) => ({
      ...d,
      confirm_photos: [...d.confirm_photos],
      score_values: { ...d.score_values },
      tags: [...d.tags],
    }));
    try {
      if (onBeforeSave) await onBeforeSave();
      const rows = await ipc<SessionRecordDetailRow[]>('sessionRecords:saveBatch', snapshot.map((d) => {
        const absent = d.attendance_status === 'absent';
        return {
          id: d.id,
          session_id: sessionId,
          athlete_id: d.athlete_id,
          attendance_status: d.attendance_status,
          late_minutes: d.late_minutes,
          performance_score: absent ? null : calcPerformanceScore(d.score_values),
          score_detail_json: absent ? null : stringifyScoreValues(d.score_values),
          live_ammo: absent ? 0 : (d.live_ammo === '' ? 0 : Number(d.live_ammo)),
          dry_fire: absent ? 0 : (d.dry_fire === '' ? 0 : Number(d.dry_fire)),
          confirm_photo_path: absent ? null : stringifyConfirmPhotos(d.confirm_photos),
          coach_comment: d.coach_comment,
          tag_ids: d.tags.map((tag) => tag.id),
        };
      }));
      const idsByAthlete = new Map(rows.map((row) => [row.athlete_id, row.id]));
      setDrafts((prev) => {
        if (!prev) return prev;
        const out = { ...prev };
        for (const d of snapshot) {
          out[d.athlete_id] = { ...out[d.athlete_id], ...d, id: idsByAthlete.get(d.athlete_id) ?? d.id };
        }
        return out;
      });
      await qc.refetchQueries({ queryKey: ['sessionRecords', sessionId] });
      await qc.invalidateQueries({ queryKey: ['sessions', 'liveAmmo', sessionId] });
      await qc.invalidateQueries({ queryKey: ['sessions', 'shootingSummary', sessionId] });
      await qc.invalidateQueries({ queryKey: ['teams', 'sessions'] });
      await qc.invalidateQueries({ queryKey: ['analytics'] });
      await Promise.all(snapshot.map((d) => Promise.all([
        qc.invalidateQueries({ queryKey: ['athleteTags', 'list', d.athlete_id] }),
        qc.invalidateQueries({ queryKey: ['athleteTags', 'summary', d.athlete_id] }),
        qc.invalidateQueries({ queryKey: ['athletes', 'evaluationHistory', d.athlete_id] }),
      ])));
      onAfterSave?.();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Không lưu được đánh giá';
      const rowMatch = message.match(/(?:row|index|dòng)\s*(\d+)/i);
      const rowIndex = rowMatch ? Number(rowMatch[1]) : -1;
      const athleteName = rowIndex >= 0 ? snapshot[rowIndex]?.athlete_name : undefined;
      const context = athleteName ? `${athleteName}: ` : snapshot.length === 1 ? `${snapshot[0].athlete_name}: ` : '';
      setSaveError(`${context}${message}`);
      if (/đã bị ẩn|tag.*ẩn|tag.*inactive|tag.*archiv/i.test(message)) {
        await Promise.all(snapshot.map((d) => qc.invalidateQueries({ queryKey: ['athleteTags', 'list', d.athlete_id] })));
      }
      return;
    } finally {
      setSaving(false);
    }
  };

  if (isLoading || !drafts) return <Spinner />;

  const attSummary = active.reduce((acc, a) => {
    const st = drafts[a.athlete_id]?.attendance_status ?? 'present';
    acc[st] = (acc[st] ?? 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--bg-subtle)]"
        onClick={() => setSectionOpen((v) => !v)}
      >
        <div className="flex min-w-0 items-start gap-2">
          <Users size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" />
          <div className="min-w-0">
            <div className="text-sm font-bold text-[var(--text)]">Điểm danh &amp; đánh giá VĐV</div>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {active.length} VĐV
              {attSummary.present ? ` · ${attSummary.present} có mặt` : ''}
              {attSummary.late ? ` · ${attSummary.late} đi trễ` : ''}
              {attSummary.absent ? ` · ${attSummary.absent} vắng` : ''}
              {defaultLiveAmmo > 0 ? ` · ${defaultLiveAmmo} đạn/VĐV` : ''}
              {inventoryLocked ? ' · Hoàn thành' : ''}
            </p>
          </div>
        </div>
        <ChevronDown
          size={18}
          className={cn('shrink-0 text-[var(--text-muted)] transition-transform', sectionOpen && 'rotate-180')}
        />
      </button>

      {sectionOpen && (
        <div className="space-y-4 border-t border-[var(--border)] px-4 py-4">
          <Card className="p-3">
            <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
              <Columns size={14} />
              Cột điểm buổi tập
            </div>
            <div className="mb-2 flex flex-wrap gap-2">
              {columns.map((c) => (
                <span
                  key={c.id}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] px-2.5 py-1 text-sm font-medium"
                >
                  {c.name}
                  {columns.length > 1 && !inventoryLocked && (
                    <button
                      type="button"
                      className="text-[var(--text-faint)] hover:text-[var(--ring-red)]"
                      onClick={() => void removeColumn(c.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </span>
              ))}
            </div>
            {!inventoryLocked && (
            <div className="flex flex-wrap items-start gap-2">
              <div className="min-w-[12rem] flex-1 max-w-xs">
                <Input
                  placeholder="Tên cột mới (VD: Loạt 1)"
                  value={colName}
                  onChange={(e) => {
                    setColName(e.target.value);
                    if (colError) setColError('');
                  }}
                  onKeyDown={(e) => { if (e.key === 'Enter') void addColumn(); }}
                />
                {colError && <p className="mt-1 text-xs text-[var(--ring-red)]">{colError}</p>}
              </div>
              <Button onClick={() => void addColumn()} disabled={!colName.trim()}>
                <Plus size={14} /> Thêm cột
              </Button>
            </div>
            )}
          </Card>

          <div className="space-y-3">
            {active.map((a) => {
              const d = drafts[a.athlete_id];
              if (!d) return null;
              return (
                <AthleteEvalCard
                  key={a.athlete_id}
                  draft={d}
                  columns={columns}
                  inventoryLocked={inventoryLocked}
                  saving={saving}
                  ammoTypeLabel={ammoTypeLabel}
                  onChange={(p) => patch(a.athlete_id, p)}
                  onScoreChange={(colId, v) => patchScore(a.athlete_id, colId, v)}
                  onPersistPhotos={async (photos) => {
                    const current = drafts[a.athlete_id];
                    if (!current) return;
                    const updated = { ...current, confirm_photos: photos };
                    patch(a.athlete_id, { confirm_photos: photos });
                    await saveRow(updated);
                    await qc.invalidateQueries({ queryKey: ['sessionRecords', sessionId] });
                  }}
                />
              );
            })}
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm text-[var(--text-muted)]">
              {inventoryLocked
                ? 'Buổi đã hoàn thành — dùng「Mở lại buổi」ở phần Trang thiết bị để sửa.'
                : 'Điểm danh + điểm số. Đạn/bắn khô lấy từ cấu hình chung phía trên — đổi điểm danh vắng sẽ tự cập nhật.'}
              </p>
              {saveError && <p className="mt-1 text-sm text-red-600" role="alert">{saveError}</p>}
            </div>
            <Button
              variant="primary"
              className="h-10 shrink-0 px-5 sm:min-w-[10rem]"
              onClick={() => void saveAll()}
              disabled={saving || inventoryLocked}
            >
              <Save size={15} /> {saving ? 'Đang lưu...' : 'Lưu tất cả'}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

function AthleteEvalCard({
  draft, columns, inventoryLocked, saving, ammoTypeLabel, onChange, onScoreChange, onPersistPhotos,
}: {
  draft: RecordDraft;
  columns: ScoreColumnDef[];
  inventoryLocked?: boolean;
  saving?: boolean;
  ammoTypeLabel?: string | null;
  onChange: (p: Partial<RecordDraft>) => void;
  onScoreChange: (colId: string, value: string) => void;
  onPersistPhotos: (photos: string[]) => Promise<void>;
}) {
  const absent = draft.attendance_status === 'absent';
  const total = calcPerformanceScore(draft.score_values);
  const meta = attMeta(draft.attendance_status);

  return (
    <Card className={cn('overflow-hidden border-2', meta.border)}>
      <div className="flex items-stretch">
        <div className={cn(
          'flex w-[9.5rem] shrink-0 flex-col items-center gap-2 border-r border-[var(--border)] p-3',
          meta.bgLight,
        )}>
          <div className={cn('rounded-lg ring-2', meta.ring, absent && 'opacity-70 grayscale')}>
            <Avatar name={draft.athlete_name} src={draft.avatar_path} size={64} />
          </div>
          <div className="w-full text-center">
            <div className="text-sm font-semibold leading-tight text-[var(--text)]">{draft.athlete_name}</div>
            <div className="mt-1">
              <Badge color={draft.attendance_status === 'present' ? 'green' : draft.attendance_status === 'late' ? 'amber' : 'red'}>
                {meta.label}
              </Badge>
            </div>
          </div>
          <div className="flex w-full flex-col gap-1">
            {ATT_OPTIONS.map((opt) => {
              const isActive = draft.attendance_status === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={inventoryLocked}
                  onClick={() => onChange({ attendance_status: opt.value })}
                  className={cn(
                    'w-full rounded-md border px-2 py-1.5 text-xs font-semibold transition-all',
                    isActive
                      ? `${opt.bg} border-transparent text-white shadow-sm`
                      : 'border-[var(--border)] bg-white text-[var(--text-muted)] hover:border-[var(--border-strong)]',
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 p-3">
          {!absent ? (
            <>
              <div className="shrink-0 flex flex-wrap items-end gap-2">
                {columns.map((col) => (
                  <div key={col.id} className="min-w-[4.5rem] flex-1 max-w-[6.5rem]">
                    <Label className="mb-1 text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                      {col.name}
                    </Label>
                    <Input
                      className="h-8 px-2 text-sm"
                      type="number"
                      step="0.1"
                      disabled={inventoryLocked}
                      value={draft.score_values[col.id] ?? ''}
                      onChange={(e) => onScoreChange(col.id, e.target.value)}
                    />
                  </div>
                ))}
                <div className="min-w-[5.5rem] flex-1 max-w-[8rem]">
                  <Label className="mb-1 text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                    Đạn{ammoTypeLabel ? ` (${ammoTypeLabel})` : ''}
                  </Label>
                  <div className="flex h-8 items-center rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] px-2 text-sm font-semibold tabular-nums text-[var(--text)]">
                    {draft.live_ammo || '0'}
                  </div>
                </div>
                <div className="min-w-[4.5rem] flex-1 max-w-[6.5rem]">
                  <Label className="mb-1 text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                    Bắn khô
                  </Label>
                  <div className="flex h-8 items-center rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] px-2 text-sm font-semibold tabular-nums text-[var(--text)]">
                    {draft.dry_fire || '0'}
                  </div>
                </div>
                {columns.length > 1 && total != null && (
                  <div className="flex h-8 shrink-0 items-center rounded-lg bg-[var(--bg-subtle)] px-2.5 text-xs text-[var(--text-muted)]">
                    Tổng: <span className="ml-1 font-bold tabular-nums text-[var(--text)]">{total}</span>
                  </div>
                )}
              </div>

              <div className="shrink-0">
                <ResultPhotoGallery
                  photos={draft.confirm_photos}
                  athleteName={draft.athlete_name}
                  onChange={(photos) => onChange({ confirm_photos: photos })}
                  onPersist={onPersistPhotos}
                />
              </div>

              <div className="flex min-h-0 flex-1 flex-col">
                <Label className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                  Nhận xét kết quả
                </Label>
                <Textarea
                  className="mt-1 min-h-[4.5rem] flex-1 resize-none text-sm"
                  rows={2}
                  disabled={inventoryLocked}
                  value={draft.coach_comment}
                  onChange={(e) => onChange({ coach_comment: e.target.value })}
                  placeholder="Nhận xét của HLV..."
                />
              </div>
              <AthleteTagInput
                athleteId={draft.athlete_id}
                value={draft.tags}
                disabled={inventoryLocked || saving}
                onChange={(tags) => onChange({ tags })}
              />
            </>
          ) : (
            <div className="flex min-h-[120px] items-center justify-center rounded-lg border border-dashed border-red-200 bg-red-50/50 px-4 text-center text-sm text-red-700">
              VĐV vắng mặt — không nhập kết quả bắn.
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

function ResultPhotoGallery({
  photos,
  athleteName,
  onChange,
  onPersist,
}: {
  photos: string[];
  athleteName: string;
  onChange: (photos: string[]) => void;
  onPersist: (photos: string[]) => Promise<void>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const hasPhotos = photos.length > 0;
  const [open, setOpen] = useState(hasPhotos);

  useEffect(() => {
    if (hasPhotos) setOpen(true);
  }, [hasPhotos]);

  const slots = Array.from({ length: MAX_RESULT_PHOTOS }, (_, i) => photos[i] ?? null);
  const canAdd = photos.length < MAX_RESULT_PHOTOS;
  const showBody = hasPhotos || open;

  const applyPhotos = async (next: string[]) => {
    onChange(next);
    try {
      await onPersist(next);
    } catch (err: unknown) {
      setPhotoError(`${athleteName}: ${err instanceof Error ? err.message : 'Không lưu được ảnh'}`);
    }
  };

  const onPickFiles = async (files: File[]) => {
    const room = MAX_RESULT_PHOTOS - photos.length;
    if (room <= 0) {
      setPhotoError(`Tối đa ${MAX_RESULT_PHOTOS} ảnh`);
      return;
    }
    setUploading(true);
    setPhotoError('');
    try {
      const added: string[] = [];
      for (const file of files.slice(0, room)) {
        added.push(await fileToResultPhotoDataUrl(file));
      }
      await applyPhotos([...photos, ...added]);
    } catch (err: unknown) {
      setPhotoError(err instanceof Error ? err.message : 'Lỗi tải ảnh');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const removeAt = (index: number) => {
    void applyPhotos(photos.filter((_, i) => i !== index));
    if (lightboxIndex === index) setLightboxIndex(null);
    else if (lightboxIndex != null && lightboxIndex > index) setLightboxIndex(lightboxIndex - 1);
  };

  const photoGrid = (
    <div className="grid grid-cols-3 gap-2 p-2.5">
      {slots.map((photo, index) => {
        const src = photo ? imageDisplaySrc(photo) : null;
        if (src) {
          return (
            <div
              key={`photo-${index}-${photo!.slice(0, 24)}`}
              className="group relative aspect-[4/3] overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)]"
            >
              <button
                type="button"
                className="absolute inset-0"
                onClick={() => setLightboxIndex(index)}
                title="Xem ảnh lớn"
              >
                <img
                  src={src}
                  alt={`Ảnh ${index + 1} — ${athleteName}`}
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
                <span className="absolute bottom-1.5 left-1.5 text-[10px] font-semibold text-white drop-shadow">
                  Ảnh {index + 1}
                </span>
              </button>
              <button
                type="button"
                onClick={() => removeAt(index)}
                className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition hover:bg-red-600 group-hover:opacity-100"
                title="Xóa ảnh"
                aria-label={`Xóa ảnh ${index + 1}`}
              >
                <X size={12} />
              </button>
            </div>
          );
        }
        if (index === photos.length && canAdd) {
          return (
            <button
              key={`add-${index}`}
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/50 text-[var(--text-muted)] transition hover:border-[var(--accent)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent)] disabled:opacity-60"
            >
              <Plus size={18} />
              <span className="text-[10px] font-semibold">
                {uploading ? 'Đang tải...' : 'Thêm ảnh'}
              </span>
            </button>
          );
        }
        return (
          <div
            key={`empty-${index}`}
            className="flex aspect-[4/3] items-center justify-center rounded-lg border border-dashed border-[var(--border)] bg-[var(--bg-subtle)]/30"
          >
            <span className="text-[9px] font-medium uppercase tracking-wide text-[var(--text-faint)]">
              Trống
            </span>
          </div>
        );
      })}
    </div>
  );

  return (
    <div
      className={cn(
        'overflow-hidden rounded-lg bg-white transition-colors',
        showBody && !hasPhotos
          ? 'border-2 border-sky-200 shadow-[0_0_0_1px_rgba(125,211,252,0.35)]'
          : 'border border-[var(--border)]',
      )}
    >
      {lightboxIndex != null && photos[lightboxIndex] && (
        <ImageLightbox
          photos={photos.map((p) => imageDisplaySrc(p)!).filter(Boolean)}
          index={lightboxIndex}
          athleteName={athleteName}
          onClose={() => setLightboxIndex(null)}
          onIndexChange={setLightboxIndex}
        />
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          if (picked.length) void onPickFiles(picked);
        }}
      />

      {hasPhotos ? (
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg-subtle)]/60 px-2.5 py-1.5">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text)]">
            <Camera size={13} className="text-[var(--accent)]" />
            Ảnh kết quả bắn
          </span>
          <Badge color="blue">{photos.length}/{MAX_RESULT_PHOTOS}</Badge>
        </div>
      ) : (
        <button
          type="button"
          className={cn(
            'flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--bg-subtle)]',
            open && 'bg-sky-50/60',
          )}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]">
            <Camera size={13} className="text-[var(--accent)]" />
            Ảnh kết quả bắn
            <span className="font-normal text-[var(--text-faint)]">0/{MAX_RESULT_PHOTOS}</span>
          </span>
          <ChevronDown
            size={14}
            className={cn('shrink-0 text-[var(--text-muted)] transition-transform', open && 'rotate-180')}
          />
        </button>
      )}

      {showBody && (
        <div className={cn(!hasPhotos && 'border-t border-sky-100')}>
          {photoGrid}
          {!hasPhotos && !uploading && (
            <p className="px-2.5 pb-2 text-center text-[10px] text-[var(--text-faint)]">
              Tối đa {MAX_RESULT_PHOTOS} ảnh — bia đạn, bảng điểm, mục tiêu
            </p>
          )}
          {photoError && <p className="px-2.5 pb-2 text-center text-xs text-[var(--ring-red)]">{photoError}</p>}
        </div>
      )}
    </div>
  );
}

function ImageLightbox({
  photos, index, athleteName, onClose, onIndexChange,
}: {
  photos: string[];
  index: number;
  athleteName: string;
  onClose: () => void;
  onIndexChange: (i: number) => void;
}) {
  const hasPrev = index > 0;
  const hasNext = index < photos.length - 1;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && hasPrev) onIndexChange(index - 1);
      if (e.key === 'ArrowRight' && hasNext) onIndexChange(index + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onIndexChange, index, hasPrev, hasNext]);

  return (
    <div
      className="fixed inset-0 z-[250] flex flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <button type="button" onClick={onClose} className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20">
        <X size={22} />
      </button>
      <p className="mb-3 text-sm text-white/80">{athleteName} — Ảnh {index + 1}/{photos.length}</p>
      <div className="relative flex w-full max-w-5xl items-center justify-center" onClick={(e) => e.stopPropagation()}>
        {hasPrev && (
          <button type="button" onClick={() => onIndexChange(index - 1)} className="absolute left-0 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20">
            <ChevronLeft size={28} />
          </button>
        )}
        <img src={photos[index]} alt="" className="max-h-[78vh] max-w-full rounded-xl object-contain shadow-2xl" />
        {hasNext && (
          <button type="button" onClick={() => onIndexChange(index + 1)} className="absolute right-0 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20">
            <ChevronRight size={28} />
          </button>
        )}
      </div>
    </div>
  );
}

export { DEFAULT_SCORE_COLUMNS };
