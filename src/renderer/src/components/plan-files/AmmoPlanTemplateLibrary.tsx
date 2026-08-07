import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import type { AmmoPlanTemplate, ResourceRow, TrainingYearRow } from '@/lib/types';
import { useAppDialog } from '@/lib/app-dialog';
import { invalidateEntityDomain } from '@/lib/query-invalidation';
import { Button, Card, EmptyState, Spinner } from '@/components/ui';
import { AmmoPlanTemplateEditorModal } from './AmmoPlanTemplateEditorModal';

export function AmmoPlanTemplateLibrary({ year }: { year: TrainingYearRow }) {
  const qc = useQueryClient();
  const { confirm } = useAppDialog();
  const [editor, setEditor] = useState<AmmoPlanTemplate | 'new' | null>(null);

  const listKey = ['ammoPlanTemplates', 'list', year.id];
  const { data: templates = [], isLoading } = useQuery({
    queryKey: listKey,
    queryFn: () => ipc<AmmoPlanTemplate[]>('ammoPlanTemplates:list', year.id),
  });
  const { data: ammoResources = [] } = useQuery({
    queryKey: ['resources', 'listAmmo'],
    queryFn: () => ipc<ResourceRow[]>('resources:listAmmo'),
  });

  const invalidate = () => invalidateEntityDomain(qc, 'ammoPlanTemplates');

  const remove = useMutation({
    mutationFn: (id: number) => ipc('ammoPlanTemplates:delete', id),
    onSuccess: invalidate,
  });

  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[var(--text)]">Mẫu kế hoạch đạn</h3>
          <p className="text-xs text-[var(--text-muted)]">Kéo vào calendar VĐV (sidebar «Kế hoạch đạn») — giống giao diện cũ.</p>
        </div>
        <Button onClick={() => setEditor('new')} disabled={!ammoResources.length}><Plus size={14} /> Thêm mẫu</Button>
      </div>

      {isLoading ? <Spinner /> : templates.length === 0 ? (
        <EmptyState title="Chưa có mẫu" hint="Bấm「Thêm mẫu」để tạo một mẫu kế hoạch đạn." />
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {templates.map((t) => {
            const total = t.lines.reduce((sum, line) => sum + line.quantity, 0);
            return (
              <div key={t.id} className="rounded border border-orange-200 bg-orange-50 px-3 py-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 font-medium text-[var(--text)]">
                    {t.name}
                    <div className="mt-0.5 text-[10px] font-normal text-[var(--text-muted)]">
                      {t.lines.length} loại đạn · {total} viên · kéo vào lịch
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-0.5">
                    <button type="button" className="rounded p-1 hover:bg-white/80" title="Sửa" onClick={() => setEditor(t)}><Pencil size={12} /></button>
                    <button type="button" className="rounded p-1 hover:bg-red-50 text-red-600" title="Xóa" onClick={() => {
                      void (async () => {
                        if (await confirm({ message: `Xóa mẫu "${t.name}"?`, danger: true, confirmLabel: 'Xóa' })) {
                          remove.mutate(t.id);
                        }
                      })();
                    }}><Trash2 size={12} /></button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <AmmoPlanTemplateEditorModal
        open={editor != null}
        onClose={() => setEditor(null)}
        yearId={year.id}
        template={editor === 'new' ? null : editor}
        onSaved={invalidate}
      />
    </Card>
  );
}
