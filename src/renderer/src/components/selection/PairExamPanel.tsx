// Chấm cặp PAIR — 1 phiếu hiển thị 2 người (trên/dưới), mỗi người 3 cột × 10 viên.
// Payload mỗi participant = 1 RFP round (trial + 6 string). Note lưu ở note cột participant[0].
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { RfpRoundInput, RfpScorePayload } from '@shared/selection-scoring/types';
import { emptyRfpPayload, computeRfp } from '@shared/selection-scoring/templates/rfp';
import { parsePairConfig, pairMemberTotal } from '@shared/selection-scoring/templates/pair';
import { ipc } from '@/lib/ipc';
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
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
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
      setDirty(false);
    } else {
      setPayload(emptyRfpPayload());
      payloadRef.current = emptyRfpPayload();
      setDirty(false);
    }
  }, [participants]);

  const config = useMemo(() => parsePairConfig(exam.config_json), [exam.config_json]);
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

  const updateAttendance = async (participantId: number, status: string) => {
    await ipc('selectionExamParticipants:update', participantId, { attendance_status: status });
    await qc.invalidateQueries({ queryKey: ['selectionExams', 'getDetail', exam.id] });
  };

  const save = async () => {
    const cur = payloadRef.current;
    if (!cur) return;
    setSaving(true);
    try {
      await ipc('selectionExamParticipants:update', a.id, {
        score_payload: cur.rounds[0],
        note: cur.note || null,
      });
      await ipc('selectionExamParticipants:update', b.id, { score_payload: cur.rounds[1] });
      await qc.invalidateQueries({ queryKey: ['selectionExams', 'getDetail', exam.id] });
      await qc.invalidateQueries({ queryKey: ['selectionExams', 'listDetailed'] });
      setDirty(false);
      showToast('Đã lưu phiếu điểm');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không lưu được phiếu điểm');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {[a, b].map((p, i) => (
            <div key={p.id} className="flex flex-wrap items-center gap-3">
              <Avatar name={p.full_name} src={p.avatar_path} size={44} />
              <div>
                <h3 className="font-semibold">{p.full_name}</h3>
                <p className="text-xs text-[var(--text-muted)]">
                  {p.athlete_code ?? `VĐV-${p.athlete_id}`}
                  {p.rank != null ? ` · Hạng ${p.rank}` : ''}
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <Badge color={memberPassed(i as 0 | 1) ? 'green' : 'red'}>
                    {memberPassed(i as 0 | 1) ? 'Đạt' : 'Không đạt'}
                  </Badge>
                  <span className="text-xs text-[var(--text-muted)]">
                    Tổng <span className="font-semibold tabular-nums">{memberTotal(i as 0 | 1)}</span>
                  </span>
                </div>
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
          ))}
          <div className="ml-auto flex items-center gap-2">
            {!readOnly && (
              <Button
                variant={dirty ? 'primary' : 'ghost'}
                onClick={() => void save()}
                disabled={saving || !dirty}
              >
                {saving ? 'Đang lưu...' : dirty ? 'Lưu phiếu điểm' : 'Đã lưu'}
              </Button>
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
