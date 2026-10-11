// Chấm cặp PAIR — 1 phiếu hiển thị 2 người (trên/dưới), mỗi người 3 cột × 10 viên.
// Payload mỗi participant = 1 RFP round (trial + 6 string). Note lưu ở note cột participant[0].
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateEntityDomain } from '@/lib/query-invalidation';
import type { RfpRoundInput, RfpScorePayload } from '@shared/selection-scoring/types';
import { parseContentTargetOverrides } from '@shared/selection-target-assignments';
import { emptyRfpPayload, computeRfp } from '@shared/selection-scoring/templates/rfp';
import { parsePairConfig, pairMemberTotal } from '@shared/selection-scoring/templates/pair';
import { ipc } from '@/lib/ipc';
import type { EvaluationTag } from '@/lib/types';
import { AthleteTagInput } from '@/components/AthleteTagInput';
import { SELECTION_ATTENDANCE_LABELS, SELECTION_ATTENDANCE_OPTIONS } from '@/lib/gender';
import { RfpScoreForm } from '@/components/selection/RfpScoreForm';
import {
  Avatar, Badge, Button, Card, EmptyState, Select, Spinner, Toast, cn,
} from '@/components/ui';

interface PairParticipant {
  id: number;
  athlete_id: number;
  full_name: string;
  athlete_code: string | null;
  avatar_path: string | null;
  attendance_status: string;
  score_payload_json: string;
  note: string | null;
  rank: number | null;
  tags: EvaluationTag[];
}

interface PairExamMeta {
  id: number;
  name: string;
  exam_date: string;
  event_name: string;
  event_gender: string;
  config_json: string;
  content_id?: number | null;
}

function parseMember(raw: string): RfpRoundInput {
  try {
    const v = JSON.parse(raw);
    if (v && typeof v === 'object') return v as RfpRoundInput;
  } catch { /* ignore */ }
  return { trial: { score: null }, s8: { l1: { score: null }, l2: { score: null } }, s6: { l1: { score: null }, l2: { score: null } }, s4: { l1: { score: null }, l2: { score: null } } } as RfpRoundInput;
}

