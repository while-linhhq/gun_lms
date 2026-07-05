// Session detail: per-athlete record entry — attendance, score, ammo, photo, comment, errors.
import { useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Save, Upload, ImageIcon } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useList } from '@/lib/hooks';
import type { SessionRow, SessionRecordRow, DisciplineRow, TeamMemberRow, TeamRow, TrainingPlanRow } from '@/lib/types';
import {
  Card, PageHeader, Button, Input, Textarea, Select, Label, Badge, Spinner,
} from '@/components/ui';

interface RecordDraft {
  id?: number;
  athlete_id: number;
  athlete_name: string;
  attendance_status: string;
  performance_score: string;
  live_ammo: string;
  dry_fire: string;
  confirm_photo_path: string | null;
  coach_comment: string;
}

export function SessionDetailPage() {
  const { id } = useParams();
  const sessionId = Number(id);
  const nav = useNavigate();
  const qc = useQueryClient();

  const { data: session } = useQuery({
    queryKey: ['sessions', 'get', sessionId],
    queryFn: () => ipc<SessionRow>('sessions:get', sessionId),
  });
  const { data: team } = useQuery({
    queryKey: ['teams', 'get', session?.team_id],
    queryFn: () => ipc<TeamRow | null>('teams:get', session?.team_id),
    enabled: !!session?.team_id,
  });
  const { data: members } = useQuery({
    queryKey: ['teams', 'members', session?.team_id],
    queryFn: () => ipc<TeamMemberRow[]>('teams:members', session?.team_id),
    enabled: !!session?.team_id,
  });
  const { data: disciplines } = useList<DisciplineRow>('disciplines');
  const { data: plans } = useList<TrainingPlanRow>('trainingPlans');
  const { data: records, isLoading } = useQuery({
    queryKey: ['sessionRecords', sessionId],
    queryFn: () => ipc<SessionRecordRow[]>('sessionRecords:listBySession', sessionId),
  });

  const discName = disciplines?.find((d) => d.id === session?.discipline_id)?.name ?? '—';
  const planName = plans?.find((p) => p.id === session?.plan_id)?.title;

  // Build a draft row per team member, merging any existing record.
  const [drafts, setDrafts] = useState<Record<number, RecordDraft> | null>(null);
  const active = (members ?? []).filter((m) => m.status === 'active' || m.status == null);

  const initDrafts = () => {
    const map: Record<number, RecordDraft> = {};
    for (const a of active) {
      const rec = records?.find((r) => r.athlete_id === a.athlete_id);
      map[a.athlete_id] = {
        id: rec?.id,
        athlete_id: a.athlete_id,
        athlete_name: a.full_name || 'VĐV',
        attendance_status: rec?.attendance_status || 'present',
        performance_score: rec?.performance_score != null ? String(rec.performance_score) : '',
        live_ammo: rec?.live_ammo != null ? String(rec.live_ammo) : '',
        dry_fire: rec?.dry_fire != null ? String(rec.dry_fire) : '',
        confirm_photo_path: rec?.confirm_photo_path ?? null,
        coach_comment: rec?.coach_comment ?? '',
      };
    }
    setDrafts(map);
  };

  // Lazily init once data is present.
  if (drafts === null && members && records !== undefined) {
    initDrafts();
  }

  const patch = (aid: number, p: Partial<RecordDraft>) =>
    setDrafts((prev) => (prev ? { ...prev, [aid]: { ...prev[aid], ...p } } : prev));

  const saveRow = async (d: RecordDraft) => {
    await ipc('sessionRecords:save', {
      id: d.id,
      session_id: sessionId,
      athlete_id: d.athlete_id,
      attendance_status: d.attendance_status,
      performance_score: d.performance_score === '' ? null : Number(d.performance_score),
      live_ammo: d.live_ammo === '' ? 0 : Number(d.live_ammo),
      dry_fire: d.dry_fire === '' ? 0 : Number(d.dry_fire),
      confirm_photo_path: d.confirm_photo_path,
      coach_comment: d.coach_comment,
    });
    await qc.invalidateQueries({ queryKey: ['sessionRecords', sessionId] });
    await qc.invalidateQueries({ queryKey: ['analytics'] });
  };

  const saveAll = async () => {
    if (!drafts) return;
    for (const d of Object.values(drafts)) await saveRow(d);
  };

  if (isLoading || !drafts) return <Spinner />;

  return (
    <div>
      <button onClick={() => nav('/sessions')} className="mb-3 flex items-center gap-1 text-sm text-[var(--text-muted)] hover:text-[var(--text)]">
        <ArrowLeft size={15} /> Buổi tập
      </button>
      <PageHeader
        title={session?.title ?? 'Buổi tập'}
        subtitle={`${team?.name ? `${team.name} • ` : ''}${session?.session_date ?? ''} • ${discName}${session?.location ? ` • ${session.location}` : ''}`}
        actions={<Button variant="primary" onClick={saveAll}><Save size={16} /> Lưu tất cả</Button>}
      />

      {planName && session?.plan_id && (
        <Card className="mb-4 flex items-center justify-between border-l-4 border-l-[#8b5cf6] p-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Giáo án áp dụng</div>
            <div className="font-semibold text-[var(--text)]">📘 {planName}</div>
          </div>
          <Button onClick={() => nav(`/plans/library/${session.plan_id}`)}>Xem giáo án</Button>
        </Card>
      )}

      <div className="space-y-3">
        {active.map((a) => {
          const d = drafts[a.athlete_id];
          if (!d) return null;
          return (
            <AthleteRecordCard
              key={a.athlete_id}
              draft={d}
              onChange={(p) => patch(a.athlete_id, p)}
              onSave={() => saveRow(d)}
            />
          );
        })}
      </div>
    </div>
  );
}

