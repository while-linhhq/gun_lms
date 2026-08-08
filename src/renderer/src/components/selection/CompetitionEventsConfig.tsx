// Configure competition events (pass threshold, time limits, etc.).
import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidateEntityDomain } from '@/lib/query-invalidation';
import { Settings2 } from 'lucide-react';
import { ipc } from '@/lib/ipc';
import { genderDisplay } from '@/lib/gender';
import { getTemplate } from '@shared/selection-scoring/registry';
import { parseApmConfig, DEFAULT_APM_CONFIG } from '@shared/selection-scoring/templates/apm';
import { parseSppConfig, DEFAULT_SPP_CONFIG } from '@shared/selection-scoring/templates/spp';
import { parseStpConfig, DEFAULT_STP_CONFIG } from '@shared/selection-scoring/templates/stp';
import { parseRfpConfig, DEFAULT_RFP_CONFIG } from '@shared/selection-scoring/templates/rfp';
import { Button, Input, Modal, Select, Spinner, Badge } from '@/components/ui';

interface CompetitionEventRow {
  id: number;
  name: string;
  gender: string;
  scoring_template: string;
  config_json: string;
  is_active: number;
  code: string | null;
}

export function CompetitionEventsConfig() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const { data: events, isLoading } = useQuery({
    queryKey: ['competitionEvents', 'list'],
    queryFn: () => ipc<CompetitionEventRow[]>('competitionEvents:list'),
  });

  const editing = events?.find((e) => e.id === editId) ?? null;

  const openEdit = (ev: CompetitionEventRow) => {
    setEditId(ev.id);
    setOpen(true);
  };

  const save = async (form: Record<string, string | number | boolean>) => {
    if (!editId || !editing) return;
    setSaving(true);
    try {
      let config: Record<string, unknown>;
      switch (editing.scoring_template) {
        case 'APM': {
          const cur = parseApmConfig(editing.config_json);
          config = {
            ...cur,
            pass_threshold: Number(form.pass_threshold) || cur.pass_threshold,
            time_limit_seconds: Number(form.time_limit_seconds) || cur.time_limit_seconds,
            display_name: String(form.display_name || cur.display_name),
          };
          break;
        }
        case 'SPP': {
          const cur = parseSppConfig(editing.config_json);
          config = {
            ...cur,
            pass_threshold: Number(form.pass_threshold) || cur.pass_threshold,
            max_series_score: Number(form.max_series_score) || cur.max_series_score,
            display_name: String(form.display_name || cur.display_name),
          };
          break;
        }
        case 'STP': {
          const cur = parseStpConfig(editing.config_json);
          config = {
            ...cur,
            pass_threshold: Number(form.pass_threshold) || cur.pass_threshold,
            max_series_score: Number(form.max_series_score) || cur.max_series_score,
            display_name: String(form.display_name || cur.display_name),
          };
          break;
        }
        case 'RFP': {
          const cur = parseRfpConfig(editing.config_json);
          config = {
            ...cur,
            pass_threshold: Number(form.pass_threshold) || cur.pass_threshold,
            display_name: String(form.display_name || cur.display_name),
          };
          break;
        }
        default:
          config = JSON.parse(editing.config_json);
      }

      await ipc('competitionEvents:update', editId, {
        config_json: JSON.stringify(config),
        is_active: form.is_active ? 1 : 0,
      });
      invalidateEntityDomain(qc, 'competitionEvents');
      setOpen(false);
      setEditId(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button variant="ghost" onClick={() => { setEditId(null); setOpen(true); }}>
        <Settings2 size={16} /> Cấu hình nội dung thi
      </Button>

      <Modal
        open={open}
        onClose={() => { setOpen(false); setEditId(null); }}
        title={editId ? 'Sửa nội dung thi' : 'Nội dung thi tuyển'}
        wide
      >
        {isLoading ? (
          <Spinner />
        ) : editId && editing ? (
          <EventConfigForm
            event={editing}
            saving={saving}
            onCancel={() => { setOpen(false); setEditId(null); }}
            onSave={save}
          />
        ) : (
          <div className="max-h-[60vh] space-y-2 overflow-y-auto">
            <p className="mb-3 text-sm text-[var(--text-muted)]">
              Chọn nội dung để chỉnh ngưỡng đạt, thời gian và tùy chọn hiển thị. Cấu trúc form do hệ thống quản lý.
            </p>
            {events?.map((ev) => {
              const tpl = getTemplate(ev.scoring_template);
              const cfg = ev.config_json ? JSON.parse(ev.config_json) : {};
              return (
                <button
                  key={ev.id}
                  type="button"
                  className="flex w-full items-center justify-between rounded-lg border border-[var(--border)] px-4 py-3 text-left transition hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)]"
                  onClick={() => openEdit(ev)}
                >
                  <div>
                    <div className="font-medium">{ev.name}</div>
                    <div className="text-xs text-[var(--text-muted)]">
                      {genderDisplay(ev.gender)} · Form {ev.scoring_template}
                      · Ngưỡng {cfg.pass_threshold ?? '—'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {!ev.is_active && <Badge color="gray">Tắt</Badge>}
                    {tpl?.implemented && <Badge color="green">Sẵn sàng</Badge>}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </Modal>
    </>
  );
}

function EventConfigForm({
  event,
  saving,
  onCancel,
  onSave,
}: {
  event: CompetitionEventRow;
  saving: boolean;
  onCancel: () => void;
  onSave: (form: Record<string, string | number | boolean>) => void;
}) {
  const tpl = event.scoring_template;
  const parsed =
    tpl === 'APM' ? parseApmConfig(event.config_json)
    : tpl === 'SPP' ? parseSppConfig(event.config_json)
    : tpl === 'STP' ? parseStpConfig(event.config_json)
    : tpl === 'RFP' ? parseRfpConfig(event.config_json)
    : DEFAULT_APM_CONFIG;

  const [passThreshold, setPassThreshold] = useState(String((parsed as { pass_threshold: number }).pass_threshold));
  const [timeLimitMin, setTimeLimitMin] = useState(
    tpl === 'APM' ? String(Math.round((parsed as ReturnType<typeof parseApmConfig>).time_limit_seconds / 60)) : '75',
  );
  const [maxSeries, setMaxSeries] = useState(
    String((parsed as { max_series_score?: number }).max_series_score ?? 50),
  );
  const [displayName, setDisplayName] = useState(String((parsed as { display_name?: string }).display_name ?? event.name));
  const [isActive, setIsActive] = useState(event.is_active === 1);

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-semibold">{event.name}</h3>
        <p className="text-xs text-[var(--text-muted)]">
          {genderDisplay(event.gender)} · Template {event.scoring_template}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Tên hiển thị">
          <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        </Field>
        <Field label="Ngưỡng đạt (điểm)">
          <Input type="number" value={passThreshold} onChange={(e) => setPassThreshold(e.target.value)} />
        </Field>
        {tpl === 'APM' && (
          <Field label="Thời gian tối đa (phút)">
            <Input type="number" value={timeLimitMin} onChange={(e) => setTimeLimitMin(e.target.value)} />
          </Field>
        )}
        {(tpl === 'SPP' || tpl === 'STP') && (
          <Field label="Điểm tối đa / loạt">
            <Input type="number" value={maxSeries} onChange={(e) => setMaxSeries(e.target.value)} />
          </Field>
        )}
        <Field label="Trạng thái">
          <Select value={isActive ? '1' : '0'} onChange={(e) => setIsActive(e.target.value === '1')}>
            <option value="1">Đang dùng</option>
            <option value="0">Tắt</option>
          </Select>
        </Field>
      </div>

      <p className="text-xs text-[var(--text-muted)]">
        Mặc định: APM {DEFAULT_APM_CONFIG.pass_threshold}đ / {DEFAULT_APM_CONFIG.time_limit_seconds / 60} phút ·
        SPP/STP/RFP ngưỡng {DEFAULT_SPP_CONFIG.pass_threshold}đ.
      </p>

      <div className="flex justify-end gap-2">
        <Button onClick={onCancel}>Hủy</Button>
        <Button
          variant="primary"
          disabled={saving}
          onClick={() => onSave({
            pass_threshold: Number(passThreshold),
            time_limit_seconds: Number(timeLimitMin) * 60,
            max_series_score: Number(maxSeries),
            display_name: displayName,
            is_active: isActive,
          })}
        >
          {saving ? 'Đang lưu...' : 'Lưu cấu hình'}
        </Button>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">{label}</span>
      {children}
    </div>
  );
}
