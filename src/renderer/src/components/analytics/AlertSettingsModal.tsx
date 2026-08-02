import { useEffect, useRef, useState } from 'react';
import { ipc } from '@/lib/ipc';
import type { AnalyticsAlertSettings, AnalyticsSkillGroup } from '@/lib/types';
import { Button, Input, Label, Modal } from '@/components/ui';

interface AlertSettingsModalProps {
  open: boolean;
  settings: AnalyticsAlertSettings[];
  onClose: () => void;
  onSaved: (settings: AnalyticsAlertSettings[]) => void;
}

type DraftSettings = AnalyticsAlertSettings;
type Field = keyof Pick<
  AnalyticsAlertSettings,
  'decline_streak_count' | 'below_group_median_percentage' | 'attendance_threshold_percentage'
>;

type FieldErrors = Partial<Record<Field, string>>;
type Errors = Partial<Record<AnalyticsSkillGroup, FieldErrors>>;

const GROUPS: Array<{ value: AnalyticsSkillGroup; label: string }> = [
  { value: 'group_1', label: 'Nhóm 1' },
  { value: 'group_2', label: 'Nhóm 2' },
  { value: 'group_3', label: 'Nhóm 3' },
  { value: 'unclassified', label: 'Chưa phân cấp' },
];

const DEFAULTS: Omit<AnalyticsAlertSettings, 'skill_group' | 'updated_at'> = {
  decline_streak_count: 3,
  below_group_median_percentage: 10,
  attendance_threshold_percentage: 80,
};

function draftFromSettings(settings: AnalyticsAlertSettings[]): DraftSettings[] {
  return GROUPS.map(({ value }) => ({
    skill_group: value,
    updated_at: settings.find((setting) => setting.skill_group === value)?.updated_at ?? '',
    decline_streak_count: settings.find((setting) => setting.skill_group === value)?.decline_streak_count ?? DEFAULTS.decline_streak_count,
    below_group_median_percentage: settings.find((setting) => setting.skill_group === value)?.below_group_median_percentage ?? DEFAULTS.below_group_median_percentage,
    attendance_threshold_percentage: settings.find((setting) => setting.skill_group === value)?.attendance_threshold_percentage ?? DEFAULTS.attendance_threshold_percentage,
  }));
}

function validate(draft: DraftSettings[]): Errors {
  const errors: Errors = {};
  for (const row of draft) {
    const rowErrors: FieldErrors = {};
    if (!Number.isInteger(row.decline_streak_count) || row.decline_streak_count < 2) {
      rowErrors.decline_streak_count = 'Số lượt sa sút phải là số nguyên từ 2 trở lên.';
    }
    for (const field of ['below_group_median_percentage', 'attendance_threshold_percentage'] as const) {
      const value = row[field];
      if (!Number.isFinite(value) || value < 0 || value > 100) {
        rowErrors[field] = 'Giá trị phải là số từ 0 đến 100.';
      }
    }
    if (Object.keys(rowErrors).length > 0) errors[row.skill_group] = rowErrors;
  }
  return errors;
}

function numberValue(value: number): number | string {
  return Number.isNaN(value) ? '' : value;
}

