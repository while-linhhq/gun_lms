import type { DbLike } from '../handlers';
import { DEFAULT_APM_CONFIG } from './templates/apm';
import { DEFAULT_SPP_CONFIG } from './templates/spp';
import { DEFAULT_STP_CONFIG } from './templates/stp';
import { DEFAULT_RFP_CONFIG } from './templates/rfp';

interface SeedEvent {
  code: string;
  name: string;
  gender: 'male' | 'female';
  scoring_template: string;
  config_json: string;
  age_category?: string | null;
}

const DEFAULT_EVENTS: SeedEvent[] = [
  {
    code: 'APM_M',
    name: '10m Air Pistol Men',
    gender: 'male',
    scoring_template: 'APM',
    config_json: JSON.stringify({ ...DEFAULT_APM_CONFIG, display_name: '10m Air Pistol Men' }),
  },
  {
    code: 'APM_F',
    name: '10m Air Pistol Women',
    gender: 'female',
    scoring_template: 'APM',
    config_json: JSON.stringify({ ...DEFAULT_APM_CONFIG, display_name: '10m Air Pistol Women' }),
  },
  {
    code: 'RFP_M',
    name: '25m Rapid Fire Pistol Men',
    gender: 'male',
    scoring_template: 'RFP',
    config_json: JSON.stringify({ ...DEFAULT_RFP_CONFIG, display_name: '25m Rapid Fire Pistol Men' }),
  },
  {
    code: 'SPP_M',
    name: '25m Sport Pistol Men',
    gender: 'male',
    scoring_template: 'SPP',
    config_json: JSON.stringify({ ...DEFAULT_SPP_CONFIG, display_name: '25m Sport Pistol Men' }),
  },
  {
    code: 'SPP_F',
    name: '25m Pistol Women',
    gender: 'female',
    scoring_template: 'SPP',
    config_json: JSON.stringify({ ...DEFAULT_SPP_CONFIG, display_name: '25m Pistol Women' }),
  },
  {
    code: 'STP_M',
    name: '25m Standard Pistol Men',
    gender: 'male',
    scoring_template: 'STP',
    config_json: JSON.stringify({ ...DEFAULT_STP_CONFIG, display_name: '25m Standard Pistol Men' }),
  },
  {
    code: 'STP_F',
    name: '25m Standard Pistol Women',
    gender: 'female',
    scoring_template: 'STP',
    config_json: JSON.stringify({ ...DEFAULT_STP_CONFIG, display_name: '25m Standard Pistol Women' }),
  },
];

/** Insert default competition events when catalog is empty. Idempotent. */
export function seedCompetitionEventsIfEmpty(db: DbLike): void {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM competition_events`).get() as { n: number } | undefined;
  if ((row?.n ?? 0) > 0) return;

  const ins = db.prepare(`
    INSERT INTO competition_events (discipline_id, code, name, gender, age_category, scoring_template, config_json, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `);

  const tx = db.transaction(() => {
    for (const ev of DEFAULT_EVENTS) {
      ins.run(null, ev.code, ev.name, ev.gender, ev.age_category ?? null, ev.scoring_template, ev.config_json);
    }
  });
  tx();
}
