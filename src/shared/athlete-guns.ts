import {
  GUN_FIELD_KEYS,
  GUN_FIELD_LABELS,
  type GunFieldKey,
  type GunFieldValues,
} from './gun-field-suggestions';

export type { GunFieldKey };
export { GUN_FIELD_LABELS };

export interface AthleteGunValues extends GunFieldValues {
  note?: string | null;
}

export interface AthleteGunRow extends Required<Record<GunFieldKey, string | null>> {
  id: number;
  athlete_id: number;
  note: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export type AthleteGunDraft = Record<GunFieldKey, string> & {
  id: number | null;
  note: string;
};

export function emptyAthleteGunDraft(): AthleteGunDraft {
  return {
    id: null,
    gun_kind: '',
    gun_serial: '',
    gun_caliber: '',
    gun_model: '',
    gun_manufacturer: '',
    gun_origin: '',
    note: '',
  };
}

export function athleteGunDraftFromRow(row: AthleteGunRow): AthleteGunDraft {
  const draft = emptyAthleteGunDraft();
  draft.id = row.id;
  for (const key of GUN_FIELD_KEYS) {
    draft[key] = row[key] != null && String(row[key]).trim() ? String(row[key]).trim() : '';
  }
  draft.note = row.note?.trim() ?? '';
  return draft;
}

export function athleteGunHasAnyField(row: AthleteGunValues): boolean {
  return GUN_FIELD_KEYS.some((k) => {
    const v = row[k];
    return v != null && String(v).trim().length > 0;
  }) || (row.note != null && String(row.note).trim().length > 0);
}

export function formatAthleteGunTitle(row: AthleteGunValues): string {
  const parts = [
    row.gun_kind,
    row.gun_serial ? `Số ${row.gun_serial}` : null,
    row.gun_model,
  ].filter((v) => v != null && String(v).trim());
  if (parts.length) return parts.join(' · ');
  return 'Súng';
}

export function formatAthleteGunMeta(row: AthleteGunValues): string {
  const parts = [
    row.gun_kind,
    row.gun_serial ? `Số ${row.gun_serial}` : null,
    row.gun_caliber,
    row.gun_model,
    row.gun_manufacturer,
    row.gun_origin,
  ].filter((v) => v != null && String(v).trim());
  return parts.join(' · ');
}

export function athleteGunPayload(draft: AthleteGunDraft): AthleteGunValues {
  const payload = {} as AthleteGunValues;
  for (const key of GUN_FIELD_KEYS) {
    const trimmed = draft[key]?.trim() ?? '';
    payload[key] = trimmed || null;
  }
  payload.note = draft.note.trim() || null;
  return payload;
}

export function isAthleteGunDraftEmpty(draft: AthleteGunDraft): boolean {
  return !athleteGunHasAnyField(draft);
}
