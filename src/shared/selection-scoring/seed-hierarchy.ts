import type { DbLike } from '../handlers';

/** Build Nam/Nữ → năm → giải → nội dung tree from competition_events catalog. Idempotent. */
export function seedSelectionHierarchyIfEmpty(db: DbLike): void {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM selection_seasons`).get() as { n: number } | undefined;
  if ((row?.n ?? 0) > 0) return;

  const events = db.prepare(`
    SELECT id, code, name, gender, scoring_template, config_json
    FROM competition_events ORDER BY gender, scoring_template, name
  `).all() as {
    id: number;
    code: string | null;
    name: string;
    gender: string;
    scoring_template: string;
    config_json: string;
  }[];

  if (events.length === 0) return;

  const year = new Date().getFullYear();
  const insSeason = db.prepare(`
    INSERT INTO selection_seasons (gender, year) VALUES (?, ?)
  `);
  const insComp = db.prepare(`
    INSERT INTO selection_competitions (season_id, name, sort_order) VALUES (?, ?, ?)
  `);
  const insContent = db.prepare(`
    INSERT INTO selection_contents (competition_id, legacy_event_id, code, name, scoring_template, config_json, is_active)
    VALUES (?, ?, ?, ?, ?, ?, 1)
  `);

  const tx = db.transaction(() => {
    for (const gender of ['male', 'female'] as const) {
      const genderEvents = events.filter((e) => e.gender === gender);
      if (genderEvents.length === 0) continue;

      const seasonInfo = insSeason.run(gender, year);
      const seasonId = seasonInfo.lastInsertRowid as number;
      const compInfo = insComp.run(seasonId, 'Giải mặc định', 0);
      const compId = compInfo.lastInsertRowid as number;

      for (const ev of genderEvents) {
        insContent.run(compId, ev.id, ev.code, ev.name, ev.scoring_template, ev.config_json);
      }
    }
  });
  tx();
}
