import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Printer } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { ipc } from '@/lib/ipc';
import type { PlanFileRow, TrainingPlanRow } from '@/lib/types';
import { Button, Label, Modal, Spinner } from '@/components/ui';
import {
  buildPlanPrintHtmlWithAttachments,
  hasNoteContent,
  printHtmlDocument,
  type PlanPrintFileAttachment,
} from '@/lib/plan-print';

type PlanPrintDialogProps = {
  open: boolean;
  onClose: () => void;
  plan: TrainingPlanRow | null;
  teamName?: string | null;
  disciplineName?: string | null;
  tags?: string[];
};

type PrintPhase = 'idle' | 'preparing' | 'printing';

export function PlanPrintDialog({
  open,
  onClose,
  plan,
  teamName,
  disciplineName,
  tags = [],
}: PlanPrintDialogProps) {
  const abortRef = useRef<AbortController | null>(null);
  const planId = plan?.id ?? null;

  const { data: files = [], isLoading } = useQuery({
    queryKey: ['planFiles', 'list', planId],
    queryFn: () => ipc<PlanFileRow[]>('planFiles:list', planId),
    enabled: open && planId != null,
  });

  const [includeCover, setIncludeCover] = useState(true);
  const [includeNotes, setIncludeNotes] = useState(true);
  const [selectedFileIds, setSelectedFileIds] = useState<number[]>([]);
  const [phase, setPhase] = useState<PrintPhase>('idle');
  const [statusHint, setStatusHint] = useState('');
  const [error, setError] = useState('');
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const notesAvailable = hasNoteContent(plan?.content);
  const busy = phase !== 'idle';

  useEffect(() => {
    if (!open || !plan) return;
    abortRef.current?.abort();
    abortRef.current = null;
    setIncludeCover(true);
    setIncludeNotes(notesAvailable);
    setSelectedFileIds(files.map((f) => f.id));
    setPhase('idle');
    setStatusHint('');
    setError('');
    setPreviewHtml(null);
    setPreviewOpen(false);
  }, [open, plan, files, notesAvailable]);

  useEffect(() => () => {
    abortRef.current?.abort();
  }, []);

  /** Giữ thứ tự list giáo án (không theo thứ tự tick). */
  const selectedFiles = useMemo(
    () => files.filter((f) => selectedFileIds.includes(f.id)),
    [files, selectedFileIds],
  );

  const canPrint = includeCover || (includeNotes && notesAvailable) || selectedFiles.length > 0;

  const toggleFile = (id: number) => {
    setSelectedFileIds((prev) => (
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    ));
  };

  const cancelPrint = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setPhase('idle');
    setStatusHint('');
    setError('');
  };

  const handleClose = () => {
    if (busy) cancelPrint();
    setPreviewOpen(false);
    setPreviewHtml(null);
    onClose();
  };

  const closePreview = () => {
    setPreviewOpen(false);
  };

  const buildDocumentHtml = async (
    controller: AbortController,
    onStatus?: (msg: string) => void,
  ): Promise<string> => {
    if (!plan) throw new Error('Không có dữ liệu giáo án');

    const fileAttachments: PlanPrintFileAttachment[] = [];
    for (const file of selectedFiles) {
      if (controller.signal.aborted) throw new DOMException('Đã hủy in', 'AbortError');
      onStatus?.(`Đang đọc: ${file.file_name}…`);
      const payload = await ipc<{
        dataBase64: string;
        file_name: string;
        ext: string;
      }>('planFiles:read', file.id);
      fileAttachments.push({
        fileName: payload.file_name ?? file.file_name,
        ext: (payload.ext ?? file.ext).toLowerCase(),
        dataBase64: payload.dataBase64,
      });
    }

    onStatus?.('Đang ghép tài liệu…');
    return buildPlanPrintHtmlWithAttachments(
      {
        title: plan.title,
        teamName,
        disciplineName,
        tags,
        contentHtml: plan.content,
        includeCover,
        includeNotes,
      },
      fileAttachments,
      controller.signal,
    );
  };

  const runPreview = async () => {
    if (!plan || !canPrint || busy) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setError('');
    setPhase('preparing');
    setStatusHint('Đang chuẩn bị xem trước…');

    try {
      const html = await buildDocumentHtml(controller, setStatusHint);
      if (controller.signal.aborted) throw new DOMException('Đã hủy in', 'AbortError');
      setPreviewHtml(html);
      setPreviewOpen(true);
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setError('Đã hủy.');
      } else {
        setError((err as Error).message || 'Không tạo được bản xem trước');
      }
    } finally {
      abortRef.current = null;
      setPhase('idle');
      setStatusHint('');
    }
  };

  const runPrint = async (htmlOverride?: string | null) => {
    if (!plan || busy) return;
    if (!htmlOverride && !canPrint) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setError('');
    setPhase('preparing');
    setStatusHint('Đang chuẩn bị tài liệu…');

    try {
      const html = htmlOverride
        ?? await buildDocumentHtml(controller, setStatusHint);

      if (controller.signal.aborted) throw new DOMException('Đã hủy in', 'AbortError');

      setPhase('printing');
      setStatusHint(
        'Hộp thoại in đã mở — chọn máy in hoặc «Lưu thành PDF», rồi đóng hộp thoại. '
        + 'Bấm Hủy in bên dưới nếu muốn dừng.',
      );

      await printHtmlDocument(html, controller.signal);

      if (!controller.signal.aborted) {
        setPreviewOpen(false);
        setPreviewHtml(null);
        onClose();
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setError('Đã hủy in.');
      } else {
        setError((err as Error).message || 'Không in được giáo án');
      }
    } finally {
      abortRef.current = null;
      setPhase('idle');
      setStatusHint('');
    }
  };

  return (
    <>
      <Modal
        open={open && !previewOpen}
        onClose={handleClose}
        title="In giáo án"
        elevated
      >
        {!plan ? (
          <p className="text-sm text-[var(--text-muted)]">Không có dữ liệu giáo án.</p>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-[var(--text-muted)]">
              Xem trước sẽ gộp trang bìa, ghi chú và tài liệu đính kèm (PDF, DOCX, XLSX){' '}
              <strong className="font-semibold text-[var(--text)]">theo thứ tự</strong>, rồi mới in.
              {' '}Hộp thoại in Windows có thể không hiện khung preview — hãy dùng «Xem trước» trong app.
            </p>

            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)]/50 p-3">
              <div className="text-sm font-semibold text-[var(--text)]">{plan.title}</div>
              <div className="mt-1 text-xs text-[var(--text-muted)]">
                {[teamName, disciplineName].filter(Boolean).join(' · ') || 'Chưa gắn đội / nội dung'}
              </div>
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={includeCover}
                  disabled={busy}
                  onChange={(e) => setIncludeCover(e.target.checked)}
                />
                Trang bìa (tiêu đề, đội, môn, thẻ)
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={includeNotes}
                  disabled={busy || !notesAvailable}
                  onChange={(e) => setIncludeNotes(e.target.checked)}
                />
                Ghi chú
                {!notesAvailable && (
                  <span className="text-xs text-[var(--text-muted)]">(chưa có)</span>
                )}
              </label>
            </div>

            <div>
              <Label>Tài liệu đính kèm (thứ tự như danh sách)</Label>
              {isLoading ? (
                <div className="flex justify-center py-6"><Spinner /></div>
              ) : files.length === 0 ? (
                <p className="mt-1 text-xs text-[var(--text-muted)]">Không có file đính kèm.</p>
              ) : (
                <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-lg border border-[var(--border)] p-2">
                  {files.map((file, index) => (
                    <li key={file.id}>
                      <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-[var(--bg-subtle)]">
                        <input
                          type="checkbox"
                          checked={selectedFileIds.includes(file.id)}
                          disabled={busy}
                          onChange={() => toggleFile(file.id)}
                        />
                        <span className="w-5 shrink-0 tabular-nums text-[10px] text-[var(--text-faint)]">
                          {index + 1}.
                        </span>
                        <span className="min-w-0 truncate">{file.file_name}</span>
                        <span className="shrink-0 text-[10px] uppercase text-[var(--text-muted)]">{file.ext}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {statusHint && (
              <p className="rounded border border-[var(--accent)]/30 bg-[color-mix(in_srgb,var(--accent)_8%,white)] px-3 py-2 text-xs leading-relaxed text-[var(--text-muted)]">
                {statusHint}
              </p>
            )}

            {error && (
              <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border)] pt-3">
              {busy ? (
                <Button variant="ghost" onClick={cancelPrint}>Hủy</Button>
              ) : (
                <Button onClick={handleClose}>Đóng</Button>
              )}
              <Button
                disabled={busy || !canPrint}
                onClick={() => { void runPreview(); }}
              >
                {phase === 'preparing' && !previewOpen ? <Spinner /> : <Eye size={16} />}
                Xem trước
              </Button>
              <Button
                variant="primary"
                disabled={busy || !canPrint}
                onClick={() => { void runPrint(); }}
              >
                {busy ? <Spinner /> : <Printer size={16} />}
                {phase === 'preparing' ? 'Đang chuẩn bị…' : phase === 'printing' ? 'Đang chờ in…' : 'In…'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={previewOpen && !!previewHtml}
        onClose={() => {
          if (busy) cancelPrint();
          closePreview();
        }}
        title={`Xem trước — ${plan?.title ?? 'Giáo án'}`}
        full
        elevated
        fit
      >
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
          <p className="shrink-0 text-xs text-[var(--text-muted)]">
            Thứ tự: trang bìa → ghi chú → tài liệu đính kèm theo danh sách. Kiểm tra xong bấm In.
          </p>
          {statusHint && (
            <p className="shrink-0 rounded border border-[var(--accent)]/30 bg-[color-mix(in_srgb,var(--accent)_8%,white)] px-3 py-2 text-xs text-[var(--text-muted)]">
              {statusHint}
            </p>
          )}
          {error && (
            <p className="shrink-0 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
          )}
          <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-[var(--border)] bg-zinc-200">
            {previewHtml ? (
              <iframe
                title="Xem trước giáo án"
                srcDoc={previewHtml}
                className="h-full w-full border-0 bg-white"
                sandbox="allow-same-origin allow-modals"
              />
            ) : (
              <div className="flex h-full items-center justify-center"><Spinner /></div>
            )}
          </div>
          <div className="flex shrink-0 justify-end gap-2 border-t border-[var(--border)] pt-2">
            {busy ? (
              <Button variant="ghost" onClick={cancelPrint}>Hủy in</Button>
            ) : (
              <Button onClick={closePreview}>Quay lại</Button>
            )}
            <Button
              variant="primary"
              disabled={busy || !previewHtml}
              onClick={() => { void runPrint(previewHtml); }}
            >
              {busy ? <Spinner /> : <Printer size={16} />}
              {phase === 'printing' ? 'Đang chờ in…' : 'In…'}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
