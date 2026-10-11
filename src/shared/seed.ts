// Shared demo-seed logic.
//
// Single source of truth for demo data. Runs against any DbLike, so the
// Electron main process (better-sqlite3) and the browser test harness (sql.js)
// produce identical sample data.

import type { DbLike } from './handlers';
import { getTemplate } from './selection-scoring/registry';
import { computeScoreSheet } from './selection-scoring/compute';
import { getSimulatedTarget } from './selection-scoring/simulated-targets';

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
      INSERT INTO plan_stages (competition_id, name, note, sort_order, start_date, end_date) VALUES (?, ?, ?, 1, ?, ?)
    `);
    const insStagePlan = db.prepare(`
      INSERT INTO plan_stage_plans (stage_id, plan_id, sort_order) VALUES (?, ?, 1)
    `);
    // Giai đoạn chuẩn bị có ngày bắt đầu — kết thúc để lịch VĐV / kế hoạch đạn / bia đạn hiển thị được.
    const todayStr = today.toISOString().slice(0, 10);
    const stageEnd = new Date(today);
    stageEnd.setMonth(stageEnd.getMonth() + 3);
    const stageEndStr = stageEnd.toISOString().slice(0, 10);
    const stageIds: Record<string, number> = {};
    (['group_1', 'group_2', 'group_3', 'unclassified'] as const).forEach((sg, i) => {
      const labels = ['Nhóm 1', 'Nhóm 2', 'Nhóm 3', 'Chưa phân cấp'] as const;
      const compId = insComp.run(
        trainingYearId,
        sg,
        `Giải khu vực — ${labels[i]}`,
        'Demo board kế hoạch theo đẳng cấp',
      ).lastInsertRowid as number;
      const stageId = insStage.run(compId, 'Giai đoạn chuẩn bị', null, todayStr, stageEndStr).lastInsertRowid as number;
      stageIds[sg] = stageId;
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

    // ==== Athlete tags (đánh giá VĐV, dùng trong hồ sơ + phiếu thi tuyển) ====
    const tagName = (raw: string) => raw.normalize('NFC').trim().toLocaleLowerCase('vi-VN');
    const tagSets: Array<[number, Array<[string, string]>]> = [
      [athleteIds[0], [['Kỹ thuật tốt', 'green'], ['Cần cải thiện tâm lý', 'yellow']]],
      [athleteIds[1], [['Tiến bộ nhanh', 'blue']]],
      [athleteIds[2], [['Đội trưởng', 'purple'], ['Kinh nghiệm giải', 'green']]],
      [athleteIds[4], [['Cần cải thiện thể lực', 'orange']]],
      [athleteIds[5], [['Thành tích cao', 'green']]],
    ];
    const insTag = db.prepare(`INSERT INTO athlete_tags (athlete_id, name, normalized_name, color) VALUES (?, ?, ?, ?) ON CONFLICT (athlete_id, normalized_name) DO NOTHING`);
    const tagIds: Record<string, number> = {};
    for (const [aid, tags] of tagSets) {
      for (const [name, color] of tags) {
        insTag.run(aid, name, tagName(name), color);
        tagIds[name] = (db.prepare(`SELECT id FROM athlete_tags WHERE athlete_id = ? AND normalized_name = ?`).get(aid, tagName(name)) as { id: number }).id;
      }
    }

    // ==== Athlete hồ sơ bổ sung: tâm lý, sức khỏe, súng, tài liệu ====
    const insPsych = db.prepare(`INSERT INTO athlete_psychology (athlete_id, assessed_at, confidence, anxiety, focus, motivation, note) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    const insHealth = db.prepare(`INSERT INTO athlete_health (athlete_id, recorded_at, height, weight, resting_hr, vision_left, vision_right, injury_status, health_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insGun = db.prepare(`INSERT INTO athlete_guns (athlete_id, gun_kind, gun_serial, gun_caliber, gun_model, gun_manufacturer, gun_origin, note, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insDoc = db.prepare(`INSERT INTO athlete_documents (athlete_id, title, file_path, doc_type) VALUES (?, ?, ?, ?)`);
    athleteIds.forEach((aid, idx) => {
      const base = 5 + (idx % 4); // 5..8
      insPsych.run(aid, todayStr, base, base - 1, base + 1, base + 2, 'Khảo sát tâm lý định kỳ.');
      insHealth.run(aid, todayStr, 160 + idx * 3, 52 + idx * 4, 58 + idx * 2, 'Cận 0.5', 'Chuẩn', idx % 3 === 0 ? 'none' : 'none', 'Sức khỏe bình thường.');
      insGun.run(aid, idx % 2 === 0 ? 'súng ngắn hơi' : 'súng ngắn 25m', `SN-${1000 + idx}`, '4.5mm', idx % 2 === 0 ? 'Steyr LP10' : 'Pardini SP', 'Áo/Austria', 'Nội địa', 'Súng cấp phát theo tiêu chuẩn đội.', 0);
      insDoc.run(aid, 'Hồ sơ lý lịch VĐV', `/demo/documents/lylich-${aid}.pdf`, 'lylich');
    });

    // ==== Thi tuyển (Selection): nhóm/năm → giải → nội dung → pool → phiên chấm ====
    // Nam + nữ mùa 2026, mỗi bên 1-2 giải, nội dung theo template thật để analytics/xếp hạng hiển thị.
    const GENDERS: Array<['male' | 'female', number[]]> = [
      ['male', [athleteIds[0], athleteIds[2], athleteIds[4]]],
      ['female', [athleteIds[1], athleteIds[3], athleteIds[5]]],
    ];
    const insSeason = db.prepare(`INSERT OR IGNORE INTO selection_seasons (gender, year) VALUES (?, ?)`);
    const getSeason = db.prepare(`SELECT id FROM selection_seasons WHERE gender = ? AND year = ?`);
    const insSelComp = db.prepare(`INSERT INTO selection_competitions (season_id, name, sort_order, is_active) VALUES (?, ?, ?, 1)`);
    const insSelContent = db.prepare(`INSERT INTO selection_contents (competition_id, code, name, scoring_template, config_json, is_active) VALUES (?, ?, ?, ?, ?, 1)`);
    const insPool = db.prepare(`INSERT OR IGNORE INTO selection_pool (athlete_id, note) VALUES (?, ?)`);
    const insExam = db.prepare(`INSERT INTO selection_exams (name, content_id, exam_date, location, note, exam_type) VALUES (?, ?, ?, ?, ?, 'selection')`);
    const insParticipant = db.prepare(`INSERT INTO selection_exam_participants (exam_id, athlete_id, attendance_status, rank, score_payload_json, score_computed_json, note) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    const insSelPartTag = db.prepare(`INSERT OR IGNORE INTO selection_participant_tags (participant_id, tag_id) VALUES (?, ?)`);
    const insRecTag = db.prepare(`INSERT OR IGNORE INTO session_record_tags (session_record_id, tag_id) VALUES (?, ?)`);

    // Pool: toàn bộ VĐV mẫu vào pool thi tuyển.
    athleteIds.forEach((aid, idx) => insPool.run(aid, idx % 2 === 0 ? 'VĐV trọng điểm' : null));

    const contentForTemplate = new Map<string, number>();
    for (const [gender, gAthletes] of GENDERS) {
      insSeason.run(gender, 2026);
      const seasonId = (getSeason.get(gender, 2026) as { id: number }).id;
      const compId = insSelComp.run(seasonId, 'Giải tuyển chọn đầu mùa', 1).lastInsertRowid as number;
      insSelComp.run(seasonId, 'Giải khu vực', 2);
      const tpls: Array<[string, string, string]> = gender === 'male'
        ? [['APM', 'APM', '10m hơi'], ['RFP', 'RFP', '25m bắn nhanh'], ['STP', 'STP', '25m tiêu chuẩn']]
        : [['APM', 'APM', '10m hơi'], ['SPP', 'SPP', '25m thể thao']];
      for (const [tpl, code, name] of tpls) {
        const contentId = insSelContent.run(compId, code, name, tpl, '{}').lastInsertRowid as number;
        contentForTemplate.set(`${gender}-${tpl}`, contentId);
      }
      // Mỗi phiên chấm cách nhau vài ngày, mỗi nội dung 1 phiên; 2 VĐV hơn được chấm.
      let dayOffset = 2;
      for (const [tpl, code, name] of tpls) {
        const contentId = contentForTemplate.get(`${gender}-${tpl}`)!;
        const examDate = new Date(today);
        examDate.setDate(examDate.getDate() - dayOffset);
        const examId = insExam.run(`Phiên ${gender} ${name} ${examDate.toISOString().slice(0, 10)}`, contentId, examDate.toISOString().slice(0, 10), 'Trường bắn tỉnh', 'Phiên thi tuyển mẫu').lastInsertRowid as number;
        dayOffset += 3;
        const tplDef = getTemplate(tpl);
        // 2 VĐV đầu có điểm hoàn chỉnh để xếp hạng + analytics; VĐV còn lại để trống (mô phỏng chưa chấm).
        gAthletes.slice(0, 2).forEach((aid, ai) => {
          const payload = tplDef?.emptyPayload('{}') ?? {};
          if (tpl === 'APM') {
            const series = (payload as { series: Array<{ score: number | null }> }).series;
            series.forEach((s, si) => { s.score = Math.round((88 + ai * 3 + (si % 2)) * 10) / 10; });
          } else if (tpl === 'RFP') {
            const rounds = (payload as { rounds: Array<{ s8: { l1: { score: number | null }; l2: { score: number | null } }; s6: { l1: { score: number | null }; l2: { score: number | null } }; s4: { l1: { score: number | null }; l2: { score: number | null } } }> }).rounds;
            rounds.forEach((r) => { r.s8.l1.score = 48 + ai; r.s8.l2.score = 48 + ai; r.s6.l1.score = 47 + ai; r.s6.l2.score = 47 + ai; r.s4.l1.score = 46 + ai; r.s4.l2.score = 46 + ai; });
          } else if (tpl === 'STP') {
            const phases = ['phase1', 'phase2', 'phase3'] as const;
            for (const ph of phases) {
              const arr = (payload as unknown as Record<string, Array<{ score: number | null }>>)[ph];
              arr.forEach((s, si) => { s.score = 46 + ai + (si % 2); });
            }
          } else if (tpl === 'SPP') {
            const stages = (payload as { stages: Array<{ series: Array<{ score: number | null }> }> }).stages;
            stages.forEach((st) => { st.series.forEach((s, si) => { s.score = 46 + ai + (si % 2); }); });
          }
          const computed = computeScoreSheet(tpl, payload, '{}') as Record<string, unknown>;
          const participantId = insParticipant.run(examId, aid, 'present', null, JSON.stringify(payload), JSON.stringify(computed), null).lastInsertRowid as number;
          // Gán tag thuộc đúng VĐV của phiếu (tránh seed gắn nhầm tag VĐV khác).
          const ownedTag = db.prepare(
            `SELECT id FROM athlete_tags WHERE athlete_id = ? AND is_active = 1 ORDER BY id LIMIT 1`,
          ).get(aid) as { id: number } | undefined;
          if (ownedTag) insSelPartTag.run(participantId, ownedTag.id);
        });
        // VĐV còn lại: attendance chưa xử lý, payload rỗng.
        if (gAthletes[2]) {
          insParticipant.run(examId, gAthletes[2], 'pending', null, JSON.stringify(tplDef?.emptyPayload('{}') ?? {}), null, null);
        }
      }
    }

    // ==== Buổi tập: thêm record_errors (lỗi kỹ thuật) + tag vào phiếu điểm + session_equipment ====
    const someRecords = db.prepare(`
      SELECT sr.id, s.id AS sid FROM session_records sr JOIN sessions s ON s.id = sr.session_id
      WHERE sr.attendance_status IN ('present', 'late') AND sr.performance_score IS NOT NULL
      LIMIT 4
    `).all() as Array<{ id: number; sid: number }>;
    const errIdsArr = db.prepare(`SELECT id FROM technical_errors ORDER BY id`).all() as { id: number }[];
    const insRecErr = db.prepare(`INSERT INTO record_errors (session_record_id, error_id, severity, note) VALUES (?, ?, ?, ?)`);
    someRecords.forEach((r, i) => {
      insRecErr.run(r.id, errIdsArr[i % errIdsArr.length].id, i % 2 === 0 ? 'medium' : 'low', 'Ghi nhận từ buổi tập');
      if (Object.keys(tagIds).length) {
        insRecTag.run(r.id, tagIds[Object.keys(tagIds)[i % Object.keys(tagIds).length]]);
      }
    });
    const ammoRes = db.prepare(`SELECT id FROM resources WHERE resource_type = 'ammo' ORDER BY id LIMIT 1`).get() as { id: number } | undefined;
    const gunRes = db.prepare(`SELECT id FROM resources WHERE resource_type = 'gun' ORDER BY id LIMIT 1`).get() as { id: number } | undefined;
    if (ammoRes) {
      const insEquip = db.prepare(`INSERT INTO session_equipment (session_id, resource_id, line_kind, ammo_resource_id, qty_planned, qty_actual, note) VALUES (?, ?, ?, ?, ?, ?, ?)`);
      someRecords.forEach((r) => {
        insEquip.run(r.sid, gunRes?.id ?? ammoRes.id, 'gun', ammoRes.id, 1, 1, 'Súng + đạn dùng trong buổi');
      });
    }

    // ==== Kế hoạch (Plan board): lịch giáo án VĐV + kế hoạch đạn + kết quả bia đạn ====
    const stage1Id = stageIds['group_1'];
    if (stage1Id) {
      // Lịch giáo án cho 2 VĐV nhóm 1, cùng giáo án planId.
      const insAthPlan = db.prepare(`INSERT INTO plan_stage_athlete_plans (stage_id, athlete_id, plan_id, sort_order, start_date, end_date, weekdays) VALUES (?, ?, ?, ?, ?, ?, ?)`);
      insAthPlan.run(stage1Id, athleteIds[0], planId, 1, todayStr, stageEndStr, '[1,2,4]');
      insAthPlan.run(stage1Id, athleteIds[2], planId, 1, todayStr, stageEndStr, '[2,4,6]');
      // Kế hoạch đạn: mẫu A (nếu có) + dòng đạn thực.
      const ammoTemplate = db.prepare(`SELECT id FROM ammo_plan_templates ORDER BY sort_order, id LIMIT 1`).get() as { id: number } | undefined;
      const insAmmoSched = db.prepare(`INSERT INTO plan_stage_athlete_ammo_schedules (stage_id, athlete_id, template_id, name, start_date, end_date, weekdays, start_time, end_time, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      const insAmmoLine = db.prepare(`INSERT INTO plan_stage_athlete_ammo_schedule_lines (schedule_id, resource_id, quantity, sort_order) VALUES (?, ?, ?, ?)`);
      const schedId = insAmmoSched.run(stage1Id, athleteIds[0], ammoTemplate?.id ?? null, ammoTemplate ? 'Kế hoạch đạn A' : 'Kế hoạch đạn tuần', todayStr, stageEndStr, '[1,2,4]', '07:30', '09:30', 'Kế hoạch đạn theo mẫu').lastInsertRowid as number;
      if (ammoRes) {
        insAmmoLine.run(schedId, ammoRes.id, 30, 1);
        insAmmoLine.run(schedId, ammoRes.id, 50, 2);
      }
      // Kết quả bia đạn: 2 ngày, bia rfp25 (ngày + vị trí).
      const tgt = getSimulatedTarget('issf-rfp25');
      const insTgt = db.prepare(`INSERT INTO plan_stage_athlete_target_results (stage_id, athlete_id, target_date, target_id, shots, total_score, inner_tens, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
      if (tgt) {
        // Điểm trúng: gần tâm nhất (vòng ngoài đầu = vòng 10), phát sau dịch ra xa.
        const ringScores = tgt.ringOuterMm.length ? tgt.ringOuterMm.map((_, i) => Math.max(1, 10 - i)) : [10];
        const genShots = () => ringScores.map((score, i) => {
          const a = (i * 1.7 + 0.3) * 0.12;
          return { id: `shot-${i + 1}`, nx: Math.cos(a), ny: Math.sin(a), score, innerTen: i === 0 };
        });
        const [t1, t2] = [genShots(), genShots()];
        const tot1 = t1.reduce((s, sh) => s + Number(sh.score), 0);
        const tot2 = t2.reduce((s, sh) => s + Number(sh.score), 0);
        insTgt.run(stage1Id, athleteIds[0], todayStr, 'issf-rfp25', JSON.stringify(t1), tot1, 1, 'Bia bắn nhanh sáng nay');
        const d2 = new Date(today); d2.setDate(d2.getDate() - 1);
        insTgt.run(stage1Id, athleteIds[0], d2.toISOString().slice(0, 10), 'issf-rfp25', JSON.stringify(t2), tot2, 1, null);
      }
    }

    // ==== Nhật ký hoạt động đội (team_activity_log) — tab Lịch sử đội ====
    const insLog = db.prepare(`INSERT INTO team_activity_log (team_id, action, detail, meta_json) VALUES (?, ?, ?, ?)`);
    insLog.run(team1Id, 'training_plan.created', 'Tạo giáo án khắc phục giật cò', JSON.stringify({ planId }));
    insLog.run(team1Id, 'session.scored', 'Chấm điểm phiên buổi tập', null);
    insLog.run(team1Id, 'selection.exam_created', 'Tạo phiên thi tuyển mùa 2026', null);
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
