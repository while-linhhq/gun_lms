import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Copy } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { Avatar, Button, Modal, Select } from '@/components/ui';

type PeerAthlete = {
  id: number;
  full_name: string;
  athlete_code: string | null;
  avatar_path: string | null;
};

type CopyResult = {
  copiedLessons: number;
  skippedLessons: number;
  copiedAmmo: number;
  copiedTargets: number;
};

export function CopyCalendarModal({
  open,
  onClose,
  stageId,
  targetAthleteId,
  targetName,
  peers,
  onCopied,
}: {
  open: boolean;
  onClose: () => void;
  stageId: number;
  targetAthleteId: number;
  targetName: string;
  peers: PeerAthlete[];
  onCopied: () => void;
}) {
  const [sourceId, setSourceId] = useState(0);
  const [copyLessons, setCopyLessons] = useState(true);
  const [copyAmmo, setCopyAmmo] = useState(true);
  const [copyTargets, setCopyTargets] = useState(false);
  const [replaceLessonConflicts, setReplaceLessonConflicts] = useState(false);
  const [result, setResult] = useState<CopyResult | null>(null);
  const [error, setError] = useState('');

  const copy = useMutation({
    mutationFn: () => ipc<CopyResult>('planStageAthleteCalendar:copyFrom', stageId, targetAthleteId, sourceId, {
      copyLessons,
      copyAmmo,
      copyTargets,
      replaceLessonConflicts,
    }),
    onSuccess: (value) => {
      setResult(value);
      setError('');
      onCopied();
    },
    onError: (err: Error) => setError(err.message),
  });

  const source = peers.find((p) => p.id === sourceId);
  const canCopy = copyLessons || copyAmmo || copyTargets;

  const handleClose = () => {
    setSourceId(0);
    setCopyLessons(true);
    setCopyAmmo(true);
    setCopyTargets(false);
    setReplaceLessonConflicts(false);
    setResult(null);
    setError('');
    onClose();
  };

  return (
    <Modal open={open} onClose={handleClose} title="Copy lịch từ VĐV khác" wide elevated>
      <div className="space-y-4">
        <p className="text-sm text-[var(--text-muted)]">
          Áp dụng lịch của VĐV cùng nhóm cho <strong>{targetName}</strong>.
          Giáo án, kế hoạch đạn và kết quả bia được copy <strong>độc lập</strong>.
        </p>

        {peers.length === 0 ? (
          <p className="rounded border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-4 text-sm text-[var(--text-muted)]">
            Không có VĐV khác trong cùng nhóm để copy.
          </p>
        ) : (
          <>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-[var(--text-muted)]">Copy từ VĐV</label>
              <Select
                className="w-full"
                value={sourceId}
                onChange={(e) => { setSourceId(Number(e.target.value)); setResult(null); }}
              >
                <option value={0}>— Chọn VĐV —</option>
                {peers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name}{p.athlete_code ? ` (${p.athlete_code})` : ''}
                  </option>
                ))}
              </Select>
              {source && (
                <div className="mt-2 flex items-center gap-2 text-sm text-[var(--text-muted)]">
                  <Avatar name={source.full_name} src={source.avatar_path} size={28} />
                  <span>{source.full_name}</span>
                </div>
              )}
            </div>

            <div className="space-y-2 rounded border border-[var(--border)] bg-[var(--bg-subtle)]/50 p-3 text-sm">
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-0.5" checked={copyLessons} onChange={(e) => setCopyLessons(e.target.checked)} />
                <span>
                  <strong>Giáo án</strong> — copy khung thời gian trên lịch (cùng giáo án thư viện).
                  Nếu VĐV đích đã có giáo án đó: bỏ qua hoặc thay thế (tùy tùy chọn bên dưới).
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-0.5" checked={copyAmmo} onChange={(e) => setCopyAmmo(e.target.checked)} />
                <span>
                  <strong>Kế hoạch đạn</strong> — copy toàn bộ lịch đạn (ngày, giờ, loại &amp; số lượng).
                  Luôn thêm bản ghi mới.
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-0.5" checked={copyTargets} onChange={(e) => setCopyTargets(e.target.checked)} />
                <span>
                  <strong>Kết quả bia đạn</strong> — copy điểm chấm giả lập và ảnh chụp bia theo ngày.
                  Thêm bản ghi mới (không xóa bia đã có của VĐV đích).
                </span>
              </label>
              {copyLessons && (
                <label className="ml-6 flex items-start gap-2 border-t border-[var(--border)] pt-2">
                  <input type="checkbox" className="mt-0.5" checked={replaceLessonConflicts} onChange={(e) => setReplaceLessonConflicts(e.target.checked)} />
                  <span>
                    Thay thế giáo án trùng (cùng giáo án thư viện đã có trên lịch VĐV đích).
                    Nếu không chọn: giữ lịch cũ, bỏ qua giáo án trùng từ nguồn.
                  </span>
                </label>
              )}
            </div>

            <div className="rounded border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
              <strong>Ví dụ:</strong> chỉ copy giáo án / đạn để nhân lịch tập; bật «Kết quả bia»
              khi muốn nhân cả điểm và ảnh chụp sang VĐV khác trong cùng giai đoạn.
            </div>
          </>
        )}

        {error && <p className="text-sm text-red-600">{error}</p>}
        {result && (
          <p className="rounded border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
            Đã copy {result.copiedLessons} giáo án
            {result.skippedLessons > 0 ? ` (bỏ qua ${result.skippedLessons} trùng)` : ''}
            {result.copiedAmmo > 0 ? `, ${result.copiedAmmo} kế hoạch đạn` : ''}
            {result.copiedTargets > 0 ? `, ${result.copiedTargets} kết quả bia` : ''}
            .
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button onClick={handleClose}>{result ? 'Đóng' : 'Hủy'}</Button>
          {peers.length > 0 && !result && (
            <Button
              variant="primary"
              disabled={!sourceId || copy.isPending || !canCopy}
              onClick={() => { void copy.mutate(); }}
            >
              <Copy size={14} /> Copy lịch
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
