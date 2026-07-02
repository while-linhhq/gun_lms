// Shared demo-seed logic.
//
// Single source of truth for demo data. Runs against any DbLike, so the
// Electron main process (better-sqlite3) and the browser test harness (sql.js)
// produce identical sample data.

import type { DbLike } from './handlers';

export function seedDemo(db: DbLike): void {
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

    const athleteSeed = [
      { name: 'Nguyễn Văn An', dob: '2004-03-12', phone: '0912 345 001', join: '2022-01-15', notes: 'VĐV trọng điểm nội dung 10m hơi. Tâm lý thi đấu ổn định.' },
      { name: 'Trần Thị Bình', dob: '2005-07-28', phone: '0912 345 002', join: '2022-06-01', notes: 'Kỹ thuật ngắm tốt, cần cải thiện kiểm soát hơi thở.' },
      { name: 'Lê Hoàng Cường', dob: '2003-11-05', phone: '0912 345 003', join: '2021-09-10', notes: 'Đội trưởng. Kinh nghiệm thi đấu giải quốc gia.' },
      { name: 'Phạm Thu Dung', dob: '2006-02-19', phone: '0912 345 004', join: '2023-03-20', notes: 'VĐV trẻ triển vọng, tiến bộ nhanh 6 tháng gần đây.' },
      { name: 'Vũ Minh Đức', dob: '2004-09-30', phone: '0912 345 005', join: '2022-02-28', notes: 'Ổn định, phù hợp nội dung bắn chậm 50m.' },
      { name: 'Hoàng Thị En', dob: '2005-05-14', phone: '0912 345 006', join: '2022-08-15', notes: 'Thành tích cao nhất đội nội dung 10m hơi.' },
    ];
    const athleteIds: number[] = [];
    const insAth = db.prepare(`
      INSERT INTO athletes (class_id, full_name, gender, dob, phone, join_date, status, notes)
      VALUES (?, ?, ?, ?, ?, ?, 'active', ?)
    `);
    athleteSeed.forEach((a, i) => {
      athleteIds.push(
        insAth.run(classId, a.name, i % 2 === 0 ? 'male' : 'female', a.dob, a.phone, a.join, a.notes).lastInsertRowid as number,
      );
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
