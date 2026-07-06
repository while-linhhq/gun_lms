/**
 * Session inventory finalize / reopen — shared between Electron handlers and browser mock.
 */

interface InventoryDb {
  prepare(sql: string): {
    all(...params: unknown[]): unknown[];
    get(...params: unknown[]): unknown;
    run(...params: unknown[]): { lastInsertRowid: number; changes: number };
  };
  transaction<T extends (...args: unknown[]) => unknown>(fn: T): T;
}

export interface SessionEquipmentLine {
  id?: number;
  session_id: number;
  resource_id: number;
  resource_name?: string;
  line_kind: 'gun' | 'ammo' | 'target';
  ammo_resource_id?: number | null;
  ammo_resource_name?: string | null;
  qty_planned: number;
  qty_actual: number;
  note?: string | null;
}

export interface StockWarning {
  resource_id: number;
  name: string;
  need: number;
  have: number;
  unit: string | null;
}

export interface FinalizeResult {
  ok: boolean;
  finalized_at?: string;
  warnings: StockWarning[];
  ammo_deducted: number;
  ammo_resource_id?: number;
}

export function parseCompatibleAmmoIds(json: string | null | undefined): number[] {
  if (!json) return [];
  try {
    const arr = JSON.parse(json);
    return Array.isArray(arr) ? arr.map(Number).filter((n) => Number.isFinite(n) && n > 0) : [];
  } catch {
    return [];
  }
}

export function sumPresentLiveAmmo(db: InventoryDb, sessionId: number): number {
  const row = db.prepare(`
    SELECT COALESCE(SUM(live_ammo), 0) AS total
    FROM session_records
    WHERE session_id = ?
      AND attendance_status IN ('present', 'late')
  `).get(sessionId) as { total: number };
  return Number(row?.total ?? 0);
}

export function listSessionEquipment(db: InventoryDb, sessionId: number): SessionEquipmentLine[] {
  return db.prepare(`
    SELECT se.*,
      r.name AS resource_name,
      ar.name AS ammo_resource_name
    FROM session_equipment se
    JOIN resources r ON r.id = se.resource_id
    LEFT JOIN resources ar ON ar.id = se.ammo_resource_id
    WHERE se.session_id = ?
    ORDER BY se.id
  `).all(sessionId) as SessionEquipmentLine[];
}

