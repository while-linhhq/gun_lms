// Shared DB abstraction + IPC handler logic.
//
// Single source of truth for the data layer. Both the Electron main process
// (better-sqlite3) and the browser test harness (sql.js shim) implement the
// DbLike interface, so the exact same handler + seed logic runs in both.
//
// Electron-only handlers (file system, dialogs, app metadata) are NOT here —
// they live in the main process and get browser stubs in the test harness.

import {
  finalizeSessionInventory,
  getSessionShootingSummary,
  listSessionEquipment,
  parseCompatibleAmmoIds,
  reopenSessionInventory,
  saveSessionEquipment,
  sumPresentLiveAmmo,
  syncSessionAthleteShooting,
  updateSessionShootingDefaults,
} from './equipment-inventory';

export interface RunResult {
  lastInsertRowid: number;
  changes: number;
}

export interface StmtLike {
  all(...params: any[]): any[];
  get(...params: any[]): any;
  run(...params: any[]): RunResult;
}

export interface DbLike {
  prepare(sql: string): StmtLike;
  exec(sql: string): void;
  transaction<T extends (...args: any[]) => any>(fn: T): T;
}

export type HandlerMap = Record<string, (...args: any[]) => any>;

// ------------------------------------------------------------------
// Build the full data-layer handler map against a DbLike instance.
// ------------------------------------------------------------------
export function createHandlers(db: DbLike): HandlerMap {
  const h: HandlerMap = {};

  // ---- Generic CRUD builder ----
  function crud(entity: string, table: string, columns: string[]) {
    h[`${entity}:list`] = (filter?: Record<string, any>) => {
      let sql = `SELECT * FROM ${table}`;
      const where: string[] = [];
      const params: any[] = [];
      if (filter) {
        for (const [k, v] of Object.entries(filter)) {
          if (v === undefined || v === null) continue;
          where.push(`${k} = ?`);
          params.push(v);
        }
      }
      if (where.length) sql += ` WHERE ${where.join(' AND ')}`;
      sql += ` ORDER BY id DESC`;
      return db.prepare(sql).all(...params);
    };

    h[`${entity}:get`] = (id: number) => {
      return db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
    };

    h[`${entity}:create`] = (payload: Record<string, any>) => {
      const cols = columns.filter((c) => c in payload);
      const placeholders = cols.map(() => '?').join(', ');
      const values = cols.map((c) => payload[c]);
      const info = db
        .prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`)
        .run(...values);
      return db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(info.lastInsertRowid);
    };

    h[`${entity}:update`] = (id: number, payload: Record<string, any>) => {
      const cols = columns.filter((c) => c in payload);
      if (!cols.length) return db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
      const setClause = cols.map((c) => `${c} = ?`).join(', ');
      const values = cols.map((c) => payload[c]);
      db.prepare(`UPDATE ${table} SET ${setClause} WHERE id = ?`).run(...values, id);
      return db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
    };

    h[`${entity}:delete`] = (id: number) => {
      db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
      return { id };
    };
  }

  // ---- Simple CRUD entities ----
  crud('teams', 'teams', ['name', 'description', 'status', 'season_goals', 'coach_notes']);
  crud('athletes', 'athletes', [
    'full_name', 'dob', 'gender', 'phone',
    'avatar_path', 'join_date', 'status', 'notes',
    'athlete_code', 'ethnic_group', 'id_card', 'email',
    'address', 'dormitory', 'height_cm', 'weight_kg',
  ]);
  crud('disciplines', 'disciplines', [
    'team_id', 'name', 'distance_m', 'series_count',
    'shots_per_series', 'max_score', 'scoring_type', 'is_active',
  ]);
  crud('trainingPlans', 'training_plans', [
    'team_id', 'title', 'content', 'discipline_id', 'tags',
  ]);
  crud('plansPeriod', 'plans_period', [
    'team_id', 'period_type', 'period_start', 'period_end', 'title', 'content',
  ]);
  crud('scheduleEvents', 'schedule_events', [
    'team_id', 'event_type', 'title', 'start_datetime', 'end_datetime',
    'location', 'plan_id', 'discipline_id', 'session_id', 'color', 'note',
  ]);
  h['scheduleEvents:listWithAttendance'] = () => db.prepare(`
    SELECT se.*,
      COALESCE((
        SELECT CASE WHEN COUNT(sr.id) > 0 THEN 1 ELSE 0 END
        FROM sessions s
        LEFT JOIN session_records sr ON sr.session_id = s.id
        WHERE (
          s.id = se.session_id
          OR (
            se.session_id IS NULL
            AND s.team_id = se.team_id
            AND s.session_date = substr(se.start_datetime, 1, 10)
            AND (s.discipline_id = se.discipline_id OR s.discipline_id IS NULL OR se.discipline_id IS NULL)
          )
        )
      ), 0) AS has_attendance,
      COALESCE((
        SELECT COUNT(cj.id)
        FROM sessions s
        LEFT JOIN coach_journal cj ON cj.session_id = s.id
        WHERE (
          s.id = se.session_id
          OR (
            se.session_id IS NULL
            AND s.team_id = se.team_id
            AND s.session_date = substr(se.start_datetime, 1, 10)
            AND (s.discipline_id = se.discipline_id OR s.discipline_id IS NULL OR se.discipline_id IS NULL)
          )
        )
      ), 0) AS comment_count
    FROM schedule_events se
    ORDER BY se.id DESC
  `).all();
  crud('technicalErrors', 'technical_errors', [
    'name', 'category', 'description', 'is_active',
  ]);
  crud('resources', 'resources', [
    'team_id', 'name', 'resource_type', 'unit', 'current_qty', 'min_qty', 'compatible_ammo_ids', 'note',
  ]);

  function assertGunHasCompatibleAmmo(payload: Record<string, unknown>) {
    if (payload.resource_type !== 'gun') return;
    const raw = payload.compatible_ammo_ids;
    const ids = typeof raw === 'string'
      ? parseCompatibleAmmoIds(raw)
      : Array.isArray(raw) ? raw.map(Number).filter((n) => n > 0) : [];
    if (!ids.length) throw new Error('Súng phải chọn ít nhất một loại đạn phù hợp');
  }

  const resourcesCreate = h['resources:create'] as (payload: Record<string, unknown>) => unknown;
  h['resources:create'] = (payload: Record<string, unknown>) => {
    assertGunHasCompatibleAmmo(payload);
    return resourcesCreate(payload);
  };

  const resourcesUpdate = h['resources:update'] as (id: number, payload: Record<string, unknown>) => unknown;
  h['resources:update'] = (id: number, payload: Record<string, unknown>) => {
    if ('resource_type' in payload || 'compatible_ammo_ids' in payload) {
      const existing = db.prepare(`SELECT resource_type, compatible_ammo_ids FROM resources WHERE id = ?`).get(id) as
        { resource_type: string; compatible_ammo_ids: string | null } | undefined;
      assertGunHasCompatibleAmmo({
        resource_type: payload.resource_type ?? existing?.resource_type,
        compatible_ammo_ids: payload.compatible_ammo_ids ?? existing?.compatible_ammo_ids,
      });
    }
    return resourcesUpdate(id, payload);
  };
  crud('coachJournal', 'coach_journal', [
    'session_id', 'journal_date', 'content', 'mood', 'tags',
  ]);
  crud('scoreForms', 'score_forms', [
    'team_id', 'title', 'note',
  ]);
  crud('teamScoreColumns', 'team_score_columns', [
    'form_id', 'team_id', 'name', 'max_score', 'display_order',
  ]);
  crud('athleteScores', 'athlete_scores', [
    'column_id', 'athlete_id', 'score', 'coach_note', 'period_start', 'period_end',
  ]);

  // ---- Score form sheet data ----
  h['scoreForms:listDetailed'] = () => {
    return db.prepare(`
      SELECT sf.*,
        t.name AS team_name,
        (SELECT COUNT(*) FROM team_score_columns c WHERE c.form_id = sf.id) AS column_count,
        (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = sf.team_id) AS athlete_count
      FROM score_forms sf
      LEFT JOIN teams t ON t.id = sf.team_id
      ORDER BY sf.id DESC
    `).all();
  };

  h['scoreForms:getDetail'] = (formId: number) => {
    return db.prepare(`
      SELECT sf.*, t.name AS team_name
      FROM score_forms sf
      LEFT JOIN teams t ON t.id = sf.team_id
      WHERE sf.id = ?
    `).get(formId);
  };

  h['scoreForms:columns'] = (formId: number) => {
    return db.prepare(`
      SELECT * FROM team_score_columns
      WHERE form_id = ?
      ORDER BY display_order ASC, id ASC
    `).all(formId);
  };

  crud('athletePsychology', 'athlete_psychology', [
    'athlete_id', 'assessed_at', 'confidence', 'anxiety', 'focus', 'motivation', 'note',
  ]);
  crud('athleteHealth', 'athlete_health', [
    'athlete_id', 'recorded_at', 'height', 'weight', 'resting_hr',
    'vision_left', 'vision_right', 'injury_status', 'health_note',
  ]);
  crud('athleteFitness', 'athlete_fitness', [
    'athlete_id', 'assessed_at', 'endurance', 'strength', 'speed',
    'flexibility', 'balance', 'note',
  ]);
  crud('sessions', 'sessions', [
    'team_id', 'discipline_id', 'plan_id', 'session_date', 'location', 'title', 'note', 'score_columns_json',
  ]);

  h['sessions:get'] = (id: number) => {
    return db.prepare(`
      SELECT s.*, sev.start_datetime, sev.end_datetime, sev.color
      FROM sessions s
      LEFT JOIN schedule_events sev ON sev.session_id = s.id
      WHERE s.id = ?
    `).get(id);
  };

  // ---- Sessions with nested records ----
  h['sessionRecords:listBySession'] = (sessionId: number) => {
    return db.prepare(`
      SELECT sr.*, a.full_name AS athlete_name
      FROM session_records sr
      JOIN athletes a ON a.id = sr.athlete_id
      WHERE sr.session_id = ?
      ORDER BY a.full_name
    `).all(sessionId);
  };

  h['sessionRecords:save'] = (payload: Record<string, any>) => {
    const tx = db.transaction((p: Record<string, any>) => {
      let recordId = p.id;
      if (recordId) {
        db.prepare(`
          UPDATE session_records SET
            attendance_status = ?, late_minutes = ?, performance_score = ?,
            score_detail_json = ?, live_ammo = ?, dry_fire = ?,
            confirm_photo_path = ?, coach_comment = ?
          WHERE id = ?
        `).run(
          p.attendance_status ?? 'present', p.late_minutes ?? 0,
          p.performance_score ?? null, p.score_detail_json ?? null,
          p.live_ammo ?? 0, p.dry_fire ?? 0,
          p.confirm_photo_path ?? null, p.coach_comment ?? null, recordId,
        );
      } else {
        const info = db.prepare(`
          INSERT INTO session_records
            (session_id, athlete_id, attendance_status, late_minutes,
             performance_score, score_detail_json, live_ammo, dry_fire,
             confirm_photo_path, coach_comment)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          p.session_id, p.athlete_id, p.attendance_status ?? 'present',
          p.late_minutes ?? 0, p.performance_score ?? null,
          p.score_detail_json ?? null, p.live_ammo ?? 0, p.dry_fire ?? 0,
          p.confirm_photo_path ?? null, p.coach_comment ?? null,
        );
        recordId = info.lastInsertRowid;
      }
      if (Array.isArray(p.errors)) {
        db.prepare(`DELETE FROM record_errors WHERE session_record_id = ?`).run(recordId);
        const ins = db.prepare(`
          INSERT INTO record_errors (session_record_id, error_id, severity, note)
          VALUES (?, ?, ?, ?)
        `);
        for (const e of p.errors) {
          ins.run(recordId, e.error_id, e.severity ?? 'medium', e.note ?? null);
        }
      }
      return db.prepare(`SELECT * FROM session_records WHERE id = ?`).get(recordId);
    });
    return tx(payload);
  };

  h['sessionRecords:errors'] = (recordId: number) => {
    return db.prepare(`
      SELECT re.*, te.name AS error_name
      FROM record_errors re
      JOIN technical_errors te ON te.id = re.error_id
      WHERE re.session_record_id = ?
    `).all(recordId);
  };

  // ---- Resource transactions (inventory in/out) ----
  h['resourceTxn:list'] = (resourceId?: number) => {
    if (resourceId) {
      return db.prepare(
        `SELECT * FROM resource_transactions WHERE resource_id = ? ORDER BY id DESC`,
      ).all(resourceId);
    }
    return db.prepare(`SELECT * FROM resource_transactions ORDER BY id DESC`).all();
  };

  h['resourceTxn:create'] = (payload: Record<string, any>) => {
    const tx = db.transaction((p: Record<string, any>) => {
      const info = db.prepare(`
        INSERT INTO resource_transactions (resource_id, txn_type, quantity, session_id, note)
        VALUES (?, ?, ?, ?, ?)
      `).run(p.resource_id, p.txn_type, p.quantity, p.session_id ?? null, p.note ?? null);
      const delta = p.txn_type === 'out' ? -Math.abs(p.quantity)
        : p.txn_type === 'in' ? Math.abs(p.quantity)
        : p.quantity;
      db.prepare(`UPDATE resources SET current_qty = current_qty + ? WHERE id = ?`)
        .run(delta, p.resource_id);
      return db.prepare(`SELECT * FROM resource_transactions WHERE id = ?`)
        .get(info.lastInsertRowid);
    });
    return tx(payload);
  };

  h['sessions:equipmentList'] = (sessionId: number) => listSessionEquipment(db, sessionId);

  h['sessions:equipmentSave'] = (sessionId: number, lines: Record<string, unknown>[]) => {
    return saveSessionEquipment(db, sessionId, lines as Parameters<typeof saveSessionEquipment>[2]);
  };

  h['sessions:liveAmmoTotal'] = (sessionId: number) => ({
    total: sumPresentLiveAmmo(db, sessionId),
  });

  h['sessions:shootingSummary'] = (sessionId: number) => getSessionShootingSummary(db, sessionId);

  h['sessions:saveShootingConfig'] = (
    sessionId: number,
    payload: { default_live_ammo_per_athlete: number; default_dry_fire_per_athlete: number },
  ) => updateSessionShootingDefaults(db, sessionId, payload);

  h['sessions:syncAthleteShooting'] = (sessionId: number) => syncSessionAthleteShooting(db, sessionId);

  h['sessions:finalizeInventory'] = (
    sessionId: number,
    confirmLines?: { resource_id: number; line_kind: string; qty: number; ammo_resource_id?: number | null }[],
  ) => finalizeSessionInventory(db, sessionId, confirmLines);

  h['sessions:reopenInventory'] = (sessionId: number) => reopenSessionInventory(db, sessionId);

  // ---- Error → plan links ----
  h['errorPlanLinks:byError'] = (errorId: number) => {
    return db.prepare(`
      SELECT epl.*, tp.title AS plan_title
      FROM error_plan_links epl
      JOIN training_plans tp ON tp.id = epl.plan_id
      WHERE epl.error_id = ?
    `).all(errorId);
  };

  h['errorPlanLinks:link'] = (errorId: number, planId: number, note?: string) => {
    const info = db.prepare(`
      INSERT INTO error_plan_links (error_id, plan_id, note) VALUES (?, ?, ?)
    `).run(errorId, planId, note ?? null);
    return { id: info.lastInsertRowid };
  };

  h['errorPlanLinks:unlink'] = (id: number) => {
    db.prepare(`DELETE FROM error_plan_links WHERE id = ?`).run(id);
    return { id };
  };

  // ---- Analytics: chart data ----

  // Attendance by week — last 8 weeks
  h['analytics:attendanceByWeek'] = () => {
    const rows = db.prepare(`
      SELECT
        strftime('%Y-W%W', s.session_date) AS week,
        SUM(CASE WHEN sr.attendance_status = 'present' THEN 1 ELSE 0 END) AS present,
        SUM(CASE WHEN sr.attendance_status = 'absent'  THEN 1 ELSE 0 END) AS absent,
        SUM(CASE WHEN sr.attendance_status = 'late'    THEN 1 ELSE 0 END) AS late
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE s.session_date >= date('now', '-56 days')
      GROUP BY week ORDER BY week ASC
    `).all() as { week: string; present: number; absent: number; late: number }[];
    return rows;
  };

  // Ammo consumption by month — last 6 months
  h['analytics:ammoByMonth'] = () => {
    const rows = db.prepare(`
      SELECT
        strftime('%Y-%m', s.session_date) AS month,
        COALESCE(SUM(sr.live_ammo), 0) AS live_ammo,
        COALESCE(SUM(sr.dry_fire),  0) AS dry_fire
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE s.session_date >= date('now', '-180 days')
      GROUP BY month ORDER BY month ASC
    `).all() as { month: string; live_ammo: number; dry_fire: number }[];
    return rows;
  };

  // Avg score per discipline — active disciplines only
  h['analytics:scoreByDiscipline'] = () => {
    const rows = db.prepare(`
      SELECT
        d.name  AS discipline_name,
        d.max_score,
        ROUND(AVG(sr.performance_score), 1) AS avg_score,
        COUNT(DISTINCT sr.athlete_id)       AS athlete_count
      FROM session_records sr
      JOIN sessions s    ON s.id = sr.session_id
      JOIN disciplines d ON d.id = s.discipline_id
      WHERE sr.performance_score IS NOT NULL AND d.is_active = 1
      GROUP BY d.id ORDER BY avg_score DESC
    `).all() as { discipline_name: string; max_score: number | null; avg_score: number; athlete_count: number }[];
    return rows;
  };

  // ---- Athletes: enriched list + full profile ----

  // List all athletes with derived stats for the roster table.
  h['athletes:listDetailed'] = () => {
    const rows = db.prepare(`
      WITH 
        stat AS (
          SELECT athlete_id,
            COUNT(*) AS total_records,
            SUM(CASE WHEN attendance_status IN ('present','late') THEN 1 ELSE 0 END) AS present,
            ROUND(AVG(performance_score), 1) AS avg_score,
            MAX(performance_score) AS best_score
          FROM session_records
          GROUP BY athlete_id
        ),
        main_disc AS (
          SELECT athlete_id, discipline_name FROM (
            SELECT sr.athlete_id, d.name AS discipline_name,
                   ROW_NUMBER() OVER(PARTITION BY sr.athlete_id ORDER BY COUNT(*) DESC) as rn
            FROM session_records sr
            JOIN sessions s ON s.id = sr.session_id
            JOIN disciplines d ON d.id = s.discipline_id
            GROUP BY sr.athlete_id, d.id
          ) WHERE rn = 1
        ),
        recent3 AS (
          SELECT athlete_id, performance_score AS score,
                 ROW_NUMBER() OVER(PARTITION BY athlete_id ORDER BY s.session_date DESC, s.id DESC) as rn
          FROM session_records sr
          JOIN sessions s ON s.id = sr.session_id
          WHERE sr.performance_score IS NOT NULL
        )
      SELECT a.*,
        GROUP_CONCAT(t.name, ', ') AS team_names,
        COALESCE(st.total_records, 0) AS total_records,
        st.present,
        st.avg_score,
        st.best_score,
        md.discipline_name AS main_discipline,
        (SELECT score FROM recent3 WHERE athlete_id = a.id AND rn = 1) AS r1,
        (SELECT score FROM recent3 WHERE athlete_id = a.id AND rn = 2) AS r2,
        (SELECT score FROM recent3 WHERE athlete_id = a.id AND rn = 3) AS r3
      FROM athletes a
      LEFT JOIN team_members tm ON tm.athlete_id = a.id
      LEFT JOIN teams t ON t.id = tm.team_id
      LEFT JOIN stat st ON st.athlete_id = a.id
      LEFT JOIN main_disc md ON md.athlete_id = a.id
      GROUP BY a.id
      ORDER BY a.full_name COLLATE NOCASE ASC
    `).all() as any[];

    return rows.map((r) => {
      const total = r.total_records || 0;
      const attendanceRate = total ? +(((r.present ?? 0) / total) * 100).toFixed(0) : 0;
      const declining = (r.r1 !== null && r.r2 !== null && r.r3 !== null) && 
                        (r.r1 < r.r2 && r.r2 < r.r3);
      
      const { 
        total_records, present, r1, r2, r3, 
        ...safeRow 
      } = r;

      return {
        ...safeRow,
        team_names: r.team_names ?? null,
        session_count: total,
        attendance_rate: attendanceRate,
        avg_score: r.avg_score ?? null,
        best_score: r.best_score ?? null,
        last_score: r.r1 ?? null,
        main_discipline: r.main_discipline ?? null,
        declining,
      };
    });
  };

  // Full profile aggregate for the detail header.
  h['athletes:profile'] = (athleteId: number) => {
    const athlete = db.prepare(`
      SELECT a.*,
        GROUP_CONCAT(t.name, ', ') AS team_names
      FROM athletes a
      LEFT JOIN team_members tm ON tm.athlete_id = a.id
      LEFT JOIN teams t ON t.id = tm.team_id
      WHERE a.id = ?
      GROUP BY a.id
    `).get(athleteId) as any;
    if (!athlete) return null;

    const stat = db.prepare(`
      SELECT
        COUNT(*) AS total_records,
        SUM(CASE WHEN attendance_status IN ('present','late') THEN 1 ELSE 0 END) AS present,
        SUM(CASE WHEN attendance_status = 'absent' THEN 1 ELSE 0 END) AS absent,
        SUM(CASE WHEN attendance_status = 'late' THEN 1 ELSE 0 END) AS late,
        ROUND(AVG(performance_score), 1) AS avg_score,
        MAX(performance_score) AS best_score,
        COALESCE(SUM(live_ammo), 0) AS total_ammo
      FROM session_records WHERE athlete_id = ?
    `).get(athleteId) as {
      total_records: number; present: number | null; absent: number | null;
      late: number | null; avg_score: number | null; best_score: number | null; total_ammo: number;
    };

    // Per-discipline breakdown.
    const byDiscipline = db.prepare(`
      SELECT
        d.id AS discipline_id, d.name AS discipline_name, d.max_score,
        COUNT(*) AS session_count,
        ROUND(AVG(sr.performance_score), 1) AS avg_score,
        MAX(sr.performance_score) AS best_score
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      JOIN disciplines d ON d.id = s.discipline_id
      WHERE sr.athlete_id = ? AND sr.performance_score IS NOT NULL
      GROUP BY d.id ORDER BY session_count DESC
    `).all(athleteId) as any[];

    const latestPsych = db.prepare(`
      SELECT * FROM athlete_psychology WHERE athlete_id = ? ORDER BY assessed_at DESC LIMIT 1
    `).get(athleteId) as any;

    const latestHealth = db.prepare(`
      SELECT * FROM athlete_health WHERE athlete_id = ? ORDER BY recorded_at DESC LIMIT 1
    `).get(athleteId) as any;

    const latestFitness = db.prepare(`
      SELECT * FROM athlete_fitness WHERE athlete_id = ? ORDER BY assessed_at DESC LIMIT 1
    `).get(athleteId) as any;

    const total = stat.total_records || 0;
    const attendanceRate = total ? +(((stat.present ?? 0) / total) * 100).toFixed(0) : 0;

    return {
      athlete,
      stats: {
        session_count: total,
        present: stat.present ?? 0,
        absent: stat.absent ?? 0,
        late: stat.late ?? 0,
        attendance_rate: attendanceRate,
        avg_score: stat.avg_score ?? null,
        best_score: stat.best_score ?? null,
        total_ammo: stat.total_ammo,
      },
      byDiscipline,
      latestPsych: latestPsych ?? null,
      latestHealth: latestHealth ?? null,
      latestFitness: latestFitness ?? null,
    };
  };

  // ---- Analytics ----
  h['analytics:progress'] = (athleteId: number, disciplineId: number) => {
    return db.prepare(`
      SELECT s.id AS session_id, s.session_date, sr.performance_score AS score
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE sr.athlete_id = ? AND s.discipline_id = ?
        AND sr.performance_score IS NOT NULL
      ORDER BY s.session_date ASC, s.id ASC
    `).all(athleteId, disciplineId);
  };

  h['analytics:trends'] = (disciplineId: number) => {
    const athletes = db.prepare(`
      SELECT DISTINCT a.id, a.full_name
      FROM athletes a
      JOIN session_records sr ON sr.athlete_id = a.id
      JOIN sessions s ON s.id = sr.session_id
      WHERE s.discipline_id = ? AND sr.performance_score IS NOT NULL
    `).all(disciplineId) as { id: number; full_name: string }[];

    const disc = db.prepare(`SELECT name FROM disciplines WHERE id = ?`).get(disciplineId) as
      | { name: string } | undefined;

    return athletes.map((a) => {
      const points = db.prepare(`
        SELECT s.id AS session_id, s.session_date, sr.performance_score AS score
        FROM session_records sr
        JOIN sessions s ON s.id = sr.session_id
        WHERE sr.athlete_id = ? AND s.discipline_id = ?
          AND sr.performance_score IS NOT NULL
        ORDER BY s.session_date ASC, s.id ASC
      `).all(a.id, disciplineId) as { session_id: number; session_date: string; score: number }[];

      const scores = points.map((p) => p.score);
      const first = scores[0] ?? 0;
      const last = scores[scores.length - 1] ?? 0;
      const last10 = scores.slice(-10);
      const avg10 = last10.length ? last10.reduce((s, v) => s + v, 0) / last10.length : 0;

      let declining3 = false;
      if (scores.length >= 3) {
        const [a1, b1, c1] = scores.slice(-3);
        declining3 = a1 > b1 && b1 > c1;
      }

      return {
        athlete_id: a.id,
        full_name: a.full_name,
        discipline_id: disciplineId,
        discipline_name: disc?.name ?? '',
        first_score: first,
        last_score: last,
        delta: +(last - first).toFixed(2),
        avg_last10: +avg10.toFixed(2),
        points,
        declining3,
      };
    });
  };

  h['analytics:dashboard'] = () => {
    const athleteCount = (db.prepare(
      `SELECT COUNT(*) AS n FROM athletes WHERE status = 'active'`,
    ).get() as { n: number }).n;

    const sessionCount = (db.prepare(`SELECT COUNT(*) AS n FROM sessions`).get() as { n: number }).n;

    const att = db.prepare(`
      SELECT
        SUM(CASE WHEN attendance_status = 'present' OR attendance_status = 'late' THEN 1 ELSE 0 END) AS present,
        COUNT(*) AS total
      FROM session_records
    `).get() as { present: number | null; total: number };
    const attendanceRate = att.total ? +((att.present ?? 0) / att.total * 100).toFixed(1) : 0;

    const ammoRow = db.prepare(`
      SELECT COALESCE(SUM(live_ammo), 0) AS ammo
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE strftime('%Y-%m', s.session_date) = strftime('%Y-%m', 'now')
    `).get() as { ammo: number };

    const trendRows = db.prepare(`
      SELECT
        a.id AS athlete_id,
        a.full_name,
        d.id AS discipline_id,
        d.name AS discipline_name,
        sr.performance_score AS score,
        s.session_date
      FROM session_records sr
      JOIN athletes a ON a.id = sr.athlete_id
      JOIN sessions s ON s.id = sr.session_id
      JOIN disciplines d ON d.id = s.discipline_id
      WHERE sr.performance_score IS NOT NULL AND d.is_active = 1
      ORDER BY a.id ASC, d.id ASC, s.session_date ASC, s.id ASC
    `).all() as {
      athlete_id: number; full_name: string; discipline_id: number; discipline_name: string;
      score: number; session_date: string;
    }[];

    const grouped = new Map<string, typeof trendRows>();
    for (const row of trendRows) {
      const key = `${row.athlete_id}:${row.discipline_id}`;
      const bucket = grouped.get(key);
      if (bucket) bucket.push(row);
      else grouped.set(key, [row]);
    }

    const allTrends: any[] = [];
    for (const pointsRows of grouped.values()) {
      if (pointsRows.length < 2) continue;
      const first = pointsRows[0];
      const scores = pointsRows.map((r) => r.score);
      const delta = +(scores[scores.length - 1] - scores[0]).toFixed(2);
      const last10 = scores.slice(-10);
      const avg10 = +(last10.reduce((s, v) => s + v, 0) / last10.length).toFixed(2);
      allTrends.push({
        athlete_id: first.athlete_id,
        full_name: first.full_name,
        discipline_id: first.discipline_id,
        discipline_name: first.discipline_name,
        first_score: scores[0],
        last_score: scores[scores.length - 1],
        delta,
        avg_last10: avg10,
        points: pointsRows.map((r) => ({ score: r.score, session_date: r.session_date })),
        declining3: false,
      });
    }
    const sorted = [...allTrends].sort((x, y) => y.delta - x.delta);
    const topImproved = sorted.filter((t) => t.delta > 0).slice(0, 5);
    const topDeclined = [...sorted].reverse().filter((t) => t.delta < 0).slice(0, 5);

    const lowStock = db.prepare(`
      SELECT * FROM resources WHERE current_qty <= min_qty AND min_qty > 0
    `).all();

    return {
      athleteCount, sessionCount, attendanceRate,
      ammoThisMonth: ammoRow.ammo,
      topImproved, topDeclined, lowStock,
    };
  };

  // Team-scoped dashboard (Quản lý đội → tab Thống kê)
  h['analytics:teamDashboard'] = (teamId: number) => {
    const memberCount = (db.prepare(
      `SELECT COUNT(*) AS n FROM team_members WHERE team_id = ?`,
    ).get(teamId) as { n: number }).n;

    const sessionCount = (db.prepare(
      `SELECT COUNT(*) AS n FROM sessions WHERE team_id = ?`,
    ).get(teamId) as { n: number }).n;

    const disciplineCount = (db.prepare(
      `SELECT COUNT(*) AS n FROM disciplines WHERE team_id = ?`,
    ).get(teamId) as { n: number }).n;

    const att = db.prepare(`
      SELECT
        SUM(CASE WHEN sr.attendance_status IN ('present', 'late') THEN 1 ELSE 0 END) AS present,
        COUNT(*) AS total
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE s.team_id = ?
    `).get(teamId) as { present: number | null; total: number };
    const attendanceRate = att.total ? +(((att.present ?? 0) / att.total) * 100).toFixed(1) : 0;

    const ammoThisMonth = (db.prepare(`
      SELECT COALESCE(SUM(sr.live_ammo), 0) AS ammo
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE s.team_id = ?
        AND strftime('%Y-%m', s.session_date) = strftime('%Y-%m', 'now')
    `).get(teamId) as { ammo: number }).ammo;

    const attendanceByWeek = db.prepare(`
      SELECT
        strftime('%Y-W%W', s.session_date) AS week,
        SUM(CASE WHEN sr.attendance_status = 'present' THEN 1 ELSE 0 END) AS present,
        SUM(CASE WHEN sr.attendance_status = 'absent'  THEN 1 ELSE 0 END) AS absent,
        SUM(CASE WHEN sr.attendance_status = 'late'    THEN 1 ELSE 0 END) AS late
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE s.team_id = ? AND s.session_date >= date('now', '-56 days')
      GROUP BY week ORDER BY week ASC
    `).all(teamId) as { week: string; present: number; absent: number; late: number }[];

    const ammoByMonth = db.prepare(`
      SELECT
        strftime('%Y-%m', s.session_date) AS month,
        COALESCE(SUM(sr.live_ammo), 0) AS live_ammo,
        COALESCE(SUM(sr.dry_fire),  0) AS dry_fire
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE s.team_id = ? AND s.session_date >= date('now', '-180 days')
      GROUP BY month ORDER BY month ASC
    `).all(teamId) as { month: string; live_ammo: number; dry_fire: number }[];

    const scoreByDiscipline = db.prepare(`
      SELECT
        d.name AS discipline_name,
        d.max_score,
        ROUND(AVG(sr.performance_score), 1) AS avg_score,
        COUNT(DISTINCT sr.athlete_id) AS athlete_count
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      JOIN disciplines d ON d.id = s.discipline_id
      WHERE s.team_id = ? AND sr.performance_score IS NOT NULL
      GROUP BY d.id ORDER BY avg_score DESC
    `).all(teamId) as { discipline_name: string; max_score: number | null; avg_score: number; athlete_count: number }[];

    const sessionsByMonth = db.prepare(`
      SELECT strftime('%Y-%m', session_date) AS month, COUNT(*) AS count
      FROM sessions
      WHERE team_id = ? AND session_date >= date('now', '-180 days')
      GROUP BY month ORDER BY month ASC
    `).all(teamId) as { month: string; count: number }[];

    const memberScores = db.prepare(`
      SELECT
        a.id AS athlete_id,
        a.full_name,
        ROUND(AVG(sr.performance_score), 1) AS avg_score,
        MAX(sr.performance_score) AS best_score,
        COUNT(sr.id) AS session_count,
        CASE WHEN COUNT(sr.id) > 0
          THEN ROUND(100.0 * SUM(CASE WHEN sr.attendance_status IN ('present', 'late') THEN 1 ELSE 0 END) / COUNT(sr.id), 0)
          ELSE 0
        END AS attendance_rate
      FROM team_members tm
      JOIN athletes a ON a.id = tm.athlete_id
      LEFT JOIN session_records sr ON sr.athlete_id = a.id
      LEFT JOIN sessions s ON s.id = sr.session_id AND s.team_id = tm.team_id
      WHERE tm.team_id = ?
      GROUP BY a.id
      ORDER BY avg_score IS NULL, avg_score DESC, a.full_name COLLATE NOCASE ASC
    `).all(teamId) as {
      athlete_id: number; full_name: string; avg_score: number | null;
      best_score: number | null; session_count: number; attendance_rate: number;
    }[];

    const trendRows = db.prepare(`
      SELECT
        a.id AS athlete_id,
        a.full_name,
        d.id AS discipline_id,
        d.name AS discipline_name,
        sr.performance_score AS score,
        s.session_date
      FROM session_records sr
      JOIN athletes a ON a.id = sr.athlete_id
      JOIN team_members tm ON tm.athlete_id = a.id AND tm.team_id = ?
      JOIN sessions s ON s.id = sr.session_id AND s.team_id = ?
      JOIN disciplines d ON d.id = s.discipline_id
      WHERE sr.performance_score IS NOT NULL
      ORDER BY a.id ASC, d.id ASC, s.session_date ASC, s.id ASC
    `).all(teamId, teamId) as {
      athlete_id: number; full_name: string; discipline_id: number; discipline_name: string;
      score: number; session_date: string;
    }[];

    const grouped = new Map<string, typeof trendRows>();
    for (const row of trendRows) {
      const key = `${row.athlete_id}:${row.discipline_id}`;
      const bucket = grouped.get(key);
      if (bucket) bucket.push(row);
      else grouped.set(key, [row]);
    }

    const allTrends: {
      athlete_id: number; full_name: string; discipline_id: number; discipline_name: string;
      first_score: number; last_score: number; delta: number; avg_last10: number;
      points: { session_id: number; session_date: string; score: number }[];
      declining3: boolean;
    }[] = [];
    for (const pointsRows of grouped.values()) {
      if (pointsRows.length < 2) continue;
      const first = pointsRows[0];
      const scores = pointsRows.map((r) => r.score);
      const delta = +(scores[scores.length - 1] - scores[0]).toFixed(2);
      const last10 = scores.slice(-10);
      const avg10 = +(last10.reduce((s, v) => s + v, 0) / last10.length).toFixed(2);
      allTrends.push({
        athlete_id: first.athlete_id,
        full_name: first.full_name,
        discipline_id: first.discipline_id,
        discipline_name: first.discipline_name,
        first_score: scores[0],
        last_score: scores[scores.length - 1],
        delta,
        avg_last10: avg10,
        points: pointsRows.map((r) => ({ session_id: 0, session_date: r.session_date, score: r.score })),
        declining3: scores.length >= 3 && scores.slice(-3)[0] > scores.slice(-3)[1] && scores.slice(-3)[1] > scores.slice(-3)[2],
      });
    }
    const sorted = [...allTrends].sort((x, y) => y.delta - x.delta);
    const topImproved = sorted.filter((t) => t.delta > 0).slice(0, 5);
    const topDeclined = [...sorted].reverse().filter((t) => t.delta < 0).slice(0, 5);

    return {
      memberCount,
      sessionCount,
      disciplineCount,
      attendanceRate,
      ammoThisMonth,
      attendanceByWeek,
      ammoByMonth,
      scoreByDiscipline,
      sessionsByMonth,
      memberScores,
      topImproved,
      topDeclined,
    };
  };

  // ---- Teams: create with full content (members, disciplines, sessions) ----
  h['teams:createWithContent'] = (payload: {
    name: string;
    description?: string | null;
    members: { athleteId: number; role?: string }[];
    disciplines: { name: string; distance_m?: number; series_count?: number; shots_per_series?: number; max_score?: number; scoring_type?: string }[];
    sessions: { disciplineName?: string; session_date: string; title?: string; location?: string }[];
  }) => {
    return db.transaction(() => {
      const teamId = (db.prepare(`INSERT INTO teams (name, description) VALUES (?, ?)`).run(payload.name, payload.description || null).lastInsertRowid as number);
      const captainId = payload.members.find((m) => m.role === 'captain')?.athleteId ?? null;
      const insMember = db.prepare(`INSERT OR IGNORE INTO team_members (team_id, athlete_id, role) VALUES (?, ?, ?)`);
      for (const m of payload.members) {
        const role = captainId != null && m.athleteId === captainId ? 'captain' : 'member';
        insMember.run(teamId, m.athleteId, role);
      }
      const insDisc = db.prepare(`INSERT INTO disciplines (team_id, name, distance_m, series_count, shots_per_series, max_score, scoring_type) VALUES (?, ?, ?, ?, ?, ?, ?)`);
      for (const d of payload.disciplines) {
        insDisc.run(teamId, d.name, d.distance_m ?? null, d.series_count ?? null, d.shots_per_series ?? null, d.max_score ?? null, d.scoring_type ?? null);
      }
      const insSess = db.prepare(`INSERT INTO sessions (team_id, discipline_id, session_date, title, location) VALUES (?, (SELECT id FROM disciplines WHERE team_id = ? AND name = ? LIMIT 1), ?, ?, ?)`);
      for (const s of payload.sessions) {
        insSess.run(teamId, teamId, s.disciplineName ?? '', s.session_date, s.title || null, s.location || null);
      }
      return { id: teamId };
    })();
  };

  // ---- Teams: enriched list with member/session counts ----
  h['teams:listDetailed'] = () => {
    return db.prepare(`
      SELECT t.*,
        (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = t.id) AS member_count,
        (SELECT COUNT(*) FROM sessions s WHERE s.team_id = t.id) AS session_count
      FROM teams t
      ORDER BY t.id DESC
    `).all();
  };

  // ---- Team detail (single) ----
  h['teams:getDetail'] = (teamId: number) => {
    return db.prepare(`
      SELECT t.*,
        (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = t.id) AS member_count,
        (SELECT COUNT(*) FROM sessions s WHERE s.team_id = t.id) AS session_count
      FROM teams t
      WHERE t.id = ?
    `).get(teamId);
  };

  // ---- Team members ----
  h['teams:members'] = (teamId: number) => {
    return db.prepare(`
      SELECT tm.*, a.full_name, a.avatar_path, a.status
      FROM team_members tm
      JOIN athletes a ON a.id = tm.athlete_id
      WHERE tm.team_id = ?
      ORDER BY CASE WHEN tm.role = 'captain' THEN 0 ELSE 1 END, a.full_name COLLATE NOCASE ASC
    `).all(teamId);
  };

  h['teams:setCaptain'] = (teamId: number, athleteId: number) => {
    const member = db.prepare(`
      SELECT id FROM team_members WHERE team_id = ? AND athlete_id = ?
    `).get(teamId, athleteId) as { id: number } | undefined;
    if (!member) return null;
    db.prepare(`UPDATE team_members SET role = 'member' WHERE team_id = ? AND role = 'captain'`)
      .run(teamId);
    db.prepare(`UPDATE team_members SET role = 'captain' WHERE team_id = ? AND athlete_id = ?`)
      .run(teamId, athleteId);
    return { teamId, athleteId };
  };

  h['teams:addMember'] = (teamId: number, athleteId: number, role?: string) => {
    const desiredRole = role === 'captain' ? 'captain' : 'member';
    const existing = db.prepare(`
      SELECT id, role FROM team_members WHERE team_id = ? AND athlete_id = ?
    `).get(teamId, athleteId) as { id: number; role: string } | undefined;

    if (desiredRole === 'captain') {
      db.prepare(`UPDATE team_members SET role = 'member' WHERE team_id = ? AND role = 'captain'`)
        .run(teamId);
    }

    if (existing) {
      db.prepare(`UPDATE team_members SET role = ? WHERE team_id = ? AND athlete_id = ?`)
        .run(desiredRole, teamId, athleteId);
      return { id: existing.id };
    }

    const info = db.prepare(`
      INSERT INTO team_members (team_id, athlete_id, role) VALUES (?, ?, ?)
    `).run(teamId, athleteId, desiredRole);
    return { id: info.lastInsertRowid };
  };

  h['teams:removeMember'] = (teamId: number, athleteId: number) => {
    db.prepare(`DELETE FROM team_members WHERE team_id = ? AND athlete_id = ?`)
      .run(teamId, athleteId);
    return { teamId, athleteId };
  };

  // ---- Team sessions (direct FK sessions.team_id) ----
  h['teams:sessions'] = (teamId: number) => {
    return db.prepare(`
      SELECT s.*, d.name AS discipline_name, tp.title AS plan_title,
        sev.start_datetime, sev.end_datetime, sev.color,
        (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = s.team_id) AS member_count,
        (SELECT COUNT(*) FROM session_records sr WHERE sr.session_id = s.id) AS record_count,
        (SELECT COUNT(*) FROM session_records sr
          WHERE sr.session_id = s.id AND sr.attendance_status = 'present') AS present_count,
        (SELECT COUNT(*) FROM session_records sr
          WHERE sr.session_id = s.id AND sr.attendance_status = 'late') AS late_count,
        (SELECT COUNT(*) FROM session_records sr
          WHERE sr.session_id = s.id AND sr.attendance_status = 'absent') AS absent_count,
        (SELECT COUNT(*) FROM session_records sr
          WHERE sr.session_id = s.id AND sr.performance_score IS NOT NULL) AS scored_count
      FROM sessions s
      LEFT JOIN disciplines d ON d.id = s.discipline_id
      LEFT JOIN training_plans tp ON tp.id = s.plan_id
      LEFT JOIN schedule_events sev ON sev.session_id = s.id
      WHERE s.team_id = ?
      ORDER BY s.session_date DESC
    `).all(teamId);
  };

  // Create a session directly inside a team
  h['teams:createSession'] = (teamId: number, payload: Record<string, any>) => {
    const startTime = payload.start_time || '08:00';
    const endTime = payload.end_time || '10:00';
    const startDt = `${payload.session_date}T${startTime}`;
    const endDt = endTime && payload.session_date ? `${payload.session_date}T${endTime}` : null;
    const eventType = payload.plan_id ? 'plan_training' : 'training';
    const eventColor = eventType === 'plan_training' ? '#8b5cf6' : '#2563eb';

    const sessInfo = db.prepare(`
      INSERT INTO sessions (team_id, discipline_id, plan_id, session_date, location, title, note)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      teamId,
      payload.discipline_id ?? null,
      payload.plan_id ?? null,
      payload.session_date,
      payload.location ?? null,
      payload.title ?? null,
      payload.note ?? null,
    );
    const sessionId = sessInfo.lastInsertRowid;

    // Also create a schedule_event so this session appears on the calendar.
    db.prepare(`
      INSERT INTO schedule_events (team_id, event_type, title, start_datetime, end_datetime, location, plan_id, discipline_id, session_id, color, note)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      teamId, eventType,
      payload.title || `Buổi tập ngày ${payload.session_date}`,
      startDt, endDt,
      payload.location ?? null,
      payload.plan_id ?? null,
      payload.discipline_id ?? null,
      sessionId,
      eventColor,
      payload.note ?? null,
    );

    return db.prepare(`SELECT s.*, ? AS start_datetime, ? AS end_datetime FROM sessions s WHERE s.id = ?`)
      .get(startDt, endDt, sessionId);
  };

  // Update session + sync linked schedule event
  h['teams:updateSession'] = (sessionId: number, payload: Record<string, any>) => {
    const existing = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(sessionId) as Record<string, any> | undefined;
    if (!existing) return null;

    const cols = [
      'title', 'session_date', 'discipline_id', 'plan_id', 'location', 'note', 'score_columns_json',
    ] as const;
    const setParts: string[] = [];
    const values: any[] = [];
    for (const c of cols) {
      if (c in payload) {
        setParts.push(`${c} = ?`);
        values.push(payload[c] ?? null);
      }
    }
    if (setParts.length) {
      db.prepare(`UPDATE sessions SET ${setParts.join(', ')} WHERE id = ?`).run(...values, sessionId);
    }

    const updated = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(sessionId) as Record<string, any>;
    const ev = db.prepare(`SELECT id, start_datetime, end_datetime FROM schedule_events WHERE session_id = ?`)
      .get(sessionId) as { id: number; start_datetime: string; end_datetime: string | null } | undefined;

    let startTime = payload.start_time as string | undefined;
    let endTime = payload.end_time as string | undefined;
    if (!startTime && ev?.start_datetime?.length >= 16) {
      startTime = ev.start_datetime.slice(11, 16);
    }
    if (!endTime && ev?.end_datetime?.length >= 16) {
      endTime = ev.end_datetime.slice(11, 16);
    }
    startTime = startTime ?? '08:00';
    endTime = endTime ?? '10:00';
    const sessionDate = updated.session_date;
    const startDt = `${sessionDate}T${startTime}`;
    const endDt = endTime ? `${sessionDate}T${endTime}` : null;
    const eventType = updated.plan_id ? 'plan_training' : 'training';
    const eventColor = eventType === 'plan_training' ? '#8b5cf6' : '#2563eb';

    const shouldSyncSchedule = ev && (
      'start_time' in payload || 'end_time' in payload || 'session_date' in payload
      || 'title' in payload || 'plan_id' in payload || 'discipline_id' in payload
      || 'location' in payload || 'note' in payload
    );

    if (shouldSyncSchedule) {
      db.prepare(`
        UPDATE schedule_events SET
          team_id = ?, event_type = ?, title = ?, start_datetime = ?, end_datetime = ?,
          location = ?, plan_id = ?, discipline_id = ?, color = ?, note = ?
        WHERE session_id = ?
      `).run(
        updated.team_id, eventType,
        updated.title || `Buổi tập ngày ${sessionDate}`,
        startDt, endDt,
        updated.location ?? null,
        updated.plan_id ?? null,
        updated.discipline_id ?? null,
        eventColor,
        updated.note ?? null,
        sessionId,
      );
    }

    return db.prepare(`
      SELECT s.*, sev.start_datetime, sev.end_datetime
      FROM sessions s
      LEFT JOIN schedule_events sev ON sev.session_id = s.id
      WHERE s.id = ?
    `).get(sessionId);
  };

  // ---- Sessions enriched list (with team name) ----
  h['sessions:listDetailed'] = (filter?: Record<string, any>) => {
    let sql = `
      SELECT s.*, d.name AS discipline_name, t.name AS team_name, tp.title AS plan_title,
        sev.start_datetime, sev.end_datetime, sev.color
      FROM sessions s
      LEFT JOIN disciplines d ON d.id = s.discipline_id
      LEFT JOIN teams t ON t.id = s.team_id
      LEFT JOIN training_plans tp ON tp.id = s.plan_id
      LEFT JOIN schedule_events sev ON sev.session_id = s.id
    `;
    const where: string[] = [];
    const params: any[] = [];
    if (filter?.team_id) {
      where.push(`s.team_id = ?`);
      params.push(filter.team_id);
    }
    if (where.length) sql += ` WHERE ${where.join(' AND ')}`;
    sql += ` ORDER BY s.session_date DESC, s.id DESC`;
    return db.prepare(sql).all(...params);
  };

  // ---- Athletes not yet in a team (for the "add member" picker) ----
  h['teams:availableAthletes'] = (teamId: number) => {
    return db.prepare(`
      SELECT a.id, a.full_name, a.avatar_path
      FROM athletes a
      WHERE a.status = 'active'
        AND a.id NOT IN (SELECT athlete_id FROM team_members WHERE team_id = ?)
      ORDER BY a.full_name COLLATE NOCASE ASC
    `).all(teamId);
  };

  // ---- Team activity log ----
  function logTeamActivity(teamId: number, action: string, detail?: string | null, meta?: Record<string, unknown>) {
    db.prepare(`
      INSERT INTO team_activity_log (team_id, action, detail, meta_json) VALUES (?, ?, ?, ?)
    `).run(teamId, action, detail ?? null, meta ? JSON.stringify(meta) : null);
  }

  const baseTeamsUpdate = h['teams:update'];
  h['teams:update'] = (id: number, payload: Record<string, any>) => {
    const before = db.prepare(`SELECT name, description, status, season_goals, coach_notes FROM teams WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    const result = baseTeamsUpdate(id, payload);
    db.prepare(`UPDATE teams SET updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(id);
    const changes: string[] = [];
    for (const key of ['name', 'description', 'status', 'season_goals', 'coach_notes']) {
      if (key in payload && before && String(before[key] ?? '') !== String(payload[key] ?? '')) {
        if (key === 'name') changes.push('đổi tên');
        else if (key === 'description') changes.push('cập nhật mô tả');
        else if (key === 'status') changes.push(`trạng thái → ${payload.status}`);
        else if (key === 'season_goals') changes.push('cập nhật mục tiêu mùa giải');
        else if (key === 'coach_notes') changes.push('cập nhật ghi chú HLv');
      }
    }
    if (changes.length) logTeamActivity(id, 'updated', changes.join(', '));
    return result;
  };

  const baseSetCaptain = h['teams:setCaptain'];
  h['teams:setCaptain'] = (teamId: number, athleteId: number) => {
    const athlete = db.prepare(`SELECT full_name FROM athletes WHERE id = ?`).get(athleteId) as { full_name: string } | undefined;
    const result = baseSetCaptain(teamId, athleteId);
    if (result && athlete) logTeamActivity(teamId, 'captain_changed', `Đội trưởng: ${athlete.full_name}`, { athlete_id: athleteId });
    return result;
  };

  const baseAddMember = h['teams:addMember'];
  h['teams:addMember'] = (teamId: number, athleteId: number, role?: string) => {
    const athlete = db.prepare(`SELECT full_name FROM athletes WHERE id = ?`).get(athleteId) as { full_name: string } | undefined;
    const existed = db.prepare(`SELECT id FROM team_members WHERE team_id = ? AND athlete_id = ?`).get(teamId, athleteId);
    const result = baseAddMember(teamId, athleteId, role);
    if (athlete && !existed) logTeamActivity(teamId, 'member_added', `Thêm ${athlete.full_name}`, { athlete_id: athleteId });
    return result;
  };

  const baseRemoveMember = h['teams:removeMember'];
  h['teams:removeMember'] = (teamId: number, athleteId: number) => {
    const athlete = db.prepare(`SELECT full_name FROM athletes WHERE id = ?`).get(athleteId) as { full_name: string } | undefined;
    const result = baseRemoveMember(teamId, athleteId);
    if (athlete) logTeamActivity(teamId, 'member_removed', `Gỡ ${athlete.full_name}`, { athlete_id: athleteId });
    return result;
  };

  h['teams:activityLog'] = (teamId: number) => {
    return db.prepare(`
      SELECT * FROM team_activity_log WHERE team_id = ? ORDER BY created_at DESC, id DESC LIMIT 200
    `).all(teamId);
  };

  h['teams:scheduleEvents'] = (teamId: number) => {
    return db.prepare(`
      SELECT se.*,
        d.name AS discipline_name,
        tp.title AS plan_title,
        (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = se.team_id) AS member_count,
        (SELECT COUNT(*) FROM session_records sr WHERE sr.session_id = se.session_id) AS record_count,
        (SELECT COUNT(*) FROM session_records sr
          WHERE sr.session_id = se.session_id AND sr.performance_score IS NOT NULL) AS scored_count,
        (SELECT COUNT(*) FROM session_records sr
          WHERE sr.session_id = se.session_id
            AND sr.coach_comment IS NOT NULL AND TRIM(sr.coach_comment) != '') AS commented_count,
        (SELECT COUNT(*) FROM session_records sr
          JOIN sessions s ON s.id = sr.session_id
          WHERE s.id = se.session_id AND sr.attendance_status IN ('present', 'late')) AS present_count,
        (SELECT COUNT(*) FROM session_records sr
          JOIN sessions s ON s.id = sr.session_id
          WHERE s.id = se.session_id) AS total_attendance
      FROM schedule_events se
      LEFT JOIN disciplines d ON d.id = se.discipline_id
      LEFT JOIN training_plans tp ON tp.id = se.plan_id
      WHERE se.team_id = ?
      ORDER BY se.start_datetime ASC
    `).all(teamId);
  };

  h['teams:alerts'] = (teamId: number) => {
    const alerts: { type: string; athlete_id: number; athlete_name: string; message: string; severity: string }[] = [];

    const inactive = db.prepare(`
      SELECT tm.athlete_id, a.full_name
      FROM team_members tm
      JOIN athletes a ON a.id = tm.athlete_id
      WHERE tm.team_id = ? AND a.status IS NOT NULL AND a.status != 'active'
    `).all(teamId) as { athlete_id: number; full_name: string }[];
    for (const r of inactive) {
      alerts.push({
        type: 'inactive', athlete_id: r.athlete_id, athlete_name: r.full_name,
        message: 'VĐV đang ở trạng thái nghỉ / không hoạt động', severity: 'warning',
      });
    }

    const injuries = db.prepare(`
      SELECT tm.athlete_id, a.full_name, ah.injury_status
      FROM team_members tm
      JOIN athletes a ON a.id = tm.athlete_id
      JOIN athlete_health ah ON ah.athlete_id = a.id
      WHERE tm.team_id = ?
        AND ah.id = (SELECT id FROM athlete_health WHERE athlete_id = a.id ORDER BY recorded_at DESC LIMIT 1)
        AND ah.injury_status IS NOT NULL AND ah.injury_status != '' AND ah.injury_status NOT IN ('none', 'healthy', 'ok', 'bình thường')
    `).all(teamId) as { athlete_id: number; full_name: string; injury_status: string }[];
    for (const r of injuries) {
      alerts.push({
        type: 'injury', athlete_id: r.athlete_id, athlete_name: r.full_name,
        message: `Chấn thương / sức khỏe: ${r.injury_status}`, severity: 'danger',
      });
    }

    const lowAtt = db.prepare(`
      SELECT a.id AS athlete_id, a.full_name,
        CASE WHEN COUNT(sr.id) > 0
          THEN ROUND(100.0 * SUM(CASE WHEN sr.attendance_status IN ('present', 'late') THEN 1 ELSE 0 END) / COUNT(sr.id), 0)
          ELSE 100 END AS rate
      FROM team_members tm
      JOIN athletes a ON a.id = tm.athlete_id
      LEFT JOIN session_records sr ON sr.athlete_id = a.id
      LEFT JOIN sessions s ON s.id = sr.session_id AND s.team_id = tm.team_id AND s.session_date >= date('now', '-30 days')
      WHERE tm.team_id = ?
      GROUP BY a.id
      HAVING rate < 70 AND COUNT(sr.id) >= 2
    `).all(teamId) as { athlete_id: number; full_name: string; rate: number }[];
    for (const r of lowAtt) {
      alerts.push({
        type: 'low_attendance', athlete_id: r.athlete_id, athlete_name: r.full_name,
        message: `Điểm danh 30 ngày qua chỉ ${r.rate}%`, severity: 'warning',
      });
    }

    const absentStreak = db.prepare(`
      WITH recent AS (
        SELECT s.id AS session_id, s.session_date,
          ROW_NUMBER() OVER (ORDER BY s.session_date DESC, s.id DESC) AS rn
        FROM sessions s WHERE s.team_id = ? ORDER BY s.session_date DESC LIMIT 3
      ),
      last_two AS (SELECT session_id FROM recent WHERE rn <= 2)
      SELECT tm.athlete_id, a.full_name, COUNT(*) AS absent_count
      FROM team_members tm
      JOIN athletes a ON a.id = tm.athlete_id
      JOIN session_records sr ON sr.athlete_id = tm.athlete_id
      JOIN last_two lt ON lt.session_id = sr.session_id
      WHERE tm.team_id = ? AND sr.attendance_status = 'absent'
      GROUP BY tm.athlete_id
      HAVING absent_count >= 2
    `).all(teamId, teamId) as { athlete_id: number; full_name: string }[];
    for (const r of absentStreak) {
      alerts.push({
        type: 'absent_streak', athlete_id: r.athlete_id, athlete_name: r.full_name,
        message: 'Vắng 2 buổi tập gần nhất', severity: 'danger',
      });
    }

    return alerts;
  };

  h['teams:compareAthletes'] = (teamId: number, athleteIds: number[]) => {
    if (!athleteIds.length) return [];
    const placeholders = athleteIds.map(() => '?').join(', ');
    return db.prepare(`
      SELECT
        tm.athlete_id, a.full_name, tm.role, a.status,
        ROUND(AVG(sr.performance_score), 1) AS avg_score,
        MAX(sr.performance_score) AS best_score,
        COUNT(DISTINCT s.id) AS session_count,
        CASE WHEN COUNT(sr.id) > 0
          THEN ROUND(100.0 * SUM(CASE WHEN sr.attendance_status IN ('present', 'late') THEN 1 ELSE 0 END) / COUNT(sr.id), 0)
          ELSE 0 END AS attendance_rate,
        (SELECT MAX(s2.session_date) FROM sessions s2
          JOIN session_records sr2 ON sr2.session_id = s2.id
          WHERE s2.team_id = tm.team_id AND sr2.athlete_id = tm.athlete_id) AS last_session_date,
        (SELECT ah.injury_status FROM athlete_health ah
          WHERE ah.athlete_id = tm.athlete_id ORDER BY ah.recorded_at DESC LIMIT 1) AS injury_status,
        (SELECT d.name FROM sessions s3
          JOIN disciplines d ON d.id = s3.discipline_id
          JOIN session_records sr3 ON sr3.session_id = s3.id
          WHERE s3.team_id = tm.team_id AND sr3.athlete_id = tm.athlete_id AND sr3.performance_score IS NOT NULL
          GROUP BY d.id ORDER BY AVG(sr3.performance_score) DESC LIMIT 1) AS main_discipline
      FROM team_members tm
      JOIN athletes a ON a.id = tm.athlete_id
      LEFT JOIN session_records sr ON sr.athlete_id = tm.athlete_id
      LEFT JOIN sessions s ON s.id = sr.session_id AND s.team_id = tm.team_id
      WHERE tm.team_id = ? AND tm.athlete_id IN (${placeholders})
      GROUP BY tm.athlete_id
      ORDER BY a.full_name COLLATE NOCASE ASC
    `).all(teamId, ...athleteIds);
  };

  h['teams:reportData'] = (teamId: number) => {
    const team = h['teams:getDetail'](teamId);
    if (!team) return null;
    const members = h['teams:members'](teamId);
    const dashboard = h['analytics:teamDashboard'](teamId);
    const sessions = h['teams:sessions'](teamId);
    const alerts = h['teams:alerts'](teamId);
    return { team, members, memberStats: dashboard.memberScores, sessions, alerts };
  };

  h['teams:duplicate'] = (teamId: number, payload: { name: string; copyMembers?: boolean }) => {
    return db.transaction(() => {
      const src = db.prepare(`SELECT * FROM teams WHERE id = ?`).get(teamId) as Record<string, any> | undefined;
      if (!src) throw new Error('Không tìm thấy đội');

      const info = db.prepare(`
        INSERT INTO teams (name, description, status, season_goals, coach_notes)
        VALUES (?, ?, ?, ?, ?)
      `).run(
        payload.name,
        `Sao chép từ: ${src.name}`,
        src.status ?? 'active',
        src.season_goals ?? null,
        src.coach_notes ?? null,
      );
      const newId = info.lastInsertRowid as number;
      const discMap = new Map<number, number>();

      const discs = db.prepare(`SELECT * FROM disciplines WHERE team_id = ?`).all(teamId) as Record<string, any>[];
      const insDisc = db.prepare(`
        INSERT INTO disciplines (team_id, name, distance_m, series_count, shots_per_series, max_score, scoring_type, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const d of discs) {
        const r = insDisc.run(newId, d.name, d.distance_m, d.series_count, d.shots_per_series, d.max_score, d.scoring_type, d.is_active ?? 1);
        discMap.set(d.id, r.lastInsertRowid as number);
      }

      const forms = db.prepare(`SELECT * FROM score_forms WHERE team_id = ?`).all(teamId) as { id: number; title: string; note: string | null }[];
      const formMap = new Map<number, number>();
      const insForm = db.prepare(`INSERT INTO score_forms (team_id, title, note) VALUES (?, ?, ?)`);
      const insCol = db.prepare(`
        INSERT INTO team_score_columns (form_id, team_id, name, max_score, display_order) VALUES (?, ?, ?, ?, ?)
      `);
      for (const f of forms) {
        const r = insForm.run(newId, f.title, f.note);
        const newFormId = r.lastInsertRowid as number;
        formMap.set(f.id, newFormId);
        const cols = db.prepare(`SELECT * FROM team_score_columns WHERE form_id = ? ORDER BY display_order, id`).all(f.id) as Record<string, any>[];
        for (const c of cols) {
          insCol.run(newFormId, newId, c.name, c.max_score, c.display_order ?? 0);
        }
      }

      const plans = db.prepare(`SELECT * FROM training_plans WHERE team_id = ?`).all(teamId) as Record<string, any>[];
      const insPlan = db.prepare(`
        INSERT INTO training_plans (team_id, title, content, discipline_id, tags) VALUES (?, ?, ?, ?, ?)
      `);
      for (const p of plans) {
        const newDiscId = p.discipline_id ? discMap.get(p.discipline_id) ?? null : null;
        insPlan.run(newId, p.title, p.content, newDiscId, p.tags);
      }

      const periods = db.prepare(`SELECT * FROM plans_period WHERE team_id = ?`).all(teamId) as Record<string, any>[];
      const insPeriod = db.prepare(`
        INSERT INTO plans_period (team_id, period_type, period_start, period_end, title, content) VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const p of periods) {
        insPeriod.run(newId, p.period_type, p.period_start, p.period_end, p.title, p.content);
      }

      if (payload.copyMembers) {
        const mems = db.prepare(`SELECT athlete_id, role FROM team_members WHERE team_id = ?`).all(teamId) as { athlete_id: number; role: string }[];
        const insMem = db.prepare(`INSERT INTO team_members (team_id, athlete_id, role) VALUES (?, ?, ?)`);
        for (const m of mems) {
          insMem.run(newId, m.athlete_id, m.role === 'captain' ? 'captain' : 'member');
        }
      }

      logTeamActivity(newId, 'created', `Sao chép từ đội "${src.name}"`, { source_team_id: teamId, copy_members: !!payload.copyMembers });
      return { id: newId };
    })();
  };

  return h;
}
