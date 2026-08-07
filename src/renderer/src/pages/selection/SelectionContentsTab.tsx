// Nội dung bắn — quản lý APM/SPP/STP/RFP trong giải đã chọn.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Crosshair, Trash2 } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { useAppDialog } from '@/lib/app-dialog';
import { TEMPLATE_IDS, getTemplate, SCORING_TEMPLATES } from '@shared/selection-scoring/registry';
import { DEFAULT_APM_CONFIG } from '@shared/selection-scoring/templates/apm';
import { DEFAULT_SPP_CONFIG } from '@shared/selection-scoring/templates/spp';
import { DEFAULT_STP_CONFIG } from '@shared/selection-scoring/templates/stp';
import { DEFAULT_RFP_CONFIG } from '@shared/selection-scoring/templates/rfp';
import { SIMULATED_TARGETS } from '@shared/selection-scoring/simulated-targets';
import {
  DEFAULT_TARGET_ASSIGNMENTS,
  SIM_TARGETS_CONFIG_KEY,
} from '@shared/selection-target-assignments';
import { TARGET_PICKER_LABEL, targetKeysForTemplate } from '@/lib/selection-target-keys';
import { genderDisplay } from '@/lib/gender';
import { buildSelectionSearch, useSelectionNav } from './selection-context';
import {
  Badge, Button, Card, EmptyState, Input, Label, Modal, Select, Spinner, cn,
} from '@/components/ui';

interface ContentRow {
  id: number;
  competition_id: number;
  name: string;
  code: string | null;
  scoring_template: string;
  config_json: string;
  is_active: number;
  exam_count: number;
}

