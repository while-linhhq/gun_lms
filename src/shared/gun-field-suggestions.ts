import type { DbLike } from './handlers';

export const GUN_FIELD_KEYS = [
  'gun_kind',
  'gun_serial',
  'gun_caliber',
  'gun_model',
  'gun_manufacturer',
  'gun_origin',
] as const;

export type GunFieldKey = typeof GUN_FIELD_KEYS[number];

export const GUN_FIELD_LABELS: Record<GunFieldKey, string> = {
  gun_kind: 'Loại súng',
  gun_serial: 'Số súng',
  gun_caliber: 'Cỡ nòng',
  gun_model: 'Model',
  gun_manufacturer: 'Hãng sản xuất',
  gun_origin: 'Xuất xứ',
};

export const DEFAULT_GUN_FIELD_SUGGESTIONS: Record<GunFieldKey, string[]> = {
  gun_kind: [
    'Súng trường hơi',
    'Súng trường khí nén',
    'Súng ngắn hơi',
    'Súng ngắn khí nén',
    'Súng trường tiêu chuẩn',
  ],
  gun_serial: [],
  gun_caliber: ['4.5mm', '5.6mm', '.22 LR'],
  gun_model: ['800X', '9015', 'HP400', 'CM2002', 'G2'],
  gun_manufacturer: [
    'Feinwerkbau',
    'Anschütz',
    'Morini',
    'Pardini',
    'Steyr',
    'Walther',
    'Hammerli',
  ],
  gun_origin: ['Đức', 'Ý', 'Thụy Sĩ', 'Áo', 'Mỹ', 'Trung Quốc', 'Việt Nam'],
};

export type GunFieldValues = Partial<Record<GunFieldKey, string | null | undefined>>;

function normalizeValue(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function seedDefaultGunFieldSuggestions(db: DbLike) {
  const insert = db.prepare(`
    INSERT OR IGNORE INTO gun_field_suggestions (field_key, value)
    VALUES (?, ?)
  `);
  for (const key of GUN_FIELD_KEYS) {
    for (const value of DEFAULT_GUN_FIELD_SUGGESTIONS[key]) {
      insert.run(key, value);
    }
  }
}

export function backfillGunFieldSuggestionsFromResources(db: DbLike) {
  const insert = db.prepare(`
    INSERT OR IGNORE INTO gun_field_suggestions (field_key, value)
    VALUES (?, ?)
  `);
  for (const key of GUN_FIELD_KEYS) {
    const rows = db.prepare(`
      SELECT DISTINCT ${key} AS value
      FROM resources
      WHERE resource_type = 'gun'
        AND ${key} IS NOT NULL
        AND TRIM(${key}) != ''
    `).all() as { value: string }[];
    for (const row of rows) {
      insert.run(key, row.value.trim());
    }
  }
}

export function upsertGunFieldSuggestions(db: DbLike, values: GunFieldValues) {
  const insert = db.prepare(`
    INSERT OR IGNORE INTO gun_field_suggestions (field_key, value)
    VALUES (?, ?)
  `);
  for (const key of GUN_FIELD_KEYS) {
    const value = normalizeValue(values[key]);
    if (value) insert.run(key, value);
  }
}

export function listGunFieldSuggestions(db: DbLike): Record<GunFieldKey, string[]> {
  const rows = db.prepare(`
    SELECT field_key, value
    FROM gun_field_suggestions
    ORDER BY value COLLATE NOCASE ASC
  `).all() as { field_key: string; value: string }[];

  const out = Object.fromEntries(
    GUN_FIELD_KEYS.map((key) => [key, [...DEFAULT_GUN_FIELD_SUGGESTIONS[key]]]),
  ) as Record<GunFieldKey, string[]>;

  for (const row of rows) {
    if (!GUN_FIELD_KEYS.includes(row.field_key as GunFieldKey)) continue;
    const key = row.field_key as GunFieldKey;
    if (!out[key].includes(row.value)) out[key].push(row.value);
  }

  for (const key of GUN_FIELD_KEYS) {
    out[key].sort((a, b) => a.localeCompare(b, 'vi'));
  }

  return out;
}
