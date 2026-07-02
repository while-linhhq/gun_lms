import { ipcMain, app, dialog } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { rawDb, getMediaDir, getDbPath } from './db';

// ------------------------------------------------------------------
// Helper: register a handler with uniform error wrapping.
// ------------------------------------------------------------------
type Handler = (...args: any[]) => any;
function handle(channel: string, fn: Handler) {
  ipcMain.handle(channel, async (_evt, ...args) => {
    try {
      return { ok: true, data: await fn(...args) };
    } catch (err: any) {
      console.error(`[ipc:${channel}]`, err);
      return { ok: false, error: err?.message ?? String(err) };
    }
  });
}

// ------------------------------------------------------------------
// Generic CRUD builder for simple tables.
// ------------------------------------------------------------------
function crud(entity: string, table: string, columns: string[]) {
  const db = () => rawDb();

  handle(`${entity}:list`, (filter?: Record<string, any>) => {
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
    return db().prepare(sql).all(...params);
  });

  handle(`${entity}:get`, (id: number) => {
    return db().prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
  });

  handle(`${entity}:create`, (payload: Record<string, any>) => {
    const cols = columns.filter((c) => c in payload);
    const placeholders = cols.map(() => '?').join(', ');
    const values = cols.map((c) => payload[c]);
    const info = db()
      .prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`)
      .run(...values);
    return db().prepare(`SELECT * FROM ${table} WHERE id = ?`).get(info.lastInsertRowid);
  });

  handle(`${entity}:update`, (id: number, payload: Record<string, any>) => {
    const cols = columns.filter((c) => c in payload);
    if (!cols.length) return db().prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
    const setClause = cols.map((c) => `${c} = ?`).join(', ');
    const values = cols.map((c) => payload[c]);
    db().prepare(`UPDATE ${table} SET ${setClause} WHERE id = ?`).run(...values, id);
    return db().prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
  });

  handle(`${entity}:delete`, (id: number) => {
    db().prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    return { id };
  });
}

export function registerIpc() {
  const db = () => rawDb();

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

  // ---- Sessions with nested records ----
  crud('sessions', 'sessions', [
    'class_id', 'discipline_id', 'plan_id', 'session_date', 'location', 'title', 'note',
  ]);

  // List records for a session, joined with athlete name.
  handle('sessionRecords:listBySession', (sessionId: number) => {
    return db().prepare(`
      SELECT sr.*, a.full_name AS athlete_name
      FROM session_records sr
      JOIN athletes a ON a.id = sr.athlete_id
      WHERE sr.session_id = ?
      ORDER BY a.full_name
    `).all(sessionId);
  });

  // Upsert a session record; auto-deduct ammo from inventory.
  handle('sessionRecords:save', (payload: Record<string, any>) => {
    const tx = db().transaction((p: Record<string, any>) => {
      let recordId = p.id;
      if (recordId) {
        db().prepare(`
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
        const info = db().prepare(`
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
      // Sync technical errors for this record.
      if (Array.isArray(p.errors)) {
        db().prepare(`DELETE FROM record_errors WHERE session_record_id = ?`).run(recordId);
        const ins = db().prepare(`
          INSERT INTO record_errors (session_record_id, error_id, severity, note)
          VALUES (?, ?, ?, ?)
        `);
        for (const e of p.errors) {
          ins.run(recordId, e.error_id, e.severity ?? 'medium', e.note ?? null);
        }
      }
      return db().prepare(`SELECT * FROM session_records WHERE id = ?`).get(recordId);
    });
    return tx(payload);
  });

  handle('sessionRecords:errors', (recordId: number) => {
    return db().prepare(`
      SELECT re.*, te.name AS error_name
      FROM record_errors re
      JOIN technical_errors te ON te.id = re.error_id
      WHERE re.session_record_id = ?
    `).all(recordId);
  });

  // ---- Resource transactions (inventory in/out) ----
  handle('resourceTxn:list', (resourceId?: number) => {
    if (resourceId) {
      return db().prepare(
        `SELECT * FROM resource_transactions WHERE resource_id = ? ORDER BY id DESC`,
      ).all(resourceId);
    }
    return db().prepare(`SELECT * FROM resource_transactions ORDER BY id DESC`).all();
  });

  handle('resourceTxn:create', (payload: Record<string, any>) => {
    const tx = db().transaction((p: Record<string, any>) => {
      const info = db().prepare(`
        INSERT INTO resource_transactions (resource_id, txn_type, quantity, session_id, note)
        VALUES (?, ?, ?, ?, ?)
      `).run(p.resource_id, p.txn_type, p.quantity, p.session_id ?? null, p.note ?? null);
      // Adjust stock.
      const delta = p.txn_type === 'out' ? -Math.abs(p.quantity)
        : p.txn_type === 'in' ? Math.abs(p.quantity)
        : p.quantity; // adjust = signed
      db().prepare(`UPDATE resources SET current_qty = current_qty + ? WHERE id = ?`)
        .run(delta, p.resource_id);
      return db().prepare(`SELECT * FROM resource_transactions WHERE id = ?`)
        .get(info.lastInsertRowid);
    });
    return tx(payload);
  });

  // ---- Error → plan links ----
  handle('errorPlanLinks:byError', (errorId: number) => {
    return db().prepare(`
      SELECT epl.*, tp.title AS plan_title
      FROM error_plan_links epl
      JOIN training_plans tp ON tp.id = epl.plan_id
      WHERE epl.error_id = ?
    `).all(errorId);
  });

  handle('errorPlanLinks:link', (errorId: number, planId: number, note?: string) => {
    const info = db().prepare(`
      INSERT INTO error_plan_links (error_id, plan_id, note) VALUES (?, ?, ?)
    `).run(errorId, planId, note ?? null);
    return { id: info.lastInsertRowid };
  });

  handle('errorPlanLinks:unlink', (id: number) => {
    db().prepare(`DELETE FROM error_plan_links WHERE id = ?`).run(id);
    return { id };
  });

  // ---- Analytics ----
  // Progress points for one athlete + discipline (chronological).
  handle('analytics:progress', (athleteId: number, disciplineId: number) => {
    return db().prepare(`
      SELECT s.id AS session_id, s.session_date, sr.performance_score AS score
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE sr.athlete_id = ? AND s.discipline_id = ?
        AND sr.performance_score IS NOT NULL
      ORDER BY s.session_date ASC, s.id ASC
    `).all(athleteId, disciplineId);
  });

  // Trend summary per athlete for a discipline: first/last, avg last 10, declining3.
  handle('analytics:trends', (disciplineId: number) => {
    const athletes = db().prepare(`
      SELECT DISTINCT a.id, a.full_name
      FROM athletes a
      JOIN session_records sr ON sr.athlete_id = a.id
      JOIN sessions s ON s.id = sr.session_id
      WHERE s.discipline_id = ? AND sr.performance_score IS NOT NULL
    `).all(disciplineId) as { id: number; full_name: string }[];

    const disc = db().prepare(`SELECT name FROM disciplines WHERE id = ?`).get(disciplineId) as
      | { name: string } | undefined;

    const trends = athletes.map((a) => {
      const points = db().prepare(`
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

      // Declining 3: last 3 strictly decreasing.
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

    return trends;
  });

  // Dashboard aggregate stats.
  handle('analytics:dashboard', () => {
    const athleteCount = (db().prepare(
      `SELECT COUNT(*) AS n FROM athletes WHERE status = 'active'`,
    ).get() as { n: number }).n;

    const sessionCount = (db().prepare(`SELECT COUNT(*) AS n FROM sessions`).get() as { n: number }).n;

    const att = db().prepare(`
      SELECT
        SUM(CASE WHEN attendance_status = 'present' OR attendance_status = 'late' THEN 1 ELSE 0 END) AS present,
        COUNT(*) AS total
      FROM session_records
    `).get() as { present: number | null; total: number };
    const attendanceRate = att.total ? +((att.present ?? 0) / att.total * 100).toFixed(1) : 0;

    const ammoRow = db().prepare(`
      SELECT COALESCE(SUM(live_ammo), 0) AS ammo
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE strftime('%Y-%m', s.session_date) = strftime('%Y-%m', 'now')
    `).get() as { ammo: number };

    // Trends across all disciplines, aggregated by athlete delta.
    const disciplines = db().prepare(`SELECT id FROM disciplines WHERE is_active = 1`).all() as { id: number }[];
    const allTrends: any[] = [];
    for (const d of disciplines) {
      const t = (ipcMain as any); // reuse logic inline instead of calling handler
      const athletes = db().prepare(`
        SELECT DISTINCT a.id, a.full_name
        FROM athletes a
        JOIN session_records sr ON sr.athlete_id = a.id
        JOIN sessions s ON s.id = sr.session_id
        WHERE s.discipline_id = ? AND sr.performance_score IS NOT NULL
      `).all(d.id) as { id: number; full_name: string }[];
      const discName = (db().prepare(`SELECT name FROM disciplines WHERE id = ?`).get(d.id) as { name: string } | undefined)?.name ?? '';
      for (const a of athletes) {
        const scores = (db().prepare(`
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

    const lowStock = db().prepare(`
      SELECT * FROM resources WHERE current_qty <= min_qty AND min_qty > 0
    `).all();

    return {
      athleteCount, sessionCount, attendanceRate,
      ammoThisMonth: ammoRow.ammo,
      topImproved, topDeclined, lowStock,
    };
  });

  // ---- Media: save an image file into userData/media ----
  handle('media:saveImage', (args: { sub: string; fileName: string; dataBase64: string }) => {
    const dir = getMediaDir(args.sub);
    const safeName = `${Date.now()}-${args.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const dest = path.join(dir, safeName);
    fs.writeFileSync(dest, Buffer.from(args.dataBase64, 'base64'));
    return { path: dest };
  });

  // ---- Backup: copy the DB file to a user-chosen location ----
  handle('backup:export', async () => {
    const res = await dialog.showSaveDialog({
      title: 'Export backup',
      defaultPath: `gun_lms-backup-${new Date().toISOString().slice(0, 10)}.db`,
      filters: [{ name: 'SQLite DB', extensions: ['db'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    fs.copyFileSync(getDbPath(), res.filePath);
    return { canceled: false, path: res.filePath };
  });

  // ---- Seed demo data (idempotent-ish; only if empty) ----
  handle('dev:seed', () => {
    const count = (db().prepare(`SELECT COUNT(*) AS n FROM classes`).get() as { n: number }).n;
    if (count > 0) return { seeded: false, reason: 'already has data' };
    seedDemo();
    return { seeded: true };
  });

  handle('app:info', () => ({
    version: app.getVersion(),
    dbPath: getDbPath(),
    userData: app.getPath('userData'),
  }));
}

// ------------------------------------------------------------------
// Demo seed — realistic shooting-club sample data for the MVP demo.
// ------------------------------------------------------------------
export function seedDemo() {
  const db = rawDb();
  const tx = db.transaction(() => {
    const classInfo = db.prepare(`INSERT INTO classes (name, description) VALUES (?, ?)`)
      .run('Đội tuyển bắn súng tỉnh', 'Đội tuyển chính, mùa 2026');
    const classId = classInfo.lastInsertRowid as number;

    const disciplines = [
      ['10m súng ngắn hơi', 10, 6, 10, 600, 'decimal'],
      ['25m súng ngắn bắn nhanh', 25, 6, 5, 600, 'integer'],
      ['25m súng ngắn tiêu chuẩn', 25, 6, 5, 600, 'integer'],
      ['50m súng ngắn bắn chậm', 50, 6, 10, 600, 'integer'],
    ] as const;
    const discIds: number[] = [];
    const insDisc = db.prepare(`
      INSERT INTO disciplines (class_id, name, distance_m, series_count, shots_per_series, max_score, scoring_type)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const d of disciplines) {
      discIds.push(insDisc.run(classId, d[0], d[1], d[2], d[3], d[4], d[5]).lastInsertRowid as number);
    }

    const names = ['Nguyễn Văn An', 'Trần Thị Bình', 'Lê Hoàng Cường', 'Phạm Thu Dung', 'Vũ Minh Đức', 'Hoàng Thị En'];
    const athleteIds: number[] = [];
    const insAth = db.prepare(`
      INSERT INTO athletes (class_id, full_name, gender, join_date, status)
      VALUES (?, ?, ?, ?, 'active')
    `);
    names.forEach((n, i) => {
      athleteIds.push(insAth.run(classId, n, i % 2 === 0 ? 'male' : 'female', '2025-01-15').lastInsertRowid as number);
    });

    // Technical errors taxonomy.
    const errNames = [
      ['Giật cò', 'trigger'], ['Ngắm sai đường ngắm', 'aiming'],
      ['Tư thế không ổn định', 'stance'], ['Kiểm soát hơi thở kém', 'breathing'],
    ];
    const insErr = db.prepare(`INSERT INTO technical_errors (name, category) VALUES (?, ?)`);
    const errIds = errNames.map((e) => insErr.run(e[0], e[1]).lastInsertRowid as number);

    // Training plan + link an error to it.
    const planId = db.prepare(`
      INSERT INTO training_plans (class_id, title, content, discipline_id, tags)
      VALUES (?, ?, ?, ?, ?)
    `).run(classId, 'Giáo án khắc phục giật cò', 'Bài tập bắn khô 50 phát/ngày, tập trung kiểm soát cò.', discIds[0], 'cơ bản,cò').lastInsertRowid as number;
    db.prepare(`INSERT INTO error_plan_links (error_id, plan_id, note) VALUES (?, ?, ?)`)
      .run(errIds[0], planId, 'Áp dụng khi VĐV giật cò nhiều');

    // Resources.
    const insRes = db.prepare(`
      INSERT INTO resources (class_id, name, resource_type, unit, current_qty, min_qty)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const ammoId = insRes.run(classId, 'Đạn 4.5mm (10m hơi)', 'ammo', 'viên', 5000, 1000).lastInsertRowid as number;
    insRes.run(classId, 'Đạn 22LR (25m/50m)', 'ammo', 'viên', 800, 1000); // low stock on purpose
    insRes.run(classId, 'Súng hơi Steyr LP10', 'gun', 'khẩu', 6, 0);

    // Sessions with records over the last ~12 training days for discipline 0 (10m air).
    const insSess = db.prepare(`
      INSERT INTO sessions (class_id, discipline_id, plan_id, session_date, location, title)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const insRec = db.prepare(`
      INSERT INTO session_records
        (session_id, athlete_id, attendance_status, performance_score, live_ammo, dry_fire, coach_comment)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const insTxn = db.prepare(`
      INSERT INTO resource_transactions (resource_id, txn_type, quantity, session_id, note)
      VALUES (?, ?, ?, ?, ?)
    `);

    const today = new Date();
    for (let dayBack = 12; dayBack >= 1; dayBack--) {
      const d = new Date(today);
      d.setDate(d.getDate() - dayBack);
      const dateStr = d.toISOString().slice(0, 10);
      const sessId = insSess.run(
        classId, discIds[0], planId, dateStr, 'Trường bắn tỉnh', `Buổi tập ngày ${dateStr}`,
      ).lastInsertRowid as number;

      let ammoUsed = 0;
      athleteIds.forEach((aid, idx) => {
        // Base score trending; last athlete declines on purpose.
        const base = 560 + idx * 3;
        const trend = idx === athleteIds.length - 1 ? -dayBack * 0.8 : (12 - dayBack) * 0.9;
        const noise = (Math.sin(aid * 7.3 + dayBack) * 4);
        const score = +Math.max(500, Math.min(600, base + trend + noise)).toFixed(1);
        const present = Math.random() > 0.1;
        const ammo = present ? 60 : 0;
        ammoUsed += ammo;
        insRec.run(
          sessId, aid,
          present ? (Math.random() > 0.85 ? 'late' : 'present') : 'absent',
          present ? score : null,
          ammo, present ? 30 : 0,
          present ? '' : 'Nghỉ có phép',
        );
      });
      if (ammoUsed > 0) {
        insTxn.run(ammoId, 'out', ammoUsed, sessId, `Tiêu hao buổi ${dateStr}`);
        db.prepare(`UPDATE resources SET current_qty = current_qty - ? WHERE id = ?`).run(ammoUsed, ammoId);
      }
    }

    // A coach journal entry + schedule events + period plan.
    db.prepare(`INSERT INTO coach_journal (journal_date, content, mood) VALUES (?, ?, ?)`)
      .run(today.toISOString().slice(0, 10), 'Cả đội tiến bộ tốt ở nội dung 10m hơi. Cần chú ý VĐV cuối đang sa sút.', 'positive');

    db.prepare(`
      INSERT INTO plans_period (class_id, period_type, period_start, period_end, title, content)
      VALUES (?, 'month', ?, ?, ?, ?)
    `).run(classId, today.toISOString().slice(0, 7) + '-01', today.toISOString().slice(0, 7) + '-28',
      'Kế hoạch tháng ' + (today.getMonth() + 1), 'Tăng khối lượng tập 10m hơi, chuẩn bị giải khu vực.');

    const insEvent = db.prepare(`
      INSERT INTO schedule_events (class_id, event_type, title, start_datetime, end_datetime, location, discipline_id, color)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (let i = 1; i <= 5; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() + i);
      const ds = d.toISOString().slice(0, 10);
      insEvent.run(classId, 'training', 'Tập 10m súng ngắn hơi', `${ds}T07:30`, `${ds}T10:00`, 'Trường bắn tỉnh', discIds[0], '#2563eb');
    }
    const comp = new Date(today);
    comp.setDate(comp.getDate() + 20);
    insEvent.run(classId, 'competition', 'Giải vô địch khu vực', `${comp.toISOString().slice(0, 10)}T08:00`, null, 'Hà Nội', discIds[0], '#dc2626');
  });
  tx();
}
