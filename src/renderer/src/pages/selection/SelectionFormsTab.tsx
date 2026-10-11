// Form điểm — preview form ngang APM/SPP/STP/RFP + cấu hình ngưỡng + gán bia.
import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Settings2, ChevronRight } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { invalidateEntityDomain } from '@/lib/query-invalidation';
import { getTemplate } from '@shared/selection-scoring/registry';
import {
  DEFAULT_TARGET_ASSIGNMENTS,
  parseContentTargetOverrides,
  SIM_TARGETS_CONFIG_KEY,
  targetsForPicker,
  type TargetAssignmentKey,
  type TargetAssignmentMap,
  type TargetDisplayNameMap,
} from '@shared/selection-target-assignments';
import { parseApmConfig, DEFAULT_APM_CONFIG } from '@shared/selection-scoring/templates/apm';
import { parseSppConfig, DEFAULT_SPP_CONFIG } from '@shared/selection-scoring/templates/spp';
import { parseStpConfig, DEFAULT_STP_CONFIG } from '@shared/selection-scoring/templates/stp';
import { parseRfpConfig, DEFAULT_RFP_CONFIG } from '@shared/selection-scoring/templates/rfp';
import {
  SelectionScoreForm,
  normalizePayloadForTemplate,
} from '@/components/selection/SelectionScoreForm';
import { buildSelectionSearch, useSelectionNav } from './selection-context';
import {
  Badge, Button, Card, EmptyState, Input, Modal, Select, Spinner,
} from '@/components/ui';
import { TARGET_PICKER_LABEL, targetKeysForTemplate } from '@/lib/selection-target-keys';

interface ContentContext {
  id: number;
  name: string;
  scoring_template: string;
  config_json: string;
  is_active: number;
  competition_name: string;
  gender: string;
  year: number;
}

