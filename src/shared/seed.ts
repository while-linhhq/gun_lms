// Shared demo-seed logic.
//
// Single source of truth for demo data. Runs against any DbLike, so the
// Electron main process (better-sqlite3) and the browser test harness (sql.js)
// produce identical sample data.

import type { DbLike } from './handlers';

export function seedDemo(db: DbLike): void {
  const tx = db.transaction(() => {
    db.prepare(`INSERT OR IGNORE INTO training_years (year) VALUES (?)`).run(2026);
    const trainingYearId = (db.prepare(`SELECT id FROM training_years WHERE year = ?`).get(2026) as { id: number }).id;

    // ---- Teams (primary grouping unit, replaces old "classes") ----
    const insTeam = db.prepare(`INSERT INTO teams (name, description) VALUES (?, ?)`);
    const team1Id = insTeam.run('Đội A — Súng ngắn hơi', 'Đội chính thi đấu nội dung 10m hơi').lastInsertRowid as number;
    const team2Id = insTeam.run('Đội B — Tập luyện', 'Đội tập luyện cơ bản cho VĐV mới').lastInsertRowid as number;

    // ---- Disciplines ----
    const disciplines = [
      ['10m súng ngắn hơi', 10, 6, 10, 600, 'decimal'],
      ['25m súng ngắn bắn nhanh', 25, 6, 5, 600, 'integer'],
      ['25m súng ngắn tiêu chuẩn', 25, 6, 5, 600, 'integer'],
      ['50m súng ngắn bắn chậm', 50, 6, 10, 600, 'integer'],
    ] as const;
    const discIds: number[] = [];
    const insDisc = db.prepare(`
      INSERT INTO disciplines (team_id, name, distance_m, series_count, shots_per_series, max_score, scoring_type)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const d of disciplines) {
      discIds.push(insDisc.run(team1Id, d[0], d[1], d[2], d[3], d[4], d[5]).lastInsertRowid as number);
    }
    // One discipline for Team B
    discIds.push(insDisc.run(team2Id, '20m súng hơi tập', 10, 2, 5, 100, 'decimal').lastInsertRowid as number);

    // ---- Athletes ----
    const athleteSeed = [
      { name: 'Nguyễn Văn An', dob: '2004-03-12', phone: '0912 345 001', join: '2022-01-15', notes: 'VĐV trọng điểm nội dung 10m hơi. Tâm lý thi đấu ổn định.' },
      { name: 'Trần Thị Bình', dob: '2005-07-28', phone: '0912 345 002', join: '2022-06-01', notes: 'Kỹ thuật ngắm tốt, cần cải thiện kiểm soát hơi thở.' },
      { name: 'Lê Hoàng Cường', dob: '2003-11-05', phone: '0912 345 003', join: '2021-09-10', notes: 'Đội trưởng. Kinh nghiệm thi đấu giải quốc gia.' },
      { name: 'Phạm Thu Dung', dob: '2006-02-19', phone: '0912 345 004', join: '2023-03-20', notes: 'VĐV trẻ triển vọng, tiến bộ nhanh 6 tháng gần đây.' },
      { name: 'Vũ Minh Đức', dob: '2004-09-30', phone: '0912 345 005', join: '2022-02-28', notes: 'Ổn định, phù hợp nội dung bắn chậm 50m.' },
      { name: 'Hoàng Thị En', dob: '2005-05-14', phone: '0912 345 006', join: '2022-08-15', notes: 'Thành tích cao nhất đội nội dung 10m hơi.' },
    ];
    const athleteIds: number[] = [];
    const skillGroups = ['group_1', 'group_1', 'group_2', 'group_2', 'group_3', 'unclassified'] as const;
    const insAth = db.prepare(`
      INSERT INTO athletes (
        full_name, gender, dob, phone, join_date, status, notes,
        athlete_code, ethnic_group, id_card, email, address, dormitory, height_cm, weight_kg, skill_group
      )
      VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    athleteSeed.forEach((a, i) => {
      const athleteCode = `VDV-${String(i + 1).padStart(3, '0')}`;
      athleteIds.push(
        insAth.run(
          a.name,
          i % 2 === 0 ? 'male' : 'female',
          a.dob,
          a.phone,
          a.join,
          a.notes,
          athleteCode,
          i === 4 ? 'Tày' : 'Kinh',
          `0${123456780 + i}`,
          `vdv${i + 1}@gunlms.local`,
          `Số ${10 + i}, phường Trung Tâm, thành phố Hà Nội`,
          i % 2 === 0 ? 'KTX Trung tâm huấn luyện' : null,
          160 + i * 3,
          52 + i * 4,
          skillGroups[i] ?? 'unclassified',
        ).lastInsertRowid as number,
      );
    });

    // ---- Team members ----
    const insTeamMember = db.prepare(`INSERT INTO team_members (team_id, athlete_id, role) VALUES (?, ?, ?)`);
    // Team 1: first 4 athletes, leader = index 2
    insTeamMember.run(team1Id, athleteIds[0], 'member');
    insTeamMember.run(team1Id, athleteIds[1], 'member');
    insTeamMember.run(team1Id, athleteIds[2], 'captain');
    insTeamMember.run(team1Id, athleteIds[3], 'member');
    // Team 2: last 3 athletes
    insTeamMember.run(team2Id, athleteIds[3], 'member');
    insTeamMember.run(team2Id, athleteIds[4], 'member');
    insTeamMember.run(team2Id, athleteIds[5], 'member');

    // ---- Technical errors taxonomy ----
    const errNames = [
      ['Giật cò', 'trigger'], ['Ngắm sai đường ngắm', 'aiming'],
      ['Tư thế không ổn định', 'stance'], ['Kiểm soát hơi thở kém', 'breathing'],
    ];
    const insErr = db.prepare(`INSERT INTO technical_errors (name, category) VALUES (?, ?)`);
    const errIds = errNames.map((e) => insErr.run(e[0], e[1]).lastInsertRowid as number);

    // ---- Training plan + link an error to it ----
    const planId = db.prepare(`
      INSERT INTO training_plans (year_id, team_id, title, content, discipline_id, tags)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(trainingYearId, team1Id, 'Giáo án khắc phục giật cò', 'Bài tập bắn khô 50 phát/ngày, tập trung kiểm soát cò.', discIds[0], 'cơ bản,cò').lastInsertRowid as number;
    db.prepare(`INSERT INTO error_plan_links (error_id, plan_id, note) VALUES (?, ?, ?)`)
      .run(errIds[0], planId, 'Áp dụng khi VĐV giật cò nhiều');

    // ---- Resources ----
    const insRes = db.prepare(`
      INSERT INTO resources (team_id, name, resource_type, unit, current_qty, min_qty)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const ammoId = insRes.run(team1Id, 'Đạn 4.5mm (10m hơi)', 'ammo', 'viên', 5000, 1000).lastInsertRowid as number;
    insRes.run(team1Id, 'Đạn 22LR (25m/50m)', 'ammo', 'viên', 800, 1000);
    insRes.run(team1Id, 'Đạn 5 mm', 'ammo', 'viên', 1200, 200);
    insRes.run(team1Id, 'Đạn 7 mm', 'ammo', 'viên', 900, 150);
    insRes.run(team1Id, 'Súng hơi Steyr LP10', 'gun', 'khẩu', 6, 0);

    // ---- Sessions with records (distributed across disciplines) ----
    const insSess = db.prepare(`
      INSERT INTO sessions (team_id, discipline_id, plan_id, session_date, location, title)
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
    const sessionTitles = [
      'Bắn cơ bản chụm điểm', 'Ổn định tư thế bắn nhanh', 'Bắn tiêu chuẩn đầu giờ',
      'Kỹ thuật bắn chậm 50m', 'Sửa lỗi chụm điểm thấp', 'Bắn nhanh tốc độ',
      'Bắn tiêu chuẩn giữa kỳ', 'Ổn định đường ngắm 50m', 'Kiểm tra cuối kỳ — 10m hơi',
      'Tăng tốc bắn nhanh', 'Bắn tiêu chuẩn vòng loại', 'Giả lập thi đấu 50m',
    ];
    const locations = ['Trường bắn tỉnh', 'Trường bắn tỉnh', 'Trường bắn tỉnh', 'Trường bắn ngoài trời'];

    // Team A: 12 sessions spread across 4 disciplines (3 each)
    const team1DiscCycle = [discIds[0], discIds[1], discIds[2], discIds[3]];
    // A plan exists for discIds[0]; only assign it to those sessions
    for (let dayBack = 12; dayBack >= 1; dayBack--) {
      const d = new Date(today);
      d.setDate(d.getDate() - dayBack);
      const dateStr = d.toISOString().slice(0, 10);
      const discId = team1DiscCycle[dayBack % 4];
      const sessPlanId = discId === discIds[0] ? planId : null;
      const loc = locations[dayBack % locations.length];
      const title = sessionTitles[12 - dayBack];
      const maxScore = discId === discIds[0] || discId === discIds[1] || discId === discIds[2] || discId === discIds[3] ? 600 : 100;
      const sessId = insSess.run(
        team1Id, discId, sessPlanId, dateStr, loc, title,
      ).lastInsertRowid as number;

      let ammoUsed = 0;
      athleteIds.slice(0, 4).forEach((aid, idx) => {
        const baseScore = maxScore * 0.93 + idx * 3;
        const trend = (12 - dayBack) * 0.9;
        const noise = (Math.sin(aid * 7.3 + dayBack + (discId % 10)) * 4);
        const score = +Math.max(maxScore * 0.75, Math.min(maxScore, baseScore + trend + noise)).toFixed(1);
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

    // Team B: 3 recent sessions under discIds[4] (20m súng hơi tập, max=100)
    const teamBAthleteIds = [athleteIds[3], athleteIds[4], athleteIds[5]];
    const teamBTitles = ['Làm quen súng hơi', 'Bắn cơ bản 20m', 'Bắn tập chụm điểm'];
    const bDiscId = discIds[4];
    for (let i = 0; i < 3; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() - (i * 3 + 1));
      const dateStr = d.toISOString().slice(0, 10);
      const sessId = insSess.run(
        team2Id, bDiscId, null, dateStr, 'Trường bắn trong nhà', teamBTitles[i],
      ).lastInsertRowid as number;

      teamBAthleteIds.forEach((aid, idx) => {
        const baseScore = 75 + idx * 5;
        const noise = Math.sin(aid * 11.7 + i) * 6;
        const score = +Math.max(60, Math.min(100, baseScore + noise)).toFixed(1);
        const present = Math.random() > 0.15;
        insRec.run(
          sessId, aid,
          present ? 'present' : 'absent',
          present ? score : null,
          present ? 30 : 0, present ? 15 : 0,
          present ? '' : 'Nghỉ không phép',
        );
      });
    }

    // ---- Fitness assessments (2 per athlete: 30 days ago + latest) ----
    const insFit = db.prepare(`
      INSERT INTO athlete_fitness
        (athlete_id, assessed_at, endurance, strength, speed, flexibility, balance, note)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const fitDateOld = new Date(today);
    fitDateOld.setDate(fitDateOld.getDate() - 30);
    const fitOldStr = fitDateOld.toISOString().slice(0, 10);
    const fitNewStr = today.toISOString().slice(0, 10);
    athleteIds.forEach((aid, idx) => {
      const base = 5 + (idx % 3); // 5..7
      const clamp = (v: number) => Math.max(1, Math.min(10, Math.round(v)));
      // Older assessment
      insFit.run(
        aid, fitOldStr,
        clamp(base), clamp(base - 1), clamp(base), clamp(base + 1), clamp(base),
        'Đánh giá thể lực đầu kỳ.',
      );
      // Latest assessment — slight improvement
      insFit.run(
        aid, fitNewStr,
        clamp(base + 1), clamp(base), clamp(base + 1), clamp(base + 1), clamp(base + 1),
        'Thể lực cải thiện sau chu kỳ tập.',
      );
    });

    // ---- Coach journal + schedule events + period plan ----
    db.prepare(`INSERT INTO coach_journal (journal_date, content, mood) VALUES (?, ?, ?)`)
      .run(today.toISOString().slice(0, 10), 'Cả đội tiến bộ tốt ở nội dung 10m hơi. Cần chú ý VĐV cuối đang sa sút.', 'positive');

    db.prepare(`
      INSERT INTO plans_period (year_id, team_id, period_type, period_start, period_end, title, content)
      VALUES (?, ?, 'month', ?, ?, ?, ?)
    `).run(trainingYearId, team1Id, today.toISOString().slice(0, 7) + '-01', today.toISOString().slice(0, 7) + '-28',
      'Kế hoạch tháng ' + (today.getMonth() + 1), 'Tăng khối lượng tập 10m hơi, chuẩn bị giải khu vực.');

    // ---- Plan board demo (1 giải + 1 giai đoạn gắn giáo án, mỗi nhóm) ----
    const insComp = db.prepare(`
      INSERT INTO plan_competitions (year_id, skill_group, name, note, sort_order) VALUES (?, ?, ?, ?, 1)
    `);
    const insStage = db.prepare(`
      INSERT INTO plan_stages (competition_id, name, note, sort_order) VALUES (?, ?, ?, 1)
    `);
    const insStagePlan = db.prepare(`
      INSERT INTO plan_stage_plans (stage_id, plan_id, sort_order) VALUES (?, ?, 1)
    `);
    (['group_1', 'group_2', 'group_3', 'unclassified'] as const).forEach((sg, i) => {
      const labels = ['Nhóm 1', 'Nhóm 2', 'Nhóm 3', 'Chưa phân cấp'] as const;
      const compId = insComp.run(
        trainingYearId,
        sg,
        `Giải khu vực — ${labels[i]}`,
        'Demo board kế hoạch theo đẳng cấp',
      ).lastInsertRowid as number;
      const stageId = insStage.run(compId, 'Giai đoạn chuẩn bị', null).lastInsertRowid as number;
      if (planId) insStagePlan.run(stageId, planId);
    });

    const insEvent = db.prepare(`
      INSERT INTO schedule_events (team_id, event_type, title, start_datetime, end_datetime, location, discipline_id, color)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (let i = 1; i <= 5; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() + i);
      const ds = d.toISOString().slice(0, 10);
      const discId = team1DiscCycle[i % 4];
      const labels = ['Tập 10m hơi', 'Bắn nhanh 25m', 'Bắn tiêu chuẩn', 'Bắn chậm 50m'];
      insEvent.run(team1Id, 'training', labels[i % 4], `${ds}T07:30`, `${ds}T09:30`, 'Trường bắn tỉnh', discId, '#2563eb');
    }
    const comp = new Date(today);
    comp.setDate(comp.getDate() + 15);
    insEvent.run(team1Id, 'competition', 'Giải vô địch khu vực', `${comp.toISOString().slice(0, 10)}T08:00`, null, 'Hà Nội', discIds[0], '#dc2626');
    const comp2 = new Date(today);
    comp2.setDate(comp2.getDate() + 25);
    insEvent.run(team1Id, 'competition', 'Vòng loại tuyển chọn', `${comp2.toISOString().slice(0, 10)}T07:00`, null, 'Thành phố Hồ Chí Minh', discIds[1], '#dc2626');

    // ---- Score forms & columns for team1 ----
    const insForm = db.prepare(`INSERT INTO score_forms (team_id, title) VALUES (?, ?)`);
    const form1Id = insForm.run(team1Id, 'Đánh giá VĐV thường kỳ').lastInsertRowid as number;
    const form2Id = insForm.run(team2Id, 'Đánh giá VĐV').lastInsertRowid as number;
    const insScoreCol = db.prepare(`INSERT INTO team_score_columns (form_id, team_id, name, max_score, display_order) VALUES (?, ?, ?, ?, ?)`);
    insScoreCol.run(form1Id, team1Id, 'Chuyên cần', 10, 0);
    insScoreCol.run(form1Id, team1Id, 'Thái độ', 10, 1);
    insScoreCol.run(form1Id, team1Id, 'Kỹ thuật cơ bản', 10, 2);
    insScoreCol.run(form1Id, team1Id, 'Tinh thần tập luyện', 10, 3);
    insScoreCol.run(form2Id, team2Id, 'Chuyên cần', 10, 0);
    insScoreCol.run(form2Id, team2Id, 'Kỹ thuật', 10, 1);

    // ---- Demo scores for team1 athletes ----
    const t1Members = db.prepare(`SELECT athlete_id FROM team_members WHERE team_id = ?`).all(team1Id) as { athlete_id: number }[];
    const cols1 = db.prepare(`SELECT id, display_order FROM team_score_columns WHERE team_id = ? ORDER BY display_order`).all(team1Id) as { id: number; display_order: number }[];
    const insScore = db.prepare(`INSERT INTO athlete_scores (column_id, athlete_id, score, period_start, period_end) VALUES (?, ?, ?, ?, ?)`);
    for (const m of t1Members) {
      for (const col of cols1) {
        const score = 7 + Math.random() * 3;
        insScore.run(col.id, m.athlete_id, Math.round(score * 10) / 10, '2026-01-01', '2026-06-30');
      }
    }
  });
  tx();
  seedDefaultAmmoPlanTemplates(db);
}

/** Tạo 4 mẫu kế hoạch đạn A–D (nhiều loại đạn / mẫu) cho mỗi năm chưa có mẫu. */
export function seedDefaultAmmoPlanTemplates(db: DbLike): void {
  const years = db.prepare(`SELECT id FROM training_years ORDER BY id`).all() as { id: number }[];
  const ammoList = db.prepare(`
    SELECT id, name FROM resources WHERE resource_type = 'ammo'
    ORDER BY name COLLATE NOCASE, id
  `).all() as { id: number; name: string }[];
  if (!ammoList.length) return;

  const planLabels = ['A', 'B', 'C', 'D'] as const;
  const defaultQty = [100, 50, 30, 20];

  for (const { id: yearId } of years) {
    const existing = (db.prepare(`SELECT COUNT(*) AS n FROM ammo_plan_templates WHERE year_id = ?`).get(yearId) as { n: number }).n;
    if (existing > 0) continue;

    const insTemplate = db.prepare(`
      INSERT INTO ammo_plan_templates (year_id, name, description, sort_order) VALUES (?, ?, ?, ?)
    `);
    const insLine = db.prepare(`
      INSERT INTO ammo_plan_template_lines (template_id, resource_id, quantity, sort_order) VALUES (?, ?, ?, ?)
    `);

    planLabels.forEach((label, planIndex) => {
      const name = `Kế hoạch đạn ${label}`;
      const info = insTemplate.run(yearId, name, `Mẫu kế hoạch đạn ${label}`, planIndex + 1);
      const templateId = info.lastInsertRowid;
      ammoList.forEach((ammo, lineIndex) => {
        const qty = defaultQty[lineIndex % defaultQty.length] ?? 1;
        insLine.run(templateId, ammo.id, qty, lineIndex + 1);
      });
    });
  }
}
