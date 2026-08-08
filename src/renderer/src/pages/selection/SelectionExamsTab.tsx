// Selection exams list + create modal.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidateEntityDomain } from '@/lib/query-invalidation';
import { Plus, Trophy, ChevronRight, Calendar } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useList } from '@/lib/hooks';
import { genderDisplay } from '@/lib/gender';
import {
  Button, Card, EmptyState, Input, Label, Modal, Select, Spinner, Textarea, Badge,
} from '@/components/ui';
import { DatePicker } from '@/components/DatePicker';
import { formatDisplayDate } from '@shared/date-utils';
import { CompetitionEventsConfig } from '@/components/selection/CompetitionEventsConfig';
import type { TeamRow } from '@/lib/types';

interface CompetitionEventRow {
  id: number;
  name: string;
  gender: string;
  scoring_template: string;
  config_json: string;
}

interface SelectionExamListRow {
  id: number;
  name: string;
  exam_date: string;
  team_name: string;
  event_name: string;
  event_gender: string;
  scoring_template: string;
  participant_count: number;
  location?: string | null;
}

export function SelectionExamsTab() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    competition_event_id: 0,
    exam_date: new Date().toISOString().slice(0, 10),
    team_id: 0,
    location: '',
    note: '',
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const { data: teams } = useList<TeamRow>('teams');
  const { data: events } = useQuery({
    queryKey: ['competitionEvents', 'listActive'],
    queryFn: () => ipc<CompetitionEventRow[]>('competitionEvents:listActive'),
  });
  const { data: exams, isLoading } = useQuery({
    queryKey: ['selectionExams', 'listDetailed'],
    queryFn: () => ipc<SelectionExamListRow[]>('selectionExams:listDetailed'),
  });

  const submit = async () => {
    setErr(null);
    if (!form.name.trim() || !form.competition_event_id || !form.team_id) {
      setErr('Vui lòng điền tên kỳ thi, nội dung và đội.');
      return;
    }
    setSaving(true);
    try {
      const detail = await ipc<{ exam: { id: number } }>('selectionExams:createWithParticipants', {
        name: form.name.trim(),
        competition_event_id: form.competition_event_id,
        exam_date: form.exam_date,
        team_id: form.team_id,
        location: form.location.trim() || null,
        note: form.note.trim() || null,
      });
      invalidateEntityDomain(qc, 'selectionExams');
      setOpen(false);
      setForm({
        name: '',
        competition_event_id: 0,
        exam_date: new Date().toISOString().slice(0, 10),
        team_id: 0,
        location: '',
        note: '',
      });
      if (detail?.exam?.id) nav(`/scores/selection/${detail.exam.id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Không tạo được kỳ thi');
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <Spinner />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-[var(--text-muted)]">
          Kỳ thi tuyển — nhiều VĐV cùng nội dung, mỗi VĐV một phiếu điểm riêng.
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <CompetitionEventsConfig />
          <Button variant="primary" onClick={() => setOpen(true)}>
            <Plus size={16} /> Tạo kỳ thi
          </Button>
        </div>
      </div>

      {exams?.length === 0 ? (
        <EmptyState
          title="Chưa có kỳ thi tuyển"
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {exams?.map((ex) => (
              <Card
                key={ex.id}
                className="cursor-pointer p-4 transition hover:border-[var(--accent)] hover:shadow-sm"
                onClick={() => nav(`/scores/selection/${ex.id}`)}
              >
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Trophy size={18} className="shrink-0 text-[var(--gold-deep)]" />
                    <h3 className="font-semibold leading-tight">{ex.name}</h3>
                  </div>
                  <Badge color="green">{ex.scoring_template}</Badge>
                </div>
                <div className="space-y-1 text-xs text-[var(--text-muted)]">
                  <p>{ex.event_name} · {genderDisplay(ex.event_gender)}</p>
                  <p className="flex items-center gap-1">
                    <Calendar size={12} />
                    {formatDisplayDate(ex.exam_date)} · {ex.team_name}
                  </p>
                  <p>{ex.participant_count} VĐV · Form {ex.scoring_template}</p>
                </div>
                <div className="mt-2 flex justify-end">
                  <ChevronRight size={16} className="text-[var(--text-faint)]" />
                </div>
              </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Tạo kỳ thi tuyển" wide>
        <div className="space-y-3">
          <div>
            <Label>Tên kỳ thi <span className="text-[var(--ring-red)]">*</span></Label>
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="VD: Thi tuyển đội tuyển quốc gia — đợt 1"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Nội dung bắn <span className="text-[var(--ring-red)]">*</span></Label>
              <Select
                value={form.competition_event_id}
                onChange={(e) => setForm({ ...form, competition_event_id: Number(e.target.value) })}
              >
                <option value={0}>— Chọn nội dung —</option>
                {events?.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name} — {genderDisplay(ev.gender)}
                    </option>
                  ))}
              </Select>
            </div>
            <div>
              <Label>Ngày thi <span className="text-[var(--ring-red)]">*</span></Label>
              <DatePicker
                value={form.exam_date}
                onChange={(v) => setForm({ ...form, exam_date: v })}
              />
            </div>
          </div>
          <div>
            <Label>Đội / nhóm VĐV <span className="text-[var(--ring-red)]">*</span></Label>
            <Select
              value={form.team_id}
              onChange={(e) => setForm({ ...form, team_id: Number(e.target.value) })}
            >
              <option value={0}>— Chọn đội —</option>
              {teams?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Tự động thêm VĐV trong đội có giới tính khớp nội dung thi.
            </p>
          </div>
          <div>
            <Label>Địa điểm</Label>
            <Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
          </div>
          <div>
            <Label>Ghi chú</Label>
            <Textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </div>
          {err && <p className="text-sm text-[var(--ring-red)]">{err}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setOpen(false)}>Hủy</Button>
            <Button variant="primary" onClick={() => void submit()} disabled={saving}>
              {saving ? 'Đang tạo...' : 'Tạo kỳ thi'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