export function saveSessionEquipment(
  db: InventoryDb,
  sessionId: number,
  lines: Omit<SessionEquipmentLine, 'id' | 'resource_name' | 'ammo_resource_name'>[],
) {
  const session = db.prepare(`SELECT inventory_finalized_at FROM sessions WHERE id = ?`).get(sessionId) as
    { inventory_finalized_at: string | null } | undefined;
  if (!session) throw new Error('Không tìm thấy buổi tập');
  if (session.inventory_finalized_at) throw new Error('Buổi đã chốt kho — mở lại trước khi sửa thiết bị');

  const tx = db.transaction(() => {
    db.prepare(`DELETE FROM session_equipment WHERE session_id = ?`).run(sessionId);
    const ins = db.prepare(`
      INSERT INTO session_equipment
        (session_id, resource_id, line_kind, ammo_resource_id, qty_planned, qty_actual, note)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const line of lines) {
      ins.run(
        sessionId,
        line.resource_id,
        line.line_kind,
        line.ammo_resource_id ?? null,
        line.qty_planned ?? 0,
        line.qty_actual ?? 0,
        line.note ?? null,
      );
    }
  });
  tx();
  return listSessionEquipment(db, sessionId);
}

/** Reverse all inventory transactions tied to a session. */
export function reverseSessionInventoryTxns(db: InventoryDb, sessionId: number) {
  const txns = db.prepare(`
    SELECT * FROM resource_transactions WHERE session_id = ? ORDER BY id DESC
  `).all(sessionId) as { id: number; resource_id: number; txn_type: string; quantity: number }[];

  const tx = db.transaction(() => {
    for (const t of txns) {
      const delta = t.txn_type === 'out' ? Math.abs(t.quantity)
        : t.txn_type === 'in' ? -Math.abs(t.quantity)
        : -t.quantity;
      db.prepare(`UPDATE resources SET current_qty = current_qty + ? WHERE id = ?`).run(delta, t.resource_id);
      db.prepare(`DELETE FROM resource_transactions WHERE id = ?`).run(t.id);
    }
    db.prepare(`UPDATE sessions SET inventory_finalized_at = NULL WHERE id = ?`).run(sessionId);
    db.prepare(`UPDATE session_equipment SET qty_actual = 0 WHERE session_id = ?`).run(sessionId);
  });
  tx();
}

function createTxn(
  db: InventoryDb,
  resourceId: number,
  txnType: 'in' | 'out',
  quantity: number,
  sessionId: number,
  note: string,
) {
  db.prepare(`
    INSERT INTO resource_transactions (resource_id, txn_type, quantity, session_id, note)
    VALUES (?, ?, ?, ?, ?)
  `).run(resourceId, txnType, quantity, sessionId, note);
  const delta = txnType === 'out' ? -Math.abs(quantity) : Math.abs(quantity);
  db.prepare(`UPDATE resources SET current_qty = current_qty + ? WHERE id = ?`).run(delta, resourceId);
}

export function finalizeSessionInventory(
  db: InventoryDb,
  sessionId: number,
  confirmLines?: { resource_id: number; line_kind: string; qty: number; ammo_resource_id?: number | null }[],
): FinalizeResult {
  const session = db.prepare(`
    SELECT s.*, t.name AS team_name
    FROM sessions s
    LEFT JOIN teams t ON t.id = s.team_id
    WHERE s.id = ?
  `).get(sessionId) as Record<string, unknown> | undefined;
  if (!session) throw new Error('Không tìm thấy buổi tập');
  if (session.inventory_finalized_at) throw new Error('Buổi đã chốt kho');

  const lines = listSessionEquipment(db, sessionId);
  const liveAmmoTotal = sumPresentLiveAmmo(db, sessionId);
  const gunLines = lines.filter((l) => l.line_kind === 'gun');
  const warnings: StockWarning[] = [];

  let ammoResourceId: number | undefined;
  if (gunLines.length > 0) {
    const primary = gunLines[0];
    ammoResourceId = primary.ammo_resource_id ?? undefined;
    if (!ammoResourceId) {
      const compat = parseCompatibleAmmoIds(
        (db.prepare(`SELECT compatible_ammo_ids FROM resources WHERE id = ?`).get(primary.resource_id) as
          { compatible_ammo_ids: string | null } | undefined)?.compatible_ammo_ids,
      );
      if (compat.length === 1) ammoResourceId = compat[0];
    }
  }
  const ammoLine = lines.find((l) => l.line_kind === 'ammo');
  if (!ammoResourceId && ammoLine) ammoResourceId = ammoLine.resource_id;

  const ammoQty = liveAmmoTotal;

  if (ammoQty > 0 && !ammoResourceId) {
    throw new Error('Chưa chọn loại đạn cho buổi — cấu hình súng/đạn trước khi chốt kho');
  }

  if (ammoResourceId && ammoQty > 0) {
    const res = db.prepare(`SELECT * FROM resources WHERE id = ?`).get(ammoResourceId) as
      { id: number; name: string; current_qty: number; unit: string | null } | undefined;
    if (res && res.current_qty < ammoQty) {
      warnings.push({
        resource_id: res.id,
        name: res.name,
        need: ammoQty,
        have: res.current_qty,
        unit: res.unit,
      });
    }
  }

  const tx = db.transaction(() => {
    if (confirmLines?.length) {
      for (const c of confirmLines) {
        db.prepare(`
          UPDATE session_equipment
          SET qty_actual = ?
          WHERE session_id = ? AND resource_id = ? AND line_kind = ?
        `).run(c.qty, sessionId, c.resource_id, c.line_kind);
      }
    }

    if (ammoResourceId && ammoQty > 0) {
      const res = db.prepare(`SELECT name FROM resources WHERE id = ?`).get(ammoResourceId) as { name: string };
      createTxn(
        db,
        ammoResourceId,
        'out',
        ammoQty,
        sessionId,
        `Chốt buổi #${sessionId} — ${res?.name ?? 'đạn'} (${ammoQty} viên, VĐV có mặt)`,
      );
      const existingAmmo = lines.find((l) => l.line_kind === 'ammo' && l.resource_id === ammoResourceId);
      if (existingAmmo?.id) {
        db.prepare(`
          UPDATE session_equipment SET qty_actual = ? WHERE id = ?
        `).run(ammoQty, existingAmmo.id);
      } else {
        db.prepare(`
          INSERT INTO session_equipment
            (session_id, resource_id, line_kind, ammo_resource_id, qty_planned, qty_actual, note)
          VALUES (?, ?, 'ammo', NULL, 0, ?, NULL)
        `).run(sessionId, ammoResourceId, ammoQty);
      }
    }

    for (const gun of gunLines) {
      const qty = confirmLines?.find((c) => c.resource_id === gun.resource_id && c.line_kind === 'gun')?.qty
        ?? gun.qty_planned
        ?? 0;
      db.prepare(`
        UPDATE session_equipment SET qty_actual = ? WHERE id = ?
      `).run(qty, gun.id);
    }

    const now = new Date().toISOString();
    db.prepare(`UPDATE sessions SET inventory_finalized_at = ? WHERE id = ?`).run(now, sessionId);
    return now;
  });

  const finalizedAt = tx();
  return {
    ok: warnings.length === 0,
    finalized_at: finalizedAt,
    warnings,
    ammo_deducted: ammoQty,
    ammo_resource_id: ammoResourceId,
  };
}

