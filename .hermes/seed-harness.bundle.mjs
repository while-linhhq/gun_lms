// .hermes/seed-harness.ts
import initSqlJs from "sql.js";

// src/shared/ddl.ts
var SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS athletes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  dob TEXT, gender TEXT, phone TEXT,
  avatar_path TEXT, join_date TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS team_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member',
  joined_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  UNIQUE(team_id, athlete_id)
);
CREATE TABLE IF NOT EXISTS athlete_psychology (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  assessed_at TEXT NOT NULL,
  confidence INTEGER, anxiety INTEGER, focus INTEGER, motivation INTEGER,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS athlete_health (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  recorded_at TEXT NOT NULL,
  height REAL, weight REAL, resting_hr INTEGER,
  vision_left TEXT, vision_right TEXT,
  injury_status TEXT, health_note TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS athlete_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  title TEXT NOT NULL, file_path TEXT NOT NULL, doc_type TEXT,
  uploaded_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS disciplines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  distance_m INTEGER, series_count INTEGER, shots_per_series INTEGER,
  max_score REAL,
  scoring_type TEXT NOT NULL DEFAULT 'integer',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS training_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
  title TEXT NOT NULL, content TEXT,
  discipline_id INTEGER REFERENCES disciplines(id) ON DELETE SET NULL,
  tags TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
  discipline_id INTEGER REFERENCES disciplines(id) ON DELETE SET NULL,
  plan_id INTEGER REFERENCES training_plans(id) ON DELETE SET NULL,
  session_date TEXT NOT NULL,
  location TEXT, title TEXT, note TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS session_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  attendance_status TEXT NOT NULL DEFAULT 'present',
  late_minutes INTEGER DEFAULT 0,
  performance_score REAL,
  score_detail_json TEXT,
  live_ammo INTEGER DEFAULT 0,
  dry_fire INTEGER DEFAULT 0,
  confirm_photo_path TEXT,
  coach_comment TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS technical_errors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, category TEXT, description TEXT,
  is_active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS record_errors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_record_id INTEGER NOT NULL REFERENCES session_records(id) ON DELETE CASCADE,
  error_id INTEGER NOT NULL REFERENCES technical_errors(id) ON DELETE CASCADE,
  severity TEXT DEFAULT 'medium',
  note TEXT
);
CREATE TABLE IF NOT EXISTS error_plan_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  error_id INTEGER NOT NULL REFERENCES technical_errors(id) ON DELETE CASCADE,
  plan_id INTEGER NOT NULL REFERENCES training_plans(id) ON DELETE CASCADE,
  note TEXT
);
CREATE TABLE IF NOT EXISTS plans_period (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
  period_type TEXT NOT NULL,
  period_start TEXT NOT NULL, period_end TEXT,
  title TEXT NOT NULL, content TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS schedule_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL DEFAULT 'training',
  title TEXT NOT NULL,
  start_datetime TEXT NOT NULL, end_datetime TEXT,
  location TEXT,
  plan_id INTEGER REFERENCES training_plans(id) ON DELETE SET NULL,
  discipline_id INTEGER REFERENCES disciplines(id) ON DELETE SET NULL,
  session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL,
  color TEXT, note TEXT
);
CREATE TABLE IF NOT EXISTS resources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  resource_type TEXT NOT NULL DEFAULT 'ammo',
  unit TEXT,
  current_qty REAL NOT NULL DEFAULT 0,
  min_qty REAL DEFAULT 0,
  note TEXT
);
CREATE TABLE IF NOT EXISTS resource_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  resource_id INTEGER NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  txn_type TEXT NOT NULL,
  quantity REAL NOT NULL,
  session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL,
  txn_date TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  note TEXT
);
CREATE TABLE IF NOT EXISTS coach_journal (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER REFERENCES sessions(id) ON DELETE SET NULL,
  journal_date TEXT NOT NULL,
  content TEXT NOT NULL,
  mood TEXT, tags TEXT,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE INDEX IF NOT EXISTS idx_team_members_team ON team_members(team_id);
CREATE INDEX IF NOT EXISTS idx_team_members_athlete ON team_members(athlete_id);
CREATE INDEX IF NOT EXISTS idx_sessions_team ON sessions(team_id);
CREATE INDEX IF NOT EXISTS idx_sessions_date ON sessions(session_date);
CREATE INDEX IF NOT EXISTS idx_srec_session ON session_records(session_id);
CREATE INDEX IF NOT EXISTS idx_srec_athlete ON session_records(athlete_id);
CREATE INDEX IF NOT EXISTS idx_sched_team ON schedule_events(team_id);
CREATE INDEX IF NOT EXISTS idx_restxn_res ON resource_transactions(resource_id);
`;

// src/shared/handlers.ts
function createHandlers(db2) {
  const h2 = {};
  function crud(entity, table, columns) {
    h2[`${entity}:list`] = (filter) => {
      let sql = `SELECT * FROM ${table}`;
      const where = [];
      const params = [];
      if (filter) {
        for (const [k, v] of Object.entries(filter)) {
          if (v === void 0 || v === null)
            continue;
          where.push(`${k} = ?`);
          params.push(v);
        }
      }
      if (where.length)
        sql += ` WHERE ${where.join(" AND ")}`;
      sql += ` ORDER BY id DESC`;
      return db2.prepare(sql).all(...params);
    };
    h2[`${entity}:get`] = (id) => {
      return db2.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
    };
    h2[`${entity}:create`] = (payload) => {
      const cols = columns.filter((c) => c in payload);
      const placeholders = cols.map(() => "?").join(", ");
      const values = cols.map((c) => payload[c]);
      const info = db2.prepare(`INSERT INTO ${table} (${cols.join(", ")}) VALUES (${placeholders})`).run(...values);
      return db2.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(info.lastInsertRowid);
    };
    h2[`${entity}:update`] = (id, payload) => {
      const cols = columns.filter((c) => c in payload);
      if (!cols.length)
        return db2.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
      const setClause = cols.map((c) => `${c} = ?`).join(", ");
      const values = cols.map((c) => payload[c]);
      db2.prepare(`UPDATE ${table} SET ${setClause} WHERE id = ?`).run(...values, id);
      return db2.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
    };
    h2[`${entity}:delete`] = (id) => {
      db2.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
      return { id };
    };
  }
  crud("teams", "teams", ["name", "description", "status"]);
  crud("athletes", "athletes", [
    "full_name",
    "dob",
    "gender",
    "phone",
    "avatar_path",
    "join_date",
    "status",
    "notes"
  ]);
  crud("disciplines", "disciplines", [
    "name",
    "distance_m",
    "series_count",
    "shots_per_series",
    "max_score",
    "scoring_type",
    "is_active"
  ]);
  crud("trainingPlans", "training_plans", [
    "team_id",
    "title",
    "content",
    "discipline_id",
    "tags"
  ]);
  crud("plansPeriod", "plans_period", [
    "team_id",
    "period_type",
    "period_start",
    "period_end",
    "title",
    "content"
  ]);
  crud("scheduleEvents", "schedule_events", [
    "team_id",
    "event_type",
    "title",
    "start_datetime",
    "end_datetime",
    "location",
    "plan_id",
    "discipline_id",
    "session_id",
    "color",
    "note"
  ]);
  crud("technicalErrors", "technical_errors", [
    "name",
    "category",
    "description",
    "is_active"
  ]);
  crud("resources", "resources", [
    "team_id",
    "name",
    "resource_type",
    "unit",
    "current_qty",
    "min_qty",
    "note"
  ]);
  crud("coachJournal", "coach_journal", [
    "session_id",
    "journal_date",
    "content",
    "mood",
    "tags"
  ]);
  crud("athletePsychology", "athlete_psychology", [
    "athlete_id",
    "assessed_at",
    "confidence",
    "anxiety",
    "focus",
    "motivation",
    "note"
  ]);
  crud("athleteHealth", "athlete_health", [
    "athlete_id",
    "recorded_at",
    "height",
    "weight",
    "resting_hr",
    "vision_left",
    "vision_right",
    "injury_status",
    "health_note"
  ]);
  crud("sessions", "sessions", [
    "team_id",
    "discipline_id",
    "plan_id",
    "session_date",
    "location",
    "title",
    "note"
  ]);
  h2["sessionRecords:listBySession"] = (sessionId) => {
    return db2.prepare(`
      SELECT sr.*, a.full_name AS athlete_name
      FROM session_records sr
      JOIN athletes a ON a.id = sr.athlete_id
      WHERE sr.session_id = ?
      ORDER BY a.full_name
    `).all(sessionId);
  };
  h2["sessionRecords:save"] = (payload) => {
    const tx = db2.transaction((p) => {
      let recordId = p.id;
      if (recordId) {
        db2.prepare(`
          UPDATE session_records SET
            attendance_status = ?, late_minutes = ?, performance_score = ?,
            score_detail_json = ?, live_ammo = ?, dry_fire = ?,
            confirm_photo_path = ?, coach_comment = ?
          WHERE id = ?
        `).run(
          p.attendance_status ?? "present",
          p.late_minutes ?? 0,
          p.performance_score ?? null,
          p.score_detail_json ?? null,
          p.live_ammo ?? 0,
          p.dry_fire ?? 0,
          p.confirm_photo_path ?? null,
          p.coach_comment ?? null,
          recordId
        );
      } else {
        const info = db2.prepare(`
          INSERT INTO session_records
            (session_id, athlete_id, attendance_status, late_minutes,
             performance_score, score_detail_json, live_ammo, dry_fire,
             confirm_photo_path, coach_comment)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          p.session_id,
          p.athlete_id,
          p.attendance_status ?? "present",
          p.late_minutes ?? 0,
          p.performance_score ?? null,
          p.score_detail_json ?? null,
          p.live_ammo ?? 0,
          p.dry_fire ?? 0,
          p.confirm_photo_path ?? null,
          p.coach_comment ?? null
        );
        recordId = info.lastInsertRowid;
      }
      if (Array.isArray(p.errors)) {
        db2.prepare(`DELETE FROM record_errors WHERE session_record_id = ?`).run(recordId);
        const ins = db2.prepare(`
          INSERT INTO record_errors (session_record_id, error_id, severity, note)
          VALUES (?, ?, ?, ?)
        `);
        for (const e of p.errors) {
          ins.run(recordId, e.error_id, e.severity ?? "medium", e.note ?? null);
        }
      }
      return db2.prepare(`SELECT * FROM session_records WHERE id = ?`).get(recordId);
    });
    return tx(payload);
  };
  h2["sessionRecords:errors"] = (recordId) => {
    return db2.prepare(`
      SELECT re.*, te.name AS error_name
      FROM record_errors re
      JOIN technical_errors te ON te.id = re.error_id
      WHERE re.session_record_id = ?
    `).all(recordId);
  };
  h2["resourceTxn:list"] = (resourceId) => {
    if (resourceId) {
      return db2.prepare(
        `SELECT * FROM resource_transactions WHERE resource_id = ? ORDER BY id DESC`
      ).all(resourceId);
    }
    return db2.prepare(`SELECT * FROM resource_transactions ORDER BY id DESC`).all();
  };
  h2["resourceTxn:create"] = (payload) => {
    const tx = db2.transaction((p) => {
      const info = db2.prepare(`
        INSERT INTO resource_transactions (resource_id, txn_type, quantity, session_id, note)
        VALUES (?, ?, ?, ?, ?)
      `).run(p.resource_id, p.txn_type, p.quantity, p.session_id ?? null, p.note ?? null);
      const delta = p.txn_type === "out" ? -Math.abs(p.quantity) : p.txn_type === "in" ? Math.abs(p.quantity) : p.quantity;
      db2.prepare(`UPDATE resources SET current_qty = current_qty + ? WHERE id = ?`).run(delta, p.resource_id);
      return db2.prepare(`SELECT * FROM resource_transactions WHERE id = ?`).get(info.lastInsertRowid);
    });
    return tx(payload);
  };
  h2["errorPlanLinks:byError"] = (errorId) => {
    return db2.prepare(`
      SELECT epl.*, tp.title AS plan_title
      FROM error_plan_links epl
      JOIN training_plans tp ON tp.id = epl.plan_id
      WHERE epl.error_id = ?
    `).all(errorId);
  };
  h2["errorPlanLinks:link"] = (errorId, planId, note) => {
    const info = db2.prepare(`
      INSERT INTO error_plan_links (error_id, plan_id, note) VALUES (?, ?, ?)
    `).run(errorId, planId, note ?? null);
    return { id: info.lastInsertRowid };
  };
  h2["errorPlanLinks:unlink"] = (id) => {
    db2.prepare(`DELETE FROM error_plan_links WHERE id = ?`).run(id);
    return { id };
  };
  h2["analytics:attendanceByWeek"] = () => {
    const rows = db2.prepare(`
      SELECT
        strftime('%Y-W%W', s.session_date) AS week,
        SUM(CASE WHEN sr.attendance_status = 'present' THEN 1 ELSE 0 END) AS present,
        SUM(CASE WHEN sr.attendance_status = 'absent'  THEN 1 ELSE 0 END) AS absent,
        SUM(CASE WHEN sr.attendance_status = 'late'    THEN 1 ELSE 0 END) AS late
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE s.session_date >= date('now', '-56 days')
      GROUP BY week ORDER BY week ASC
    `).all();
    return rows;
  };
  h2["analytics:ammoByMonth"] = () => {
    const rows = db2.prepare(`
      SELECT
        strftime('%Y-%m', s.session_date) AS month,
        COALESCE(SUM(sr.live_ammo), 0) AS live_ammo,
        COALESCE(SUM(sr.dry_fire),  0) AS dry_fire
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE s.session_date >= date('now', '-180 days')
      GROUP BY month ORDER BY month ASC
    `).all();
    return rows;
  };
  h2["analytics:scoreByDiscipline"] = () => {
    const rows = db2.prepare(`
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
    `).all();
    return rows;
  };
  h2["athletes:listDetailed"] = () => {
    const rows = db2.prepare(`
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
    `).all();
    return rows.map((r) => {
      const total = r.total_records || 0;
      const attendanceRate = total ? +((r.present ?? 0) / total * 100).toFixed(0) : 0;
      const declining = r.r1 !== null && r.r2 !== null && r.r3 !== null && (r.r1 < r.r2 && r.r2 < r.r3);
      const {
        total_records,
        present,
        r1,
        r2,
        r3,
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
        declining
      };
    });
  };
  h2["athletes:profile"] = (athleteId) => {
    const athlete = db2.prepare(`
      SELECT a.*,
        GROUP_CONCAT(t.name, ', ') AS team_names
      FROM athletes a
      LEFT JOIN team_members tm ON tm.athlete_id = a.id
      LEFT JOIN teams t ON t.id = tm.team_id
      WHERE a.id = ?
      GROUP BY a.id
    `).get(athleteId);
    if (!athlete)
      return null;
    const stat = db2.prepare(`
      SELECT
        COUNT(*) AS total_records,
        SUM(CASE WHEN attendance_status IN ('present','late') THEN 1 ELSE 0 END) AS present,
        SUM(CASE WHEN attendance_status = 'absent' THEN 1 ELSE 0 END) AS absent,
        SUM(CASE WHEN attendance_status = 'late' THEN 1 ELSE 0 END) AS late,
        ROUND(AVG(performance_score), 1) AS avg_score,
        MAX(performance_score) AS best_score,
        COALESCE(SUM(live_ammo), 0) AS total_ammo
      FROM session_records WHERE athlete_id = ?
    `).get(athleteId);
    const byDiscipline = db2.prepare(`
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
    `).all(athleteId);
    const latestPsych = db2.prepare(`
      SELECT * FROM athlete_psychology WHERE athlete_id = ? ORDER BY assessed_at DESC LIMIT 1
    `).get(athleteId);
    const latestHealth = db2.prepare(`
      SELECT * FROM athlete_health WHERE athlete_id = ? ORDER BY recorded_at DESC LIMIT 1
    `).get(athleteId);
    const total = stat.total_records || 0;
    const attendanceRate = total ? +((stat.present ?? 0) / total * 100).toFixed(0) : 0;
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
        total_ammo: stat.total_ammo
      },
      byDiscipline,
      latestPsych: latestPsych ?? null,
      latestHealth: latestHealth ?? null
    };
  };
  h2["analytics:progress"] = (athleteId, disciplineId) => {
    return db2.prepare(`
      SELECT s.id AS session_id, s.session_date, sr.performance_score AS score
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE sr.athlete_id = ? AND s.discipline_id = ?
        AND sr.performance_score IS NOT NULL
      ORDER BY s.session_date ASC, s.id ASC
    `).all(athleteId, disciplineId);
  };
  h2["analytics:trends"] = (disciplineId) => {
    const athletes = db2.prepare(`
      SELECT DISTINCT a.id, a.full_name
      FROM athletes a
      JOIN session_records sr ON sr.athlete_id = a.id
      JOIN sessions s ON s.id = sr.session_id
      WHERE s.discipline_id = ? AND sr.performance_score IS NOT NULL
    `).all(disciplineId);
    const disc = db2.prepare(`SELECT name FROM disciplines WHERE id = ?`).get(disciplineId);
    return athletes.map((a) => {
      const points = db2.prepare(`
        SELECT s.id AS session_id, s.session_date, sr.performance_score AS score
        FROM session_records sr
        JOIN sessions s ON s.id = sr.session_id
        WHERE sr.athlete_id = ? AND s.discipline_id = ?
          AND sr.performance_score IS NOT NULL
        ORDER BY s.session_date ASC, s.id ASC
      `).all(a.id, disciplineId);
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
        discipline_name: disc?.name ?? "",
        first_score: first,
        last_score: last,
        delta: +(last - first).toFixed(2),
        avg_last10: +avg10.toFixed(2),
        points,
        declining3
      };
    });
  };
  h2["analytics:dashboard"] = () => {
    const athleteCount = db2.prepare(
      `SELECT COUNT(*) AS n FROM athletes WHERE status = 'active'`
    ).get().n;
    const sessionCount = db2.prepare(`SELECT COUNT(*) AS n FROM sessions`).get().n;
    const att = db2.prepare(`
      SELECT
        SUM(CASE WHEN attendance_status = 'present' OR attendance_status = 'late' THEN 1 ELSE 0 END) AS present,
        COUNT(*) AS total
      FROM session_records
    `).get();
    const attendanceRate = att.total ? +((att.present ?? 0) / att.total * 100).toFixed(1) : 0;
    const ammoRow = db2.prepare(`
      SELECT COALESCE(SUM(live_ammo), 0) AS ammo
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE strftime('%Y-%m', s.session_date) = strftime('%Y-%m', 'now')
    `).get();
    const trendRows = db2.prepare(`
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
    `).all();
    const grouped = /* @__PURE__ */ new Map();
    for (const row of trendRows) {
      const key = `${row.athlete_id}:${row.discipline_id}`;
      const bucket = grouped.get(key);
      if (bucket)
        bucket.push(row);
      else
        grouped.set(key, [row]);
    }
    const allTrends = [];
    for (const pointsRows of grouped.values()) {
      if (pointsRows.length < 2)
        continue;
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
        declining3: false
      });
    }
    const sorted = [...allTrends].sort((x, y) => y.delta - x.delta);
    const topImproved = sorted.filter((t) => t.delta > 0).slice(0, 5);
    const topDeclined = [...sorted].reverse().filter((t) => t.delta < 0).slice(0, 5);
    const lowStock = db2.prepare(`
      SELECT * FROM resources WHERE current_qty <= min_qty AND min_qty > 0
    `).all();
    return {
      athleteCount,
      sessionCount,
      attendanceRate,
      ammoThisMonth: ammoRow.ammo,
      topImproved,
      topDeclined,
      lowStock
    };
  };
  h2["teams:listDetailed"] = () => {
    return db2.prepare(`
      SELECT t.*,
        (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = t.id) AS member_count,
        (SELECT COUNT(*) FROM sessions s WHERE s.team_id = t.id) AS session_count
      FROM teams t
      ORDER BY t.id DESC
    `).all();
  };
  h2["teams:getDetail"] = (teamId) => {
    return db2.prepare(`
      SELECT t.*,
        (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = t.id) AS member_count,
        (SELECT COUNT(*) FROM sessions s WHERE s.team_id = t.id) AS session_count
      FROM teams t
      WHERE t.id = ?
    `).get(teamId);
  };
  h2["teams:members"] = (teamId) => {
    return db2.prepare(`
      SELECT tm.*, a.full_name, a.avatar_path, a.status
      FROM team_members tm
      JOIN athletes a ON a.id = tm.athlete_id
      WHERE tm.team_id = ?
      ORDER BY a.full_name COLLATE NOCASE ASC
    `).all(teamId);
  };
  h2["teams:addMember"] = (teamId, athleteId, role) => {
    const info = db2.prepare(`
      INSERT OR IGNORE INTO team_members (team_id, athlete_id, role) VALUES (?, ?, ?)
    `).run(teamId, athleteId, role ?? "member");
    return { id: info.lastInsertRowid };
  };
  h2["teams:removeMember"] = (teamId, athleteId) => {
    db2.prepare(`DELETE FROM team_members WHERE team_id = ? AND athlete_id = ?`).run(teamId, athleteId);
    return { teamId, athleteId };
  };
  h2["teams:sessions"] = (teamId) => {
    return db2.prepare(`
      SELECT s.*, d.name AS discipline_name, tp.title AS plan_title
      FROM sessions s
      LEFT JOIN disciplines d ON d.id = s.discipline_id
      LEFT JOIN training_plans tp ON tp.id = s.plan_id
      WHERE s.team_id = ?
      ORDER BY s.session_date DESC
    `).all(teamId);
  };
  h2["teams:createSession"] = (teamId, payload) => {
    const info = db2.prepare(`
      INSERT INTO sessions (team_id, discipline_id, plan_id, session_date, location, title, note)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      teamId,
      payload.discipline_id ?? null,
      payload.plan_id ?? null,
      payload.session_date,
      payload.location ?? null,
      payload.title ?? null,
      payload.note ?? null
    );
    return db2.prepare(`SELECT * FROM sessions WHERE id = ?`).get(info.lastInsertRowid);
  };
  h2["sessions:listDetailed"] = (filter) => {
    let sql = `
      SELECT s.*, d.name AS discipline_name, t.name AS team_name, tp.title AS plan_title
      FROM sessions s
      LEFT JOIN disciplines d ON d.id = s.discipline_id
      LEFT JOIN teams t ON t.id = s.team_id
      LEFT JOIN training_plans tp ON tp.id = s.plan_id
    `;
    const where = [];
    const params = [];
    if (filter?.team_id) {
      where.push(`s.team_id = ?`);
      params.push(filter.team_id);
    }
    if (where.length)
      sql += ` WHERE ${where.join(" AND ")}`;
    sql += ` ORDER BY s.session_date DESC, s.id DESC`;
    return db2.prepare(sql).all(...params);
  };
  h2["teams:availableAthletes"] = (teamId) => {
    return db2.prepare(`
      SELECT a.id, a.full_name, a.avatar_path
      FROM athletes a
      WHERE a.status = 'active'
        AND a.id NOT IN (SELECT athlete_id FROM team_members WHERE team_id = ?)
      ORDER BY a.full_name COLLATE NOCASE ASC
    `).all(teamId);
  };
  return h2;
}

// src/shared/seed.ts
function seedDemo(db2) {
  const tx = db2.transaction(() => {
    const insTeam = db2.prepare(`INSERT INTO teams (name, description) VALUES (?, ?)`);
    const team1Id = insTeam.run("\u0110\u1ED9i A \u2014 S\xFAng ng\u1EAFn h\u01A1i", "\u0110\u1ED9i ch\xEDnh thi \u0111\u1EA5u n\u1ED9i dung 10m h\u01A1i").lastInsertRowid;
    const team2Id = insTeam.run("\u0110\u1ED9i B \u2014 T\u1EADp luy\u1EC7n", "\u0110\u1ED9i t\u1EADp luy\u1EC7n c\u01A1 b\u1EA3n cho V\u0110V m\u1EDBi").lastInsertRowid;
    const disciplines = [
      ["10m s\xFAng ng\u1EAFn h\u01A1i", 10, 6, 10, 600, "decimal"],
      ["25m s\xFAng ng\u1EAFn b\u1EAFn nhanh", 25, 6, 5, 600, "integer"],
      ["25m s\xFAng ng\u1EAFn ti\xEAu chu\u1EA9n", 25, 6, 5, 600, "integer"],
      ["50m s\xFAng ng\u1EAFn b\u1EAFn ch\u1EADm", 50, 6, 10, 600, "integer"]
    ];
    const discIds = [];
    const insDisc = db2.prepare(`
      INSERT INTO disciplines (name, distance_m, series_count, shots_per_series, max_score, scoring_type)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const d of disciplines) {
      discIds.push(insDisc.run(d[0], d[1], d[2], d[3], d[4], d[5]).lastInsertRowid);
    }
    const athleteSeed = [
      { name: "Nguy\u1EC5n V\u0103n An", dob: "2004-03-12", phone: "0912 345 001", join: "2022-01-15", notes: "V\u0110V tr\u1ECDng \u0111i\u1EC3m n\u1ED9i dung 10m h\u01A1i. T\xE2m l\xFD thi \u0111\u1EA5u \u1ED5n \u0111\u1ECBnh." },
      { name: "Tr\u1EA7n Th\u1ECB B\xECnh", dob: "2005-07-28", phone: "0912 345 002", join: "2022-06-01", notes: "K\u1EF9 thu\u1EADt ng\u1EAFm t\u1ED1t, c\u1EA7n c\u1EA3i thi\u1EC7n ki\u1EC3m so\xE1t h\u01A1i th\u1EDF." },
      { name: "L\xEA Ho\xE0ng C\u01B0\u1EDDng", dob: "2003-11-05", phone: "0912 345 003", join: "2021-09-10", notes: "\u0110\u1ED9i tr\u01B0\u1EDFng. Kinh nghi\u1EC7m thi \u0111\u1EA5u gi\u1EA3i qu\u1ED1c gia." },
      { name: "Ph\u1EA1m Thu Dung", dob: "2006-02-19", phone: "0912 345 004", join: "2023-03-20", notes: "V\u0110V tr\u1EBB tri\u1EC3n v\u1ECDng, ti\u1EBFn b\u1ED9 nhanh 6 th\xE1ng g\u1EA7n \u0111\xE2y." },
      { name: "V\u0169 Minh \u0110\u1EE9c", dob: "2004-09-30", phone: "0912 345 005", join: "2022-02-28", notes: "\u1ED4n \u0111\u1ECBnh, ph\xF9 h\u1EE3p n\u1ED9i dung b\u1EAFn ch\u1EADm 50m." },
      { name: "Ho\xE0ng Th\u1ECB En", dob: "2005-05-14", phone: "0912 345 006", join: "2022-08-15", notes: "Th\xE0nh t\xEDch cao nh\u1EA5t \u0111\u1ED9i n\u1ED9i dung 10m h\u01A1i." }
    ];
    const athleteIds = [];
    const insAth = db2.prepare(`
      INSERT INTO athletes (full_name, gender, dob, phone, join_date, status, notes)
      VALUES (?, ?, ?, ?, ?, 'active', ?)
    `);
    athleteSeed.forEach((a, i) => {
      athleteIds.push(
        insAth.run(a.name, i % 2 === 0 ? "male" : "female", a.dob, a.phone, a.join, a.notes).lastInsertRowid
      );
    });
    const insTeamMember = db2.prepare(`INSERT INTO team_members (team_id, athlete_id, role) VALUES (?, ?, ?)`);
    insTeamMember.run(team1Id, athleteIds[0], "member");
    insTeamMember.run(team1Id, athleteIds[1], "member");
    insTeamMember.run(team1Id, athleteIds[2], "captain");
    insTeamMember.run(team1Id, athleteIds[3], "member");
    insTeamMember.run(team2Id, athleteIds[3], "member");
    insTeamMember.run(team2Id, athleteIds[4], "member");
    insTeamMember.run(team2Id, athleteIds[5], "member");
    const errNames = [
      ["Gi\u1EADt c\xF2", "trigger"],
      ["Ng\u1EAFm sai \u0111\u01B0\u1EDDng ng\u1EAFm", "aiming"],
      ["T\u01B0 th\u1EBF kh\xF4ng \u1ED5n \u0111\u1ECBnh", "stance"],
      ["Ki\u1EC3m so\xE1t h\u01A1i th\u1EDF k\xE9m", "breathing"]
    ];
    const insErr = db2.prepare(`INSERT INTO technical_errors (name, category) VALUES (?, ?)`);
    const errIds = errNames.map((e) => insErr.run(e[0], e[1]).lastInsertRowid);
    const planId = db2.prepare(`
      INSERT INTO training_plans (team_id, title, content, discipline_id, tags)
      VALUES (?, ?, ?, ?, ?)
    `).run(team1Id, "Gi\xE1o \xE1n kh\u1EAFc ph\u1EE5c gi\u1EADt c\xF2", "B\xE0i t\u1EADp b\u1EAFn kh\xF4 50 ph\xE1t/ng\xE0y, t\u1EADp trung ki\u1EC3m so\xE1t c\xF2.", discIds[0], "c\u01A1 b\u1EA3n,c\xF2").lastInsertRowid;
    db2.prepare(`INSERT INTO error_plan_links (error_id, plan_id, note) VALUES (?, ?, ?)`).run(errIds[0], planId, "\xC1p d\u1EE5ng khi V\u0110V gi\u1EADt c\xF2 nhi\u1EC1u");
    const insRes = db2.prepare(`
      INSERT INTO resources (team_id, name, resource_type, unit, current_qty, min_qty)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const ammoId = insRes.run(team1Id, "\u0110\u1EA1n 4.5mm (10m h\u01A1i)", "ammo", "vi\xEAn", 5e3, 1e3).lastInsertRowid;
    insRes.run(team1Id, "\u0110\u1EA1n 22LR (25m/50m)", "ammo", "vi\xEAn", 800, 1e3);
    insRes.run(team1Id, "S\xFAng h\u01A1i Steyr LP10", "gun", "kh\u1EA9u", 6, 0);
    const insSess = db2.prepare(`
      INSERT INTO sessions (team_id, discipline_id, plan_id, session_date, location, title)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const insRec = db2.prepare(`
      INSERT INTO session_records
        (session_id, athlete_id, attendance_status, performance_score, live_ammo, dry_fire, coach_comment)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const insTxn = db2.prepare(`
      INSERT INTO resource_transactions (resource_id, txn_type, quantity, session_id, note)
      VALUES (?, ?, ?, ?, ?)
    `);
    const today = /* @__PURE__ */ new Date();
    for (let dayBack = 12; dayBack >= 1; dayBack--) {
      const d = new Date(today);
      d.setDate(d.getDate() - dayBack);
      const dateStr = d.toISOString().slice(0, 10);
      const sessId = insSess.run(
        team1Id,
        discIds[0],
        planId,
        dateStr,
        "Tr\u01B0\u1EDDng b\u1EAFn t\u1EC9nh",
        `Bu\u1ED5i t\u1EADp ng\xE0y ${dateStr}`
      ).lastInsertRowid;
      let ammoUsed = 0;
      athleteIds.forEach((aid, idx) => {
        const base = 560 + idx * 3;
        const trend = idx === athleteIds.length - 1 ? -dayBack * 0.8 : (12 - dayBack) * 0.9;
        const noise = Math.sin(aid * 7.3 + dayBack) * 4;
        const score = +Math.max(500, Math.min(600, base + trend + noise)).toFixed(1);
        const present = Math.random() > 0.1;
        const ammo = present ? 60 : 0;
        ammoUsed += ammo;
        insRec.run(
          sessId,
          aid,
          present ? Math.random() > 0.85 ? "late" : "present" : "absent",
          present ? score : null,
          ammo,
          present ? 30 : 0,
          present ? "" : "Ngh\u1EC9 c\xF3 ph\xE9p"
        );
      });
      if (ammoUsed > 0) {
        insTxn.run(ammoId, "out", ammoUsed, sessId, `Ti\xEAu hao bu\u1ED5i ${dateStr}`);
        db2.prepare(`UPDATE resources SET current_qty = current_qty - ? WHERE id = ?`).run(ammoUsed, ammoId);
      }
    }
    db2.prepare(`INSERT INTO coach_journal (journal_date, content, mood) VALUES (?, ?, ?)`).run(today.toISOString().slice(0, 10), "C\u1EA3 \u0111\u1ED9i ti\u1EBFn b\u1ED9 t\u1ED1t \u1EDF n\u1ED9i dung 10m h\u01A1i. C\u1EA7n ch\xFA \xFD V\u0110V cu\u1ED1i \u0111ang sa s\xFAt.", "positive");
    db2.prepare(`
      INSERT INTO plans_period (team_id, period_type, period_start, period_end, title, content)
      VALUES (?, 'month', ?, ?, ?, ?)
    `).run(
      team1Id,
      today.toISOString().slice(0, 7) + "-01",
      today.toISOString().slice(0, 7) + "-28",
      "K\u1EBF ho\u1EA1ch th\xE1ng " + (today.getMonth() + 1),
      "T\u0103ng kh\u1ED1i l\u01B0\u1EE3ng t\u1EADp 10m h\u01A1i, chu\u1EA9n b\u1ECB gi\u1EA3i khu v\u1EF1c."
    );
    const insEvent = db2.prepare(`
      INSERT INTO schedule_events (team_id, event_type, title, start_datetime, end_datetime, location, discipline_id, color)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (let i = 1; i <= 5; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() + i);
      const ds = d.toISOString().slice(0, 10);
      insEvent.run(team1Id, "training", "T\u1EADp 10m s\xFAng ng\u1EAFn h\u01A1i", `${ds}T07:30`, `${ds}T10:00`, "Tr\u01B0\u1EDDng b\u1EAFn t\u1EC9nh", discIds[0], "#2563eb");
    }
    const comp = new Date(today);
    comp.setDate(comp.getDate() + 20);
    insEvent.run(team1Id, "competition", "Gi\u1EA3i v\xF4 \u0111\u1ECBch khu v\u1EF1c", `${comp.toISOString().slice(0, 10)}T08:00`, null, "H\xE0 N\u1ED9i", discIds[0], "#dc2626");
  });
  tx();
}