export function AlertSettingsModal({ open, settings, onClose, onSaved }: AlertSettingsModalProps) {
  const [draft, setDraft] = useState<DraftSettings[]>(() => draftFromSettings(settings));
  const [errors, setErrors] = useState<Errors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const settingsRef = useRef(settings);
  const wasOpenRef = useRef(false);
  settingsRef.current = settings;

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setDraft(draftFromSettings(settingsRef.current));
      setErrors({});
      setSaveError(null);
    }
    wasOpenRef.current = open;
  }, [open]);

  // Settings button stays disabled until four rows load; initialize only on open transition.
  // This prevents background query refetches from replacing active draft edits.

  const updateField = (group: AnalyticsSkillGroup, field: Field, value: string) => {
    const nextValue = value === '' ? Number.NaN : Number(value);
    setDraft((current) => current.map((row) => (
      row.skill_group === group ? { ...row, [field]: nextValue } : row
    )));
    setErrors((current) => ({
      ...current,
      [group]: { ...current[group], [field]: undefined },
    }));
    setSaveError(null);
  };

  const submit = async () => {
    const nextErrors = validate(draft);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const result = await ipc<AnalyticsAlertSettings[]>('analytics:alertSettings:update', {
        settings: draft.map(({ updated_at: _, ...input }) => input),
      });
      onSaved(result);
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Không thể lưu cấu hình cảnh báo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Cấu hình cảnh báo" wide>
      <div className="space-y-5">
        <p className="text-sm text-[var(--text-muted)]">
          Thiết lập ngưỡng cảnh báo riêng cho từng nhóm VĐV.
        </p>
        <div className="space-y-4">
          {GROUPS.map(({ value: group, label }) => {
            const row = draft.find((item) => item.skill_group === group) ?? draftFromSettings([]).find((item) => item.skill_group === group)!;
            const rowErrors = errors[group] ?? {};
            return (
              <div key={group} className="rounded-md border border-[var(--border)] p-3">
                <h3 className="mb-3 text-sm font-semibold text-[var(--text)]">{label}</h3>
                <div className="grid gap-3 md:grid-cols-3">
                  <div>
                    <Label htmlFor={`${group}-decline`}>Số lượt sa sút liên tiếp</Label>
                    <Input
                      id={`${group}-decline`}
                      type="number"
                      min={2}
                      step={1}
                      value={numberValue(row.decline_streak_count)}
                      onChange={(event) => updateField(group, 'decline_streak_count', event.target.value)}
                      aria-invalid={Boolean(rowErrors.decline_streak_count)}
                      aria-describedby={rowErrors.decline_streak_count ? `${group}-decline-error` : undefined}
                    />
                    {rowErrors.decline_streak_count && <p id={`${group}-decline-error`} className="mt-1 text-xs text-[var(--ring-red)]">{rowErrors.decline_streak_count}</p>}
                  </div>
                  <div>
                    <Label htmlFor={`${group}-median`}>Thấp hơn trung vị nhóm (%)</Label>
                    <Input
                      id={`${group}-median`}
                      type="number"
                      min={0}
                      max={100}
                      step={0.1}
                      value={numberValue(row.below_group_median_percentage)}
                      onChange={(event) => updateField(group, 'below_group_median_percentage', event.target.value)}
                      aria-invalid={Boolean(rowErrors.below_group_median_percentage)}
                      aria-describedby={rowErrors.below_group_median_percentage ? `${group}-median-error` : undefined}
                    />
                    {rowErrors.below_group_median_percentage && <p id={`${group}-median-error`} className="mt-1 text-xs text-[var(--ring-red)]">{rowErrors.below_group_median_percentage}</p>}
                  </div>
                  <div>
                    <Label htmlFor={`${group}-attendance`}>Ngưỡng chuyên cần (%)</Label>
                    <Input
                      id={`${group}-attendance`}
                      type="number"
                      min={0}
                      max={100}
                      step={0.1}
                      value={numberValue(row.attendance_threshold_percentage)}
                      onChange={(event) => updateField(group, 'attendance_threshold_percentage', event.target.value)}
                      aria-invalid={Boolean(rowErrors.attendance_threshold_percentage)}
                      aria-describedby={rowErrors.attendance_threshold_percentage ? `${group}-attendance-error` : undefined}
                    />
                    {rowErrors.attendance_threshold_percentage && <p id={`${group}-attendance-error`} className="mt-1 text-xs text-[var(--ring-red)]">{rowErrors.attendance_threshold_percentage}</p>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {saveError && <p role="alert" className="text-sm text-[var(--ring-red)]">{saveError}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={onClose} disabled={saving}>Hủy</Button>
          <Button variant="primary" onClick={() => void submit()} disabled={saving}>
            {saving ? 'Đang lưu…' : 'Lưu cấu hình'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