export function PairExamPanel({
  exam,
  participants,
  readOnly = false,
}: {
  exam: PairExamMeta;
  participants: PairParticipant[];
  readOnly?: boolean;
}) {
  const qc = useQueryClient();
  const [payload, setPayload] = useState<RfpScorePayload | null>(null);
  const payloadRef = useRef<RfpScorePayload | null>(null);
  const [tagsA, setTagsA] = useState<EvaluationTag[]>([]);
  const [tagsB, setTagsB] = useState<EvaluationTag[]>([]);
  const tagsARef = useRef<EvaluationTag[]>([]);
  const tagsBRef = useRef<EvaluationTag[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [toast, setToast] = useState<string | null>(null);
  const [toastVisible, setToastVisible] = useState(false);

  useEffect(() => { payloadRef.current = payload; }, [payload]);

  useEffect(() => {
    if (participants.length >= 2) {
      const next: RfpScorePayload = {
        rounds: [
          parseMember(participants[0].score_payload_json),
          parseMember(participants[1].score_payload_json),
        ],
        note: participants[0].note ?? null,
      };
      setPayload(next);
      payloadRef.current = next;
      setTagsA(participants[0].tags ?? []);
      setTagsB(participants[1].tags ?? []);
      tagsARef.current = participants[0].tags ?? [];
      tagsBRef.current = participants[1].tags ?? [];
      setDirty(false);
    } else {
      setPayload(emptyRfpPayload());
      payloadRef.current = emptyRfpPayload();
      setDirty(false);
    }
  }, [participants]);

  const config = useMemo(() => parsePairConfig(exam.config_json), [exam.config_json]);
  const simTargets = useMemo(
    () => parseContentTargetOverrides(exam.config_json),
    [exam.config_json],
  );
  const computed = useMemo(
    () => (payload ? computeRfp(payload, config) : null),
    [payload, config],
  );

  if (participants.length < 2) {
    return <EmptyState title="Cần đúng 2 thành viên cho phiên chấm cặp" />;
  }

  const [a, b] = participants;
  const memberNames: [string, string] = [a.full_name, b.full_name];
  const memberTotal = (i: 0 | 1) => (computed?.round_totals?.[i] ?? 0);
  const memberPassed = (i: 0 | 1) => (payload?.rounds[i]
    ? pairMemberTotal(payload.rounds[i]) >= config.pass_threshold
    : false);

  const showToast = (msg: string) => {
    setToast(msg);
    setToastVisible(true);
    window.setTimeout(() => setToastVisible(false), 2200);
  };

  const handleChange = (next: RfpScorePayload) => {
    setPayload(next);
    payloadRef.current = next;
    setDirty(true);
  };

  const handleTagsChange = (i: 0 | 1, tags: EvaluationTag[]) => {
    if (i === 0) { setTagsA(tags); tagsARef.current = tags; }
    else { setTagsB(tags); tagsBRef.current = tags; }
    setDirty(true);
  };

  const updateAttendance = async (participantId: number, status: string) => {
    await ipc('selectionExamParticipants:update', participantId, { attendance_status: status });
    invalidateEntityDomain(qc, 'selectionExamParticipants');
  };

  const save = async (opts?: { silent?: boolean }) => {
    const cur = payloadRef.current;
    if (!cur || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await ipc('selectionExamParticipants:update', a.id, {
        score_payload: cur.rounds[0],
        note: cur.note || null,
        tag_ids: tagsARef.current.map((tag) => tag.id),
      });
      await ipc('selectionExamParticipants:update', b.id, {
        score_payload: cur.rounds[1],
        tag_ids: tagsBRef.current.map((tag) => tag.id),
      });
      invalidateEntityDomain(qc, 'selectionExamParticipants');
      setDirty(false);
      if (!opts?.silent) showToast('Đã lưu phiếu điểm');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không lưu được phiếu điểm');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    if (readOnly || !dirty || !payload) return;
    const timer = window.setTimeout(() => {
      void saveRef.current({ silent: true });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [dirty, payload, tagsA, tagsB, readOnly]);

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="space-y-4">
          {[a, b].map((p, i) => {
            const idx = i as 0 | 1;
            return (
              <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)]/60 px-3 py-2">
                <Avatar name={p.full_name} src={p.avatar_path} size={40} />
                <div className="min-w-0">
                  <h3 className="font-semibold leading-tight">{p.full_name}</h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    {p.athlete_code ?? `VĐV-${p.athlete_id}`}
                    {p.rank != null ? ` · Hạng ${p.rank}` : ''} · Tổng{' '}
                    <span className="font-semibold tabular-nums">{memberTotal(idx)}</span>
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    <Badge color={memberPassed(idx) ? 'green' : 'red'}>
                      {memberPassed(idx) ? 'Đạt' : 'Không đạt'}
                    </Badge>
                  </div>
                </div>
                <div className="min-w-[12rem] flex-1">
                  <AthleteTagInput
                    athleteId={p.athlete_id}
                    value={idx === 0 ? tagsA : tagsB}
                    disabled={readOnly}
                    compact
                    onChange={(tags) => handleTagsChange(idx, tags)}
                  />
                </div>
                <div className="w-40">
                  {readOnly ? (
                    <p className="rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs">
                      {SELECTION_ATTENDANCE_LABELS[p.attendance_status as keyof typeof SELECTION_ATTENDANCE_LABELS]
                        ?? p.attendance_status}
                    </p>
                  ) : (
                    <Select
                      value={p.attendance_status}
                      onChange={(e) => void updateAttendance(p.id, e.target.value)}
                      className="h-8 py-1 text-xs"
                    >
                      {SELECTION_ATTENDANCE_OPTIONS.map((s) => (
                        <option key={s} value={s}>{SELECTION_ATTENDANCE_LABELS[s]}</option>
                      ))}
                    </Select>
                  )}
                </div>
              </div>
            );
          })}
          <div className="flex items-center justify-end gap-2">
            {!readOnly && (
              <>
                <span className="text-xs text-[var(--text-muted)]">
                  {saving ? 'Đang lưu...' : dirty ? 'Chưa lưu — sẽ tự lưu' : 'Đã tự lưu'}
                </span>
                <Button
                  variant={dirty ? 'primary' : 'ghost'}
                  onClick={() => void save()}
                  disabled={saving || !dirty}
                  title="Lưu ngay (không bắt buộc — hệ thống tự lưu)"
                >
                  {saving ? 'Đang lưu...' : dirty ? 'Lưu ngay' : 'Đã lưu'}
                </Button>
              </>
            )}
          </div>
        </div>
      </Card>

      <Card className="overflow-x-auto p-4">
        {payload ? (
          <RfpScoreForm
            payload={payload}
            configJson={exam.config_json}
            computed={computed as unknown as Record<string, unknown>}
            onChange={readOnly ? () => {} : handleChange}
            readOnly={readOnly}
            simTargets={simTargets}
            pairMode={{ memberNames, columnLabels: ['Cột 1', 'Cột 2', 'Cột 3'] }}
          />
        ) : (
          <Spinner />
        )}
      </Card>

      <Toast message={toast} visible={toastVisible} />
    </div>
  );
}