// .hermes/seed-harness.ts
function makeDbLike(db2) {
  return {
    prepare(sql) {
      return {
        all(...params) {
          const stmt = db2.prepare(sql);
          try {
            if (params.length)
              stmt.bind(params);
            const rows = [];
            while (stmt.step())
              rows.push(stmt.getAsObject());
            return rows;
          } finally {
            stmt.free();
          }
        },
        get(...params) {
          const stmt = db2.prepare(sql);
          try {
            if (params.length)
              stmt.bind(params);
            return stmt.step() ? stmt.getAsObject() : void 0;
          } finally {
            stmt.free();
          }
        },
        run(...params) {
          db2.run(sql, params.length ? params : void 0);
          const changes = db2.getRowsModified();
          const res = db2.exec("SELECT last_insert_rowid() AS id");
          const lastInsertRowid = res.length ? Number(res[0].values[0][0]) : 0;
          return { lastInsertRowid, changes };
        }
      };
    },
    exec(sql) {
      db2.exec(sql);
    },
    transaction(fn) {
      return (...args) => {
        db2.exec("BEGIN");
        try {
          const out = fn(...args);
          db2.exec("COMMIT");
          return out;
        } catch (err) {
          db2.exec("ROLLBACK");
          throw err;
        }
      };
    }
  };
}
var SQL = await initSqlJs();
var db = new SQL.Database();
db.exec("PRAGMA foreign_keys = ON;");
db.exec(SCHEMA_DDL);
var dbLike = makeDbLike(db);
seedDemo(dbLike);
var h = createHandlers(dbLike);
var counts = {};
for (const table of ["teams", "athletes", "disciplines", "training_plans", "sessions", "session_records", "schedule_events", "resources"]) {
  counts[table] = dbLike.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get();
}
console.log(JSON.stringify({ counts, dashboard: h["analytics:dashboard"]() }, null, 2));
