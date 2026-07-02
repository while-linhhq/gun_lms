// Session detail: per-athlete record entry — attendance, score, ammo, photo, comment, errors.
import { useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Save, Upload, ImageIcon } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useList } from '@/lib/hooks';
import type { SessionRow, SessionRecordRow, AthleteRow, DisciplineRow } from '@/lib/types';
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
  const { data: athletes } = useList<AthleteRow>('athletes');
  const { data: disciplines } = useList<DisciplineRow>('disciplines');
  const { data: records, isLoading } = useQuery({
    queryKey: ['sessionRecords', sessionId],
    queryFn: () => ipc<SessionRecordRow[]>('sessionRecords:listBySession', sessionId),
  });

  const discName = disciplines?.find((d) => d.id === session?.discipline_id)?.name ?? '—';

  // Build a draft row per active athlete, merging any existing record.
  const [drafts, setDrafts] = useState<Record<number, RecordDraft> | null>(null);
  const active = (athletes ?? []).filter((a) => a.status === 'active' || a.status == null);

  const initDrafts = () => {
    const map: Record<number, RecordDraft> = {};
    for (const a of active) {
      const rec = records?.find((r) => r.athlete_id === a.id);
      map[a.id] = {
        id: rec?.id,
        athlete_id: a.id,
        athlete_name: a.full_name,
        attendance_status: rec?.attendance_status ?? 'present',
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
  if (drafts === null && athletes && records !== undefined) {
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
        subtitle={`${session?.session_date ?? ''} • ${discName}${session?.location ? ` • ${session.location}` : ''}`}
        actions={<Button variant="primary" onClick={saveAll}><Save size={16} /> Lưu tất cả</Button>}
      />

      <div className="space-y-3">
        {active.map((a) => {
          const d = drafts[a.id];
          if (!d) return null;
          return (
            <AthleteRecordCard
              key={a.id}
              draft={d}
              onChange={(p) => patch(a.id, p)}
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

  const onPickFile = async (file: File) => {
    setUploading(true);
    try {
      const buf = await file.arrayBuffer();
      const b64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
      const res = await ipc<{ path: string }>('media:saveImage', {
        sub: 'sessions',
        fileName: file.name,
        dataBase64: b64,
      });
      onChange({ confirm_photo_path: res.path });
    } finally {
      setUploading(false);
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
              onChange={(e) => { const f = e.target.files?.[0]; if (f) onPickFile(f); }}
            />
            <Button className="w-full" onClick={() => fileRef.current?.click()} disabled={uploading}>
              {uploading ? '...' : draft.confirm_photo_path ? <><ImageIcon size={14} /> Đã có ảnh</> : <><Upload size={14} /> Tải ảnh</>}
            </Button>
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
