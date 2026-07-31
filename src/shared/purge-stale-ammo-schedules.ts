import type { DbLike } from './handlers';

/** Remove orphan / legacy ammo schedule rows that should not appear on the plan-board calendar. */
export function purgeStaleAmmoSchedules(db: DbLike): number {
  const countSchedules = () => {
    const row = db.prepare(`SELECT COUNT(*) AS n FROM plan_stage_athlete_ammo_schedules`).get() as { n: number } | undefined;
    return Number(row?.n ?? 0);
  };
  const before = countSchedules();

  // Schedules whose dates fall completely outside their parent stage (e.g. after stage dates change).
  db.prepare(`
    DELETE FROM plan_stage_athlete_ammo_schedules
    WHERE id IN (
      SELECT sch.id
      FROM plan_stage_athlete_ammo_schedules sch
      JOIN plan_stages ps ON ps.id = sch.stage_id
      WHERE ps.start_date IS NOT NULL AND ps.end_date IS NOT NULL
        AND (sch.end_date < ps.start_date OR sch.start_date > ps.end_date)
    )
  `).run();

  // Legacy rows migrated from plan_stage_athlete_ammo_plans: one resource, name = resource name, 1 viên.
  db.prepare(`
    DELETE FROM plan_stage_athlete_ammo_schedules
    WHERE template_id IS NULL
      AND id IN (
        SELECT sch.id
        FROM plan_stage_athlete_ammo_schedules sch
        JOIN plan_stage_athlete_ammo_schedule_lines l ON l.schedule_id = sch.id
        JOIN resources r ON r.id = l.resource_id AND r.resource_type = 'ammo'
        GROUP BY sch.id
        HAVING COUNT(*) = 1 AND SUM(l.quantity) = 1 AND sch.name = MAX(r.name)
      )
  `).run();

  db.prepare(`DELETE FROM plan_stage_athlete_ammo_plans`).run();

  return Math.max(0, before - countSchedules());
}
