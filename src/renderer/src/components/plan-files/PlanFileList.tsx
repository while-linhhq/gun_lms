import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Plus, Trash2, Eye } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useAppDialog } from '@/lib/app-dialog';
import type { PlanFileRow } from '@/lib/types';
import { Button, Badge, Spinner, Label } from '@/components/ui';
import { fileToBase64, formatBytes, PLAN_FILE_ACCEPT } from './bytes';
import { PlanFileViewer } from './PlanFileViewer';

export function PlanFileList({ planId }: { planId: number | null }) {
  const qc = useQueryClient();
  const { confirm } = useAppDialog();
  const inputRef = useRef<HTMLInputElement>(null);
  const [viewId, setViewId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const { data: files = [], isLoading } = useQuery({
    queryKey: ['planFiles', 'list', planId],
    queryFn: () => ipc<PlanFileRow[]>('planFiles:list', planId),
    enabled: planId != null && planId > 0,
  });

  const del = useMutation({
    mutationFn: (id: number) => ipc('planFiles:delete', id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['planFiles', 'list', planId] }),
  });

  const onPick = async (list: FileList | null) => {
    if (!planId || !list?.length) return;
    setBusy(true);
    setErr(null);
    try {
      for (const file of Array.from(list)) {
        const dataBase64 = await fileToBase64(file);
        await ipc('planFiles:add', {
          planId,
          fileName: file.name,
          mime: file.type || null,
          dataBase64,
        });
      }
      await qc.invalidateQueries({ queryKey: ['planFiles', 'list', planId] });
    } catch (e: any) {
      setErr(e?.message ?? 'Không tải lên được');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  if (planId == null || planId <= 0) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg-subtle)]/40 p-4 text-sm text-[var(--text-muted)]">
        Lưu giáo án trước để đính kèm và xem file PDF / DOCX / XLSX.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <Label>Tài liệu đính kèm</Label>
          <p className="text-[11px] text-[var(--text-muted)]">PDF, DOCX, XLSX · tối đa 25MB/file</p>
        </div>
        <div>
          <input
            ref={inputRef}
            type="file"
            className="hidden"
            accept={PLAN_FILE_ACCEPT}
            multiple
            onChange={(e) => { void onPick(e.target.files); }}
          />
          <Button
            variant="primary"
            className="!px-2 !py-1 text-xs"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            <Plus size={14} /> Thêm file
          </Button>
        </div>
      </div>

      {err && <p className="text-xs text-red-600">{err}</p>}
      {isLoading || busy ? (
        <div className="flex justify-center py-4"><Spinner /></div>
      ) : files.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[var(--border)] px-3 py-6 text-center text-xs text-[var(--text-muted)]">
          Chưa có tài liệu. Thêm file để xem trực tiếp trong phần mềm.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {files.map((f) => (
            <li
              key={f.id}
              className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2"
            >
              <FileText size={15} className="shrink-0 text-[var(--accent)]" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-[var(--text)]">{f.file_name}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                  <Badge color="gray">{f.ext.toUpperCase()}</Badge>
                  <span>{formatBytes(f.size_bytes)}</span>
                </div>
              </div>
              <button
                type="button"
                className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text)]"
                title="Xem"
                onClick={() => setViewId(f.id)}
              >
                <Eye size={15} />
              </button>
              <button
                type="button"
                className="rounded p-1.5 text-[var(--text-muted)] hover:bg-red-50 hover:text-red-600"
                title="Xóa"
                onClick={() => {
                  void (async () => {
                    if (await confirm({
                      message: `Xóa file "${f.file_name}"?`,
                      danger: true,
                      confirmLabel: 'Xóa',
                    })) del.mutate(f.id);
                  })();
                }}
              >
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <PlanFileViewer
        fileId={viewId}
        open={viewId != null}
        onClose={() => setViewId(null)}
      />
    </div>
  );
}