export function SelectionContentsTab({ embedded }: { embedded?: boolean } = {}) {
  const nav = useSelectionNav();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { confirm, alert } = useAppDialog();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [template, setTemplate] = useState('APM');
  const [target, setTarget] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const targetKeys = targetKeysForTemplate(template);

  const templates = TEMPLATE_IDS.filter((id) => SCORING_TEMPLATES[id].implemented);

  const defaultConfigJson = (templateId: string, displayName: string) => {
    const simTargets = targetKeysForTemplate(templateId).reduce<Record<string, string>>(
      (acc, key) => {
        acc[key] = target[key];
        return acc;
      },
      {},
    );
    const withTargets = { [SIM_TARGETS_CONFIG_KEY]: simTargets };
    switch (templateId) {
      case 'APM': return JSON.stringify({ ...DEFAULT_APM_CONFIG, ...withTargets, display_name: displayName });
      case 'SPP': return JSON.stringify({ ...DEFAULT_SPP_CONFIG, ...withTargets, display_name: displayName });
      case 'STP': return JSON.stringify({ ...DEFAULT_STP_CONFIG, ...withTargets, display_name: displayName });
      case 'RFP': return JSON.stringify({ ...DEFAULT_RFP_CONFIG, ...withTargets, display_name: displayName });
      default: return '{}';
    }
  };

  const { data: contents, isLoading } = useQuery({
    queryKey: ['selectionContents', 'listByCompetition', nav.competitionId],
    queryFn: () => ipc<ContentRow[]>('selectionContents:listByCompetition', nav.competitionId!),
    enabled: !!nav.competitionId,
  });

  const pickContent = (c: ContentRow) => {
    nav.setContent(c.id);
    if (!embedded) {
      navigate(`/selection/setup${buildSelectionSearch({
        gender: nav.gender,
        year: nav.year,
        seasonId: nav.seasonId,
        competitionId: nav.competitionId,
        contentId: c.id,
        view: 'form',
      })}`);
    }
  };

  const createContent = async () => {
    if (!nav.competitionId || !name.trim()) return;
    if (!getTemplate(template)) return;
    setSaving(true);
    setErr(null);
    try {
      const row = await ipc<ContentRow>('selectionContents:create', {
        competition_id: nav.competitionId,
        name: name.trim(),
        scoring_template: template,
        config_json: defaultConfigJson(template, name.trim()),
        is_active: 1,
      });
      await qc.invalidateQueries({ queryKey: ['selectionNav', 'getTree'] });
      await qc.invalidateQueries({ queryKey: ['selectionContents'] });
      await qc.invalidateQueries({ queryKey: ['selectionCompetitions'] });
      setOpen(false);
      setName('');
      pickContent(row);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Lỗi tạo nội dung');
    } finally {
      setSaving(false);
    }
  };

  const deleteContent = async (c: ContentRow) => {
    const parts = [`Xóa nội dung "${c.name}" (${c.scoring_template})?`];
    if (c.exam_count > 0) {
      parts.push(`• ${c.exam_count} phiên chấm sẽ bị xóa theo.`);
    }

    if (!(await confirm({
      message: parts.join('\n'),
      danger: true,
      confirmLabel: 'Xóa',
    }))) return;

    try {
      await ipc('selectionContents:delete', c.id);
      if (nav.contentId === c.id) nav.setContent(null);
      await qc.invalidateQueries({ queryKey: ['selectionNav', 'getTree'] });
      await qc.invalidateQueries({ queryKey: ['selectionContents'] });
      await qc.invalidateQueries({ queryKey: ['selectionCompetitions'] });
      await qc.invalidateQueries({ queryKey: ['selectionExams'] });
    } catch (e) {
      await alert(e instanceof Error ? e.message : 'Không xóa được nội dung');
    }
  };

  if (!nav.competitionId) {
    if (embedded) return null;
    return (
      <EmptyState title="Chưa chọn giải" />
    );
  }

  if (isLoading) return <Spinner />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <Badge color="blue">Nội dung</Badge>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {nav.gender ? genderDisplay(nav.gender) : ''}{nav.year ? ` · ${nav.year}` : ''} — quản lý nội dung bắn
          </p>
        </div>
        <Button onClick={() => { setOpen(true); setErr(null); }}>
          <Plus size={16} /> Thêm nội dung
        </Button>
      </div>

      {!contents?.length ? (
        <EmptyState title="Chưa có nội dung" hint="Thêm APM, SPP, STP hoặc RFP cho giải này." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {contents.map((c) => (
            <Card
              key={c.id}
              className={cn(
                'p-4 transition',
                !embedded && 'cursor-pointer hover:border-[var(--primary)] hover:shadow-sm',
                nav.contentId === c.id && 'border-[var(--primary)] ring-1 ring-[var(--primary)]/30',
              )}
              onClick={!embedded ? () => pickContent(c) : undefined}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Crosshair size={16} className="shrink-0 text-[var(--primary)]" />
                      <h3 className="truncate font-semibold">{c.name}</h3>
                    </div>
                    <Badge color="gray">{c.scoring_template}</Badge>
                  </div>
                  {c.code && <p className="mt-1 text-xs text-[var(--text-muted)]">{c.code}</p>}
                  {c.exam_count > 0 && (
                    <p className="mt-1 text-xs text-[var(--text-muted)]">{c.exam_count} phiên chấm</p>
                  )}
                </div>
                <button
                  type="button"
                  className="shrink-0 rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ring-red)]"
                  title="Xóa nội dung"
                  onClick={(e) => {
                    e.stopPropagation();
                    void deleteContent(c);
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Thêm nội dung bắn">
        <div className="space-y-3">
          {err && <p className="text-sm text-red-500">{err}</p>}
          <div>
            <Label>Tên hiển thị</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: 10m Air Pistol" />
          </div>
          <div>
            <Label>Template chấm điểm</Label>
            <Select
              value={template}
              onChange={(e) => {
                const next = e.target.value;
                setTemplate(next);
                setTarget({});
              }}
            >
              {templates.map((id) => (
                <option key={id} value={id}>{id} — {SCORING_TEMPLATES[id].label}</option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Bia giả lập</Label>
            <div className="space-y-2">
              {targetKeys.map((key) => (
                <div key={key}>
                  {targetKeys.length > 1 && (
                    <p className="mb-1 text-xs text-[var(--text-muted)]">{TARGET_PICKER_LABEL[key]}</p>
                  )}
                  <Select
                    value={target[key] ?? DEFAULT_TARGET_ASSIGNMENTS[key]}
                    onChange={(e) => setTarget((t) => ({ ...t, [key]: e.target.value }))}
                  >
                    {SIMULATED_TARGETS.map((t) => (
                      <option key={t.id} value={t.id}>{t.nameVi}</option>
                    ))}
                  </Select>
                </div>
              ))}
            </div>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Chọn bia sẽ gán riêng cho nội dung này khi tạo. Có thể đổi sau trong Form điểm.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Hủy</Button>
            <Button onClick={createContent} disabled={saving || !name.trim()}>{saving ? 'Đang lưu…' : 'Tạo'}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
