import { useQuery } from '@tanstack/react-query';
import { ipc } from '@/lib/ipc';
import type { PlanFilePayload } from '@/lib/types';
import { Badge, Modal, Spinner, EmptyState } from '@/components/ui';
import { base64ToBytes } from './bytes';
import { PdfViewer } from './PdfViewer';
import { DocxViewer } from './DocxViewer';
import { XlsxViewer } from './XlsxViewer';

export function PlanFileViewer({
  fileId,
  open,
  onClose,
}: {
  fileId: number | null;
  open: boolean;
  onClose: () => void;
}) {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['planFiles', 'read', fileId],
    queryFn: () => ipc<PlanFilePayload>('planFiles:read', fileId),
    enabled: open && fileId != null,
  });

  const bytes = data?.dataBase64 ? base64ToBytes(data.dataBase64) : null;
  const ext = (data?.ext ?? '').toLowerCase();

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={data?.file_name ? `Xem: ${data.file_name}` : 'Xem tài liệu'}
      xl
      elevated
    >
      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : isError || !data || !bytes ? (
        <EmptyState
          title="Không tải được file"
          hint={(error as Error)?.message ?? 'File có thể đã bị xóa.'}
        />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge color={ext === 'pdf' ? 'red' : ext === 'docx' ? 'blue' : 'green'}>
              {ext.toUpperCase()}
            </Badge>
            <span className="text-xs text-[var(--text-muted)]">{data.file_name}</span>
          </div>
          {ext === 'pdf' && <PdfViewer bytes={bytes} />}
          {ext === 'docx' && <DocxViewer bytes={bytes} />}
          {ext === 'xlsx' && <XlsxViewer bytes={bytes} />}
          {!['pdf', 'docx', 'xlsx'].includes(ext) && (
            <p className="py-8 text-center text-sm text-[var(--text-muted)]">
              Định dạng không hỗ trợ xem trong app.
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
