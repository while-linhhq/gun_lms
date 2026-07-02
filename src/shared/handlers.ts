// Shared DB abstraction + IPC handler logic.
//
// Single source of truth for the data layer. Both the Electron main process
// (better-sqlite3) and the browser test harness (sql.js shim) implement the
// DbLike interface, so the exact same handler + seed logic runs in both.
//
// Electron-only handlers (file system, dialogs, app metadata) are NOT here —
// they live in the main process and get browser stubs in the test harness.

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
  crud('classes', 'classes', ['name', 'description']);
  crud('athletes', 'athletes', [
    'class_id', 'full_name', 'dob', 'gender', 'phone',
    'avatar_path', 'join_date', 'status', 'notes',
  ]);
  crud('disciplines', 'disciplines', [
    'class_id', 'name', 'distance_m', 'series_count',
    'shots_per_series', 'max_score', 'scoring_type', 'is_active',
  ]);
  crud('trainingPlans', 'training_plans', [
    'class_id', 'title', 'content', 'discipline_id', 'tags',
  ]);
  crud('plansPeriod', 'plans_period', [
    'class_id', 'period_type', 'period_start', 'period_end', 'title', 'content',
  ]);
  crud('scheduleEvents', 'schedule_events', [
    'class_id', 'event_type', 'title', 'start_datetime', 'end_datetime',
    'location', 'plan_id', 'discipline_id', 'session_id', 'color', 'note',
  ]);
  crud('technicalErrors', 'technical_errors', [
    'name', 'category', 'description', 'is_active',
  ]);
  crud('resources', 'resources', [
    'class_id', 'name', 'resource_type', 'unit', 'current_qty', 'min_qty', 'note',
  ]);
  crud('coachJournal', 'coach_journal', [
    'session_id', 'journal_date', 'content', 'mood', 'tags',
  ]);
  crud('athletePsychology', 'athlete_psychology', [
    'athlete_id', 'assessed_at', 'confidence', 'anxiety', 'focus', 'motivation', 'note',
  ]);
  crud('athleteHealth', 'athlete_health', [
    'athlete_id', 'recorded_at', 'height', 'weight', 'resting_hr',
    'vision_left', 'vision_right', 'injury_status', 'health_note',
  ]);
  crud('sessions', 'sessions', [
    'class_id', 'discipline_id', 'plan_id', 'session_date', 'location', 'title', 'note',
  ]);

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
    const athletes = db.prepare(`
      SELECT a.*, c.name AS class_name
      FROM athletes a
      LEFT JOIN classes c ON c.id = a.class_id
      ORDER BY a.full_name COLLATE NOCASE ASC
    `).all() as any[];

    return athletes.map((a) => {
      const stat = db.prepare(`
        SELECT
          COUNT(*) AS total_records,
          SUM(CASE WHEN attendance_status IN ('present','late') THEN 1 ELSE 0 END) AS present,
          ROUND(AVG(performance_score), 1) AS avg_score,
          MAX(performance_score) AS best_score
        FROM session_records
        WHERE athlete_id = ?
      `).get(a.id) as {
        total_records: number; present: number | null;
        avg_score: number | null; best_score: number | null;
      };

      // Last score + main discipline (most sessions).
      const mainDisc = db.prepare(`
        SELECT d.name AS discipline_name, COUNT(*) AS n
        FROM session_records sr
        JOIN sessions s ON s.id = sr.session_id
        JOIN disciplines d ON d.id = s.discipline_id
        WHERE sr.athlete_id = ?
        GROUP BY d.id ORDER BY n DESC LIMIT 1
      `).get(a.id) as { discipline_name: string; n: number } | undefined;

      // Declining flag: last 3 scores strictly descending.
      const recent = (db.prepare(`
        SELECT sr.performance_score AS score
        FROM session_records sr
        JOIN sessions s ON s.id = sr.session_id
        WHERE sr.athlete_id = ? AND sr.performance_score IS NOT NULL
        ORDER BY s.session_date DESC, s.id DESC LIMIT 3
      `).all(a.id) as { score: number }[]).map((r) => r.score);
      const declining = recent.length === 3 && recent[0] < recent[1] && recent[1] < recent[2];

      const total = stat.total_records || 0;
      const attendanceRate = total ? +(((stat.present ?? 0) / total) * 100).toFixed(0) : 0;

      return {
        ...a,
        class_name: a.class_name ?? null,
        session_count: total,
        attendance_rate: attendanceRate,
        avg_score: stat.avg_score ?? null,
        best_score: stat.best_score ?? null,
        last_score: recent[0] ?? null,
        main_discipline: mainDisc?.discipline_name ?? null,
        declining,
      };
    });
  };

  // Full profile aggregate for the detail header.
  h['athletes:profile'] = (athleteId: number) => {
    const athlete = db.prepare(`
      SELECT a.*, c.name AS class_name
      FROM athletes a
      LEFT JOIN classes c ON c.id = a.class_id
      WHERE a.id = ?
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

    const disciplines = db.prepare(`SELECT id FROM disciplines WHERE is_active = 1`).all() as { id: number }[];
    const allTrends: any[] = [];
    for (const d of disciplines) {
      const athletes = db.prepare(`
        SELECT DISTINCT a.id, a.full_name
        FROM athletes a
        JOIN session_records sr ON sr.athlete_id = a.id
        JOIN sessions s ON s.id = sr.session_id
        WHERE s.discipline_id = ? AND sr.performance_score IS NOT NULL
      `).all(d.id) as { id: number; full_name: string }[];
      const discName = (db.prepare(`SELECT name FROM disciplines WHERE id = ?`).get(d.id) as { name: string } | undefined)?.name ?? '';
      for (const a of athletes) {
        const scores = (db.prepare(`
          SELECT sr.performance_score AS score
          FROM session_records sr
          JOIN sessions s ON s.id = sr.session_id
          WHERE sr.athlete_id = ? AND s.discipline_id = ? AND sr.performance_score IS NOT NULL
          ORDER BY s.session_date ASC, s.id ASC
        `).all(a.id, d.id) as { score: number }[]).map((r) => r.score);
        if (scores.length < 2) continue;
        const delta = +(scores[scores.length - 1] - scores[0]).toFixed(2);
        const last10 = scores.slice(-10);
        const avg10 = +(last10.reduce((s, v) => s + v, 0) / last10.length).toFixed(2);
        allTrends.push({
          athlete_id: a.id, full_name: a.full_name,
          discipline_id: d.id, discipline_name: discName,
          first_score: scores[0], last_score: scores[scores.length - 1],
          delta, avg_last10: avg10, points: [], declining3: false,
        });
      }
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

  return h;
}