export function SelectionFormsTab({
  embedded,
  configOpen: configOpenProp,
  onConfigOpenChange,
  onGoScoring,
}: {
  embedded?: boolean;
  configOpen?: boolean;
  onConfigOpenChange?: (open: boolean) => void;
  onGoScoring?: () => void;
} = {}) {
  const nav = useSelectionNav();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [configOpenLocal, setConfigOpenLocal] = useState(false);
  const configOpen = configOpenProp ?? configOpenLocal;
  const setConfigOpen = onConfigOpenChange ?? setConfigOpenLocal;
  const [saving, setSaving] = useState(false);

  const { data: content, isLoading } = useQuery({
    queryKey: ['selectionContents', 'getWithContext', nav.contentId],
    queryFn: () => ipc<ContentContext | null>('selectionContents:getWithContext', nav.contentId!),
    enabled: !!nav.contentId,
  });

  const { data: globalAssignments } = useQuery({
    queryKey: ['selectionTargets', 'get'],
    queryFn: () => ipc<{
      assignments: TargetAssignmentMap;
      displayNames: TargetDisplayNameMap;
      hiddenIds: string[];
    }>('selectionTargets:get'),
    staleTime: 30_000,
  });

  const tpl = content ? getTemplate(content.scoring_template) : null;

  const previewPayload = useMemo(() => {
    if (!content || !tpl) return null;
    const empty = tpl.emptyPayload(content.config_json);
    return normalizePayloadForTemplate(content.scoring_template, empty, content.config_json);
  }, [content, tpl]);

  const saveConfig = async (form: Record<string, string | number | boolean>) => {
    if (!content) return;
    setSaving(true);
    try {
      const simTargets = parseContentTargetOverrides(content.config_json);
      let config: Record<string, unknown>;
      switch (content.scoring_template) {
        case 'APM': {
          const cur = parseApmConfig(content.config_json);
          config = {
            ...cur,
            [SIM_TARGETS_CONFIG_KEY]: simTargets,
            pass_threshold: Number(form.pass_threshold) || cur.pass_threshold,
            time_limit_seconds: Number(form.time_limit_seconds) || cur.time_limit_seconds,
            display_name: String(form.display_name || cur.display_name),
          };
          break;
        }
        case 'SPP': {
          const cur = parseSppConfig(content.config_json);
          config = {
            ...cur,
            [SIM_TARGETS_CONFIG_KEY]: simTargets,
            pass_threshold: Number(form.pass_threshold) || cur.pass_threshold,
            max_series_score: Number(form.max_series_score) || cur.max_series_score,
            display_name: String(form.display_name || cur.display_name),
          };
          break;
        }
        case 'STP': {
          const cur = parseStpConfig(content.config_json);
          config = {
            ...cur,
            [SIM_TARGETS_CONFIG_KEY]: simTargets,
            pass_threshold: Number(form.pass_threshold) || cur.pass_threshold,
            max_series_score: Number(form.max_series_score) || cur.max_series_score,
            display_name: String(form.display_name || cur.display_name),
          };
          break;
        }
        case 'RFP': {
          const cur = parseRfpConfig(content.config_json);
          config = {
            ...cur,
            [SIM_TARGETS_CONFIG_KEY]: simTargets,
            pass_threshold: Number(form.pass_threshold) || cur.pass_threshold,
            display_name: String(form.display_name || cur.display_name),
          };
          break;
        }
        case 'PAIR': {
          const cur = parseRfpConfig(content.config_json);
          config = {
            ...cur,
            [SIM_TARGETS_CONFIG_KEY]: simTargets,
            pass_threshold: Number(form.pass_threshold) || cur.pass_threshold,
            max_grand_total: Number(form.max_grand_total) || cur.max_grand_total,
            display_name: String(form.display_name || cur.display_name),
          };
          break;
        }
        default:
          config = JSON.parse(content.config_json || '{}');
      }
      await ipc('selectionContents:update', content.id, {
        config_json: JSON.stringify(config),
        is_active: form.is_active === '1' || form.is_active === true ? 1 : 0,
      });
      await invalidateEntityDomain(qc, 'selectionContents');
      setConfigOpen(false);
    } finally {
      setSaving(false);
    }
  };

  if (!nav.contentId) {
    if (embedded) return null;
    return (
      <EmptyState title="Chưa chọn nội dung" />
    );
  }

  if (isLoading) return <Spinner />;
  if (!content) return <p className="text-[var(--text-muted)]">Không tìm thấy nội dung.</p>;

  const ctxSearch = buildSelectionSearch({
    gender: nav.gender,
    year: nav.year,
    seasonId: nav.seasonId,
    competitionId: nav.competitionId,
    contentId: nav.contentId,
    view: 'scoring',
  });

  const goScoring = () => {
    if (onGoScoring) {
      onGoScoring();
      return;
    }
    if (embedded) nav.setView('scoring');
    else navigate(`/selection/setup${ctxSearch}`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Badge color="green">Form điểm</Badge>
          <h2 className="mt-1 text-lg font-semibold">{content.name}</h2>
          <p className="text-sm text-[var(--text-muted)]">
            {content.competition_name} · {tpl?.label ?? content.scoring_template}
            {content.is_active ? '' : ' · Đang tắt'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => setConfigOpen(true)}>
            <Settings2 size={16} /> Cấu hình ngưỡng
          </Button>
          <Button onClick={goScoring}>
            Chấm điểm <ChevronRight size={16} />
          </Button>
        </div>
      </div>

      <ContentTargetPicker
        content={content}
        globalAssignments={globalAssignments?.assignments}
        displayNames={globalAssignments?.displayNames}
        hiddenIds={globalAssignments?.hiddenIds}
        onChanged={() => invalidateEntityDomain(qc, 'selectionContents')}
      />

      <Card className="overflow-x-auto p-4">
        <p className="mb-3 text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
          Xem trước biểu mẫu (mẫu trống)
        </p>
        {previewPayload != null && tpl?.implemented ? (
          <div className="pointer-events-none select-none opacity-95">
            <SelectionScoreForm
              templateId={content.scoring_template}
              configJson={content.config_json}
              payload={previewPayload}
              onChange={() => {}}
              livePreview
              contentId={content.id}
            />
          </div>
        ) : (
          <EmptyState title={`Form ${content.scoring_template} chưa hỗ trợ`} hint="Liên hệ quản trị." />
        )}
      </Card>

      <Modal open={configOpen} onClose={() => setConfigOpen(false)} title={`Cấu hình — ${content.name}`}>
        <ConfigForm content={content} saving={saving} onSave={saveConfig} onClose={() => setConfigOpen(false)} />
      </Modal>
    </div>
  );
}

function ConfigForm({
  content,
  saving,
  onSave,
  onClose,
}: {
  content: ContentContext;
  saving: boolean;
  onSave: (f: Record<string, string | number | boolean>) => void;
  onClose: () => void;
}) {
  const cfg = parseConfig(content);
  const [form, setForm] = useState<Record<string, string | number | boolean>>({
    display_name: String(cfg.display_name ?? content.name),
    pass_threshold: Number(cfg.pass_threshold ?? 0),
    time_limit_seconds: Number(cfg.time_limit_seconds ?? DEFAULT_APM_CONFIG.time_limit_seconds),
    max_series_score: Number(cfg.max_series_score ?? 25),
    is_active: content.is_active ? '1' : '0',
  });

  const fields: ReactNode[] = [
    <Field key="display_name" label="Tên hiển thị">
      <Input value={String(form.display_name)} onChange={(e) => setForm((f) => ({ ...f, display_name: e.target.value }))} />
    </Field>,
    <Field key="pass_threshold" label="Ngưỡng đạt">
      <Input type="number" value={String(form.pass_threshold)} onChange={(e) => setForm((f) => ({ ...f, pass_threshold: Number(e.target.value) }))} />
    </Field>,
  ];

  if (content.scoring_template === 'APM') {
    fields.push(
      <Field key="time" label="Thời gian (giây)">
        <Input type="number" value={String(form.time_limit_seconds)} onChange={(e) => setForm((f) => ({ ...f, time_limit_seconds: Number(e.target.value) }))} />
      </Field>,
    );
  }
  if (content.scoring_template === 'SPP' || content.scoring_template === 'STP') {
    fields.push(
      <Field key="max" label="Điểm tối đa/series">
        <Input type="number" value={String(form.max_series_score)} onChange={(e) => setForm((f) => ({ ...f, max_series_score: Number(e.target.value) }))} />
      </Field>,
    );
  }

  fields.push(
    <Field key="active" label="Trạng thái">
      <Select value={String(form.is_active)} onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.value }))}>
        <option value="1">Đang dùng</option>
        <option value="0">Tắt</option>
      </Select>
    </Field>,
  );

  return (
    <div className="space-y-3">
      {fields}
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="ghost" onClick={onClose}>Hủy</Button>
        <Button onClick={() => onSave(form)} disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu'}</Button>
      </div>
    </div>
  );
}