const ATT_LABEL: Record<string, string> = { present: 'Có mặt', late: 'Đi trễ', absent: 'Vắng' };

function AthleteRecordCard({
  draft, onChange, onSave,
}: {
  draft: RecordDraft;
  onChange: (p: Partial<RecordDraft>) => void;
  onSave: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState('');

  const onPickFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setPhotoError('Tệp không phải ảnh');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setPhotoError('Ảnh tối đa 10MB');
      return;
    }
    setUploading(true);
    setPhotoError('');
    try {
      // Read as data URL to avoid stack overflow from large typed array spread
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result as string);
        r.onerror = () => reject(new Error('Không đọc được ảnh'));
        r.readAsDataURL(file);
      });
      const base64 = dataUrl.split(',')[1];
      const res = await ipc<{ path: string }>('media:saveImage', {
        sub: 'sessions',
        fileName: file.name,
        dataBase64: base64,
      });
      onChange({ confirm_photo_path: res.path });
    } catch (err: any) {
      setPhotoError(err?.message ?? 'Lỗi tải ảnh');
    } finally {
      setUploading(false);
      // Reset input so same file can be re-selected
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const absent = draft.attendance_status === 'absent';

  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="font-medium">{draft.athlete_name}</div>
        <div className="flex items-center gap-2">
          <Select
            className="w-32"
            value={draft.attendance_status}
            onChange={(e) => onChange({ attendance_status: e.target.value })}
          >
            <option value="present">Có mặt</option>
            <option value="late">Đi trễ</option>
            <option value="absent">Vắng</option>
          </Select>
          <Button onClick={onSave}><Save size={14} /> Lưu</Button>
        </div>
      </div>

      {!absent && (
        <div className="grid grid-cols-4 gap-3">
          <div>
            <Label>Điểm</Label>
            <Input type="number" step="0.1" value={draft.performance_score} onChange={(e) => onChange({ performance_score: e.target.value })} />
          </div>
          <div>
            <Label>Đạn thật</Label>
            <Input type="number" value={draft.live_ammo} onChange={(e) => onChange({ live_ammo: e.target.value })} />
          </div>
          <div>
            <Label>Bắn khô</Label>
            <Input type="number" value={draft.dry_fire} onChange={(e) => onChange({ dry_fire: e.target.value })} />
          </div>
          <div>
            <Label>Ảnh xác nhận</Label>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onPickFile(f);
              }}
            />
            <Button className="w-full" onClick={() => fileRef.current?.click()} disabled={uploading}>
              {uploading ? 'Đang tải...' : draft.confirm_photo_path ? <><ImageIcon size={14} /> Đã có ảnh</> : <><Upload size={14} /> Tải ảnh</>}
            </Button>
            {photoError && <p className="mt-1 text-xs text-red-500">{photoError}</p>}
            {draft.confirm_photo_path && (
              <div className="mt-2 space-y-1">
                <img
                  src={draft.confirm_photo_path}
                  alt="Xác nhận"
                  className="h-20 w-20 rounded border border-[var(--border)] object-cover"
                />
                <button
                  className="text-xs text-red-500 hover:underline"
                  onClick={() => onChange({ confirm_photo_path: null })}
                >
                  Xóa ảnh
                </button>
              </div>
            )}
          </div>
          <div className="col-span-4">
            <Label>Nhận xét kết quả</Label>
            <Textarea rows={2} value={draft.coach_comment} onChange={(e) => onChange({ coach_comment: e.target.value })} placeholder="Nhận xét của HLV..." />
          </div>
          {draft.confirm_photo_path && (
            <div className="col-span-4 text-xs text-[var(--text-muted)]">
              <Badge color="green">Ảnh: {draft.confirm_photo_path.split(/[\\/]/).pop()}</Badge>
            </div>
          )}
        </div>
      )}
      {absent && <div className="text-sm text-[var(--text-muted)]">VĐV vắng mặt — không nhập kết quả.</div>}
    </Card>
  );
}