export function countPresentAthletes(db: InventoryDb, sessionId: number): number {
  const fromRecords = db.prepare(`
    SELECT COUNT(*) AS c FROM session_records
    WHERE session_id = ? AND attendance_status IN ('present', 'late')
  `).get(sessionId) as { c: number };
  if (Number(fromRecords?.c ?? 0) > 0) return Number(fromRecords.c);

  const session = db.prepare(`SELECT team_id FROM sessions WHERE id = ?`).get(sessionId) as
    { team_id: number | null } | undefined;
  if (!session?.team_id) return 0;
  const fromTeam = db.prepare(`
    SELECT COUNT(*) AS c
    FROM team_members tm
    JOIN athletes a ON a.id = tm.athlete_id
    WHERE tm.team_id = ? AND (a.status IS NULL OR a.status = '' OR a.status = 'active')
  `).get(session.team_id) as { c: number };
  return Number(fromTeam?.c ?? 0);
}

export function syncSessionAthleteShooting(db: InventoryDb, sessionId: number) {
  const session = db.prepare(`
    SELECT team_id, default_live_ammo_per_athlete, default_dry_fire_per_athlete, inventory_finalized_at
    FROM sessions WHERE id = ?
  `).get(sessionId) as {
    team_id: number | null;
    default_live_ammo_per_athlete: number | null;
    default_dry_fire_per_athlete: number | null;
    inventory_finalized_at: string | null;
  } | undefined;
  if (!session?.team_id) throw new Error('Không tìm thấy buổi tập');
  if (session.inventory_finalized_at) throw new Error('Buổi đã chốt kho');

  const livePer = Number(session.default_live_ammo_per_athlete ?? 0);
  const dryPer = Number(session.default_dry_fire_per_athlete ?? 0);

  const members = db.prepare(`
    SELECT tm.athlete_id
    FROM team_members tm
    JOIN athletes a ON a.id = tm.athlete_id
    WHERE tm.team_id = ? AND (a.status IS NULL OR a.status = '' OR a.status = 'active')
  `).all(session.team_id) as { athlete_id: number }[];

  const selectRec = db.prepare(`
    SELECT id, attendance_status FROM session_records WHERE session_id = ? AND athlete_id = ?
  `);
  const insertRec = db.prepare(`
    INSERT INTO session_records (session_id, athlete_id, attendance_status, live_ammo, dry_fire)
    VALUES (?, ?, 'present', ?, ?)
  `);
  const updateRec = db.prepare(`
    UPDATE session_records SET live_ammo = ?, dry_fire = ? WHERE id = ?
  `);

  let presentCount = 0;
  for (const m of members) {
    const rec = selectRec.get(sessionId, m.athlete_id) as { id: number; attendance_status: string } | undefined;
    const status = rec?.attendance_status ?? 'present';
    const absent = status === 'absent';
    const live = absent ? 0 : livePer;
    const dry = absent ? 0 : dryPer;
    if (!absent) presentCount += 1;
    if (rec) {
      updateRec.run(live, dry, rec.id);
    } else {
      insertRec.run(sessionId, m.athlete_id, live, dry);
    }
  }

  return {
    present_count: presentCount,
    total_live_ammo: presentCount * livePer,
    live_per_athlete: livePer,
    dry_per_athlete: dryPer,
  };
}

export function updateSessionShootingDefaults(
  db: InventoryDb,
  sessionId: number,
  defaults: { default_live_ammo_per_athlete: number; default_dry_fire_per_athlete: number },
) {
  const session = db.prepare(`SELECT inventory_finalized_at FROM sessions WHERE id = ?`).get(sessionId) as
    { inventory_finalized_at: string | null } | undefined;
  if (!session) throw new Error('Không tìm thấy buổi tập');
  if (session.inventory_finalized_at) throw new Error('Buổi đã chốt kho — mở lại trước khi sửa');

  db.prepare(`
    UPDATE sessions
    SET default_live_ammo_per_athlete = ?, default_dry_fire_per_athlete = ?
    WHERE id = ?
  `).run(defaults.default_live_ammo_per_athlete, defaults.default_dry_fire_per_athlete, sessionId);

  return syncSessionAthleteShooting(db, sessionId);
}

export function getSessionShootingSummary(db: InventoryDb, sessionId: number) {
  const session = db.prepare(`
    SELECT default_live_ammo_per_athlete, default_dry_fire_per_athlete
    FROM sessions WHERE id = ?
  `).get(sessionId) as {
    default_live_ammo_per_athlete: number | null;
    default_dry_fire_per_athlete: number | null;
  } | undefined;
  const presentCount = countPresentAthletes(db, sessionId);
  const totalLive = sumPresentLiveAmmo(db, sessionId);
  const livePer = Number(session?.default_live_ammo_per_athlete ?? 0);
  const dryPer = Number(session?.default_dry_fire_per_athlete ?? 0);
  return {
    present_count: presentCount,
    total_live_ammo: totalLive,
    live_per_athlete: livePer,
    dry_per_athlete: dryPer,
    projected_total: presentCount * livePer,
  };
}

export function reopenSessionInventory(db: InventoryDb, sessionId: number) {
  const session = db.prepare(`SELECT inventory_finalized_at FROM sessions WHERE id = ?`).get(sessionId) as
    { inventory_finalized_at: string | null } | undefined;
  if (!session) throw new Error('Không tìm thấy buổi tập');
  if (!session.inventory_finalized_at) throw new Error('Buổi chưa chốt kho');
  reverseSessionInventoryTxns(db, sessionId);
  return { ok: true };
}