function ContentTargetPicker({
  content,
  globalAssignments,
  displayNames,
  hiddenIds,
  onChanged,
}: {
  content: ContentContext;
  globalAssignments?: TargetAssignmentMap;
  displayNames?: TargetDisplayNameMap;
  hiddenIds?: string[];
  onChanged: () => void | Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const overrides = useMemo(
    () => parseContentTargetOverrides(content.config_json),
    [content.config_json],
  );
  const keys = targetKeysForTemplate(content.scoring_template);
  const labelOf = (t: { id: string; nameVi: string }) => {
    const custom = displayNames?.[t.id]?.trim();
    return custom || t.nameVi;
  };

  const setTarget = async (key: TargetAssignmentKey, targetId: string) => {
    setSaving(true);
    try {
      await ipc('selectionContents:setTarget', content.id, key, targetId);
      // Must refresh selectionExams too — chấm điểm đọc config_json (sim_targets) từ getDetail.
      await onChanged();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Không lưu được gán bia');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-4">
      <h3 className="mb-1 text-sm font-semibold">Bia giả lập cho nội dung này</h3>
      <p className="mb-3 text-xs text-[var(--text-muted)]">
        Bia chọn ở đây dùng riêng cho nội dung này khi chấm, không ảnh hưởng nội dung khác.
        Để mặc định theo template chọn lại bia hiện tại.
      </p>
      <div className="space-y-2">
        {keys.map((key) => {
          const current = overrides[key] ?? globalAssignments?.[key] ?? DEFAULT_TARGET_ASSIGNMENTS[key];
          const isDefault = overrides[key] == null;
          const options = targetsForPicker(hiddenIds, current);
          return (
            <div key={key} className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">{TARGET_PICKER_LABEL[key]}</span>
                {isDefault ? (
                  <Badge color="gray" className="text-[10px]">mặc định</Badge>
                ) : (
                  <Badge color="blue" className="text-[10px]">riêng nội dung</Badge>
                )}
              </div>
              <Select
                value={current}
                disabled={saving}
                onChange={(e) => void setTarget(key, e.target.value)}
                className="max-w-[280px]"
              >
                {options.map((t) => (
                  <option key={t.id} value={t.id}>{labelOf(t)}</option>
                ))}
              </Select>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function parseConfig(content: ContentContext): Record<string, unknown> {
  switch (content.scoring_template) {
    case 'APM': return parseApmConfig(content.config_json) as unknown as Record<string, unknown>;
    case 'SPP': return parseSppConfig(content.config_json) as unknown as Record<string, unknown>;
    case 'STP': return parseStpConfig(content.config_json) as unknown as Record<string, unknown>;
    case 'RFP': return parseRfpConfig(content.config_json) as unknown as Record<string, unknown>;
    default:
      try { return JSON.parse(content.config_json || '{}'); } catch { return {}; }
  }
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-sm font-medium">{label}</label>
      {children}
    </div>
  );
}
