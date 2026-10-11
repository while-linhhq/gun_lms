// Catalog tab "Form điểm": liệt kê 4 template chấm điểm + bia mặc định + đổi tên hiển thị.
import { useMemo, useState, type MouseEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidateEntityDomain } from '@/lib/query-invalidation';
import { Pencil } from 'lucide-react';
import { SCORING_TEMPLATES, TEMPLATE_IDS } from '@shared/selection-scoring/registry';
import type { ScoringTemplateId } from '@shared/selection-scoring/types';
import {
  DEFAULT_TARGET_ASSIGNMENTS,
  displayNameForTarget,
  resolveTemplateTarget,
  resolveSppStageTargets,
  type TargetAssignmentMap,
  type TargetDisplayNameMap,
} from '@shared/selection-target-assignments';
import type { SimulatedTargetDef } from '@shared/selection-scoring/simulated-targets';
import { SelectionScoreForm } from '@/components/selection/SelectionScoreForm';
import { ipc } from '@/lib/ipc';
import { Badge, Button, Card, cn, EmptyState, Input, Modal } from '@/components/ui';

type TargetsPayload = {
  assignments: TargetAssignmentMap;
  displayNames: TargetDisplayNameMap;
};

type FormsPayload = {
  displayNames: TargetDisplayNameMap;
};

export function SelectionFormsCatalogTab() {
  const qc = useQueryClient();
  const [renameId, setRenameId] = useState<ScoringTemplateId | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [previewId, setPreviewId] = useState<ScoringTemplateId | null>(null);
  const { data: targetsData } = useQuery({
    queryKey: ['selectionTargets', 'get'],
    queryFn: () => ipc<TargetsPayload>('selectionTargets:get'),
    staleTime: 30_000,
  });
  const { data: formsData } = useQuery({
    queryKey: ['selectionForms', 'get'],
    queryFn: () => ipc<FormsPayload>('selectionForms:get'),
    staleTime: 30_000,
  });

  const assignments = targetsData?.assignments ?? {};
  const targetDisplayNames = targetsData?.displayNames ?? {};
  const formDisplayNames = formsData?.displayNames ?? {};

  const mergedAssignments = useMemo<TargetAssignmentMap>(
    () => ({ ...DEFAULT_TARGET_ASSIGNMENTS, ...assignments }),
    [assignments],
  );

  const labelOf = (tpl: ScoringTemplateId): string => {
    const custom = formDisplayNames[tpl]?.trim();
    return custom || SCORING_TEMPLATES[tpl].label;
  };

  /** Bia mặc định cho template (SPP: cả 2 stage). */
  const defaultTargetsFor = (tpl: ScoringTemplateId): SimulatedTargetDef[] => {
    if (tpl === 'SPP') return resolveSppStageTargets(mergedAssignments);
    return [resolveTemplateTarget(tpl, mergedAssignments)];
  };

  const renameTarget = renameId ? SCORING_TEMPLATES[renameId] : undefined;

  const openRename = (e: MouseEvent, tpl: ScoringTemplateId) => {
    e.stopPropagation();
    setRenameId(tpl);
    setRenameDraft(labelOf(tpl));
  };

  const saveRename = async () => {
    if (!renameTarget) return;
    const next = renameDraft.trim();
    if (!next) {
      alert('Tên form không được trống');
      return;
    }
    try {
      if (next === SCORING_TEMPLATES[renameTarget.id].label) {
        await ipc('selectionForms:clearDisplayName', renameTarget.id);
      } else {
        await ipc('selectionForms:setDisplayName', renameTarget.id, next);
      }
      invalidateEntityDomain(qc, 'selectionForms');
      setRenameId(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Không lưu được tên form');
    }
  };

  const templates = TEMPLATE_IDS;

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--text-muted)]">
        Các form điểm chuẩn (APM / SPP / STP / RFP). Bia giả lập mặc định hiển thị khi chấm;
        gán bia riêng cho từng nội dung tại <span className="font-medium text-[var(--text)]">Thiết lập → Nội dung → Form điểm</span>.
      </p>

      <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        Danh mục form điểm ({templates.length})
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {templates.map((tpl) => {
          const def = SCORING_TEMPLATES[tpl];
          const custom = !!formDisplayNames[tpl]?.trim();
          const targetCodes = defaultTargetsFor(tpl);
          return (
            <Card
              key={tpl}
              className="flex cursor-pointer flex-col p-4 transition hover:border-[var(--primary)] hover:shadow-sm"
              onClick={() => setPreviewId(tpl)}
            >
              <div className="mb-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold">{labelOf(tpl)}</div>
                  <div className="text-xs text-[var(--text-muted)]">{tpl}</div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    title="Sửa tên form"
                    className="rounded p-1 text-[var(--text-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
                    onClick={(e) => openRename(e, tpl)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <Badge color={def.implemented ? 'gold' : 'gray'}>
                    {def.implemented ? 'Hỗ trợ' : 'Chưa hỗ trợ'}
                  </Badge>
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                {custom ? <Badge color="blue" className="text-[10px]">đã đổi tên</Badge> : null}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {targetCodes.map((t) => (
                  <Badge key={t.id} color="blue" className="text-[10px]">
                    {displayNameForTarget(t, targetDisplayNames)}
                  </Badge>
                ))}
              </div>
              <p className="mt-2 text-xs text-[var(--text-faint)]">Bia mặc định</p>
            </Card>
          );
        })}
      </div>

      <Modal
        open={!!renameTarget}
        onClose={() => setRenameId(null)}
        title="Sửa tên form điểm"
      >
        {renameTarget ? (
          <div className="space-y-3">
            <p className="text-xs text-[var(--text-muted)]">
              Mã template giữ nguyên: <span className="font-mono">{renameTarget.id}</span>
              {' · '}mặc định: {SCORING_TEMPLATES[renameTarget.id].label}
            </p>
            <Input
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              maxLength={120}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') void saveRename();
              }}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setRenameId(null)}>Hủy</Button>
              <Button
                type="button"
                variant="ghost"
                onClick={async () => {
                  try {
                    await ipc('selectionForms:clearDisplayName', renameTarget.id);
                    invalidateEntityDomain(qc, 'selectionForms');
                    setRenameId(null);
                  } catch (err) {
                    alert(err instanceof Error ? err.message : 'Không khôi phục được');
                  }
                }}
              >
                Về mặc định
              </Button>
              <Button type="button" onClick={() => void saveRename()}>Lưu</Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {previewId ? <FormPreviewModal templateId={previewId} onClose={() => setPreviewId(null)} /> : null}
    </div>
  );
}

function FormPreviewModal({ templateId, onClose }: { templateId: ScoringTemplateId; onClose: () => void }) {
  const def = SCORING_TEMPLATES[templateId];
  const emptyPayload = useMemo(() => def.emptyPayload('{}'), [def]);
  return (
    <Modal open onClose={onClose} title={`Xem trước form — ${def.label}`} wide xl2>
      <div className="overflow-x-auto">
        {def.implemented ? (
          <SelectionScoreForm
            templateId={templateId}
            configJson="{}"
            payload={emptyPayload}
            onChange={() => {}}
            readOnly
            livePreview
          />
        ) : (
          <EmptyState title={`Form ${templateId} chưa hỗ trợ`} hint="Liên hệ quản trị." />
        )}
      </div>
      <div className="mt-4 flex justify-end">
        <Button variant="ghost" onClick={onClose}>Đóng</Button>
      </div>
    </Modal>
  );
}
