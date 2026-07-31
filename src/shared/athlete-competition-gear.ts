export const ATHLETE_GEAR_GROUPS = [
  {
    title: 'Trang phục Thi đấu Chuyên dụng',
    fields: [
      { key: 'gear_uniform_rifle', label: 'Bộ quần áo súng trường chuyên dụng' },
      { key: 'gear_shoes_shooting', label: 'Giày bắn súng chuyên dụng' },
      { key: 'gear_gloves_rifle', label: 'Găng tay bắn súng trường' },
      { key: 'gear_belt_competition', label: 'Thắt lưng thi đấu' },
    ],
  },
  {
    title: 'Phụ kiện Hỗ trợ và Bảo vệ',
    fields: [
      { key: 'gear_glasses_shooting', label: 'Kính bắn súng chuyên dụng' },
      { key: 'gear_blinder', label: 'Tấm che mắt ngắm' },
      { key: 'gear_ear_protection', label: 'Tai nghe chống ồn' },
    ],
  },
] as const;

export type AthleteGearFieldKey = typeof ATHLETE_GEAR_GROUPS[number]['fields'][number]['key'];

export const ATHLETE_GEAR_FIELD_KEYS: AthleteGearFieldKey[] = ATHLETE_GEAR_GROUPS.flatMap(
  (g) => g.fields.map((f) => f.key),
);

export type AthleteGearValues = Record<AthleteGearFieldKey, string | null | undefined>;

export function emptyAthleteGear(): Record<AthleteGearFieldKey, string> {
  return Object.fromEntries(ATHLETE_GEAR_FIELD_KEYS.map((k) => [k, ''])) as Record<AthleteGearFieldKey, string>;
}

export function athleteGearFromRow(row: AthleteGearValues): Record<AthleteGearFieldKey, string> {
  const out = emptyAthleteGear();
  for (const key of ATHLETE_GEAR_FIELD_KEYS) {
    const v = row[key];
    out[key] = v != null && String(v).trim() ? String(v).trim() : '';
  }
  return out;
}

export function hasAnyAthleteGear(row: AthleteGearValues): boolean {
  return ATHLETE_GEAR_FIELD_KEYS.some((k) => {
    const v = row[k];
    return v != null && String(v).trim().length > 0;
  });
}

export function athleteGearPayload(form: Record<AthleteGearFieldKey, string>): Record<AthleteGearFieldKey, string | null> {
  const payload = {} as Record<AthleteGearFieldKey, string | null>;
  for (const key of ATHLETE_GEAR_FIELD_KEYS) {
    const trimmed = form[key]?.trim() ?? '';
    payload[key] = trimmed || null;
  }
  return payload;
}
