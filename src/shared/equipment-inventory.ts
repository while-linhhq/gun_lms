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

export interface AmmoStockStatus {
  resource_id: number;
  name: string;
  have: number;
  unit: string | null;
  need: number;
  sufficient: boolean;
  shortfall: number;
}

/** Kiểm tra tồn đạn — luôn trả về trạng thái khi có nhu cầu > 0. */
export function getAmmoStockStatus(
  ammoResourceId: number | undefined,
  needQty: number,
  resource: { id: number; name: string; current_qty: number; unit: string | null } | undefined,
): AmmoStockStatus | null {
  if (!ammoResourceId || needQty <= 0 || !resource) return null;
  const have = Number(resource.current_qty);
  const sufficient = have >= needQty;
  return {
    resource_id: ammoResourceId,
    name: resource.name,
    have,
    unit: resource.unit,
    need: needQty,
    sufficient,
    shortfall: sufficient ? 0 : needQty - have,
  };
}

/** Trả về cảnh báo khi thiếu tồn (need > have). */
export function checkAmmoStockShortfall(
  ammoResourceId: number | undefined,
  needQty: number,
  resource: { name: string; current_qty: number; unit: string | null } | undefined,
): StockWarning | null {
  const status = getAmmoStockStatus(
    ammoResourceId,
    needQty,
    resource ? { id: ammoResourceId ?? 0, ...resource } : undefined,
  );
  if (!status || status.sufficient) return null;
  return {
    resource_id: status.resource_id,
    name: status.name,
    need: status.need,
    have: status.have,
    unit: status.unit,
  };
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
  const session = db.prepare(`SELECT team_id FROM sessions WHERE id = ?`).get(sessionId) as
    { team_id: number | null } | undefined;
  if (!session?.team_id) return 0;

  const members = db.prepare(`
    SELECT tm.athlete_id
    FROM team_members tm
    JOIN athletes a ON a.id = tm.athlete_id
    WHERE tm.team_id = ? AND (a.status IS NULL OR a.status = '' OR a.status = 'active')
  `).all(session.team_id) as { athlete_id: number }[];

  const selectRec = db.prepare(`
    SELECT live_ammo, attendance_status FROM session_records WHERE session_id = ? AND athlete_id = ?
  `);

  let total = 0;
  for (const m of members) {
    const rec = selectRec.get(sessionId, m.athlete_id) as
      { live_ammo: number | null; attendance_status: string } | undefined;
    const status = rec?.attendance_status ?? 'present';
    if (status !== 'absent') {
      total += Number(rec?.live_ammo ?? 0);
    }
  }
  return total;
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

/** Reverse finalize txns by appending hoàn tác rows (audit trail preserved). */
export function reverseSessionInventoryTxns(db: InventoryDb, sessionId: number) {
  const txns = db.prepare(`
    SELECT rt.*, r.resource_type
    FROM resource_transactions rt
    JOIN resources r ON r.id = rt.resource_id
    WHERE rt.session_id = ?
      AND (rt.note LIKE 'Chốt buổi%' OR rt.note LIKE 'Mượn buổi%')
    ORDER BY rt.id DESC
  `).all(sessionId) as {
    id: number;
    resource_id: number;
    txn_type: string;
    quantity: number;
    resource_type: string;
  }[];

  const tx = db.transaction(() => {
    for (const t of txns) {
      const reverseType: 'in' | 'out' = t.txn_type === 'out' ? 'in' : 'out';
      const isGun = t.resource_type === 'gun';
      const prefix = isGun ? 'Trả buổi' : 'Hoàn tác';
      createTxn(
        db,
        t.resource_id,
        reverseType,
        Math.abs(t.quantity),
        sessionId,
        `${prefix} — mở lại buổi #${sessionId}`,
        { affectsStock: !isGun },
      );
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
  sessionId: number | null,
  note: string,
  options?: { affectsStock?: boolean },
) {
  const affectsStock = options?.affectsStock ?? true;
  db.prepare(`
    INSERT INTO resource_transactions (resource_id, txn_type, quantity, session_id, note)
    VALUES (?, ?, ?, ?, ?)
  `).run(resourceId, txnType, quantity, sessionId, note);
  if (affectsStock) {
    const delta = txnType === 'out' ? -Math.abs(quantity) : Math.abs(quantity);
    db.prepare(`UPDATE resources SET current_qty = current_qty + ? WHERE id = ?`).run(delta, resourceId);
  }
}

/** Ledger-only row when SKU is created with opening stock (qty already on resources row). */
export function recordInitialStockLedger(db: InventoryDb, resourceId: number, quantity: number) {
  if (quantity <= 0) return;
  createTxn(
    db,
    resourceId,
    'in',
    quantity,
    null,
    'Tồn khởi tạo khi thêm SKU',
    { affectsStock: false },
  );
}

export interface ResourceLedgerRow {
  id: number;
  resource_id: number;
  txn_type: string;
  quantity: number;
  session_id: number | null;
  txn_date: string;
  note: string | null;
  resource_name?: string;
  unit?: string | null;
  resource_type?: string;
  session_date?: string | null;
  session_title?: string | null;
  team_name?: string | null;
  balance_after?: number;
  inventory_finalized_at?: string | null;
}

export type ResourceMilestoneKind =
  | 'opening'
  | 'session_use'
  | 'session_undo'
  | 'manual_in'
  | 'manual_out'
  | 'gun_borrow'
  | 'gun_return';

export interface ResourceMilestoneRow {
  id: number;
  resource_id: number;
  milestone_kind: ResourceMilestoneKind;
  event_date: string;
  label: string;
  detail: string | null;
  quantity_change: number | null;
  /** stock = ảnh hưởng tồn kho; allocation = sổ mượn buổi tập (súng) */
  quantity_kind?: 'stock' | 'allocation';
  balance_after?: number;
  unit?: string | null;
  resource_type?: string;
  session_id: number | null;
  session_date: string | null;
  session_title: string | null;
  team_name: string | null;
  status: string;
  is_synthetic?: boolean;
}

function isGunLedgerNote(note: string | null | undefined): boolean {
  return !!note?.startsWith('Mượn buổi') || !!note?.startsWith('Trả buổi');
}

function isInitialStockNote(note: string | null | undefined): boolean {
  return !!note?.includes('Tồn khởi tạo');
}

function stockTxnDelta(row: Pick<ResourceLedgerRow, 'txn_type' | 'quantity' | 'note'>): number {
  if (isGunLedgerNote(row.note) || isInitialStockNote(row.note)) return 0;
  return row.txn_type === 'out' ? -Math.abs(row.quantity) : Math.abs(row.quantity);
}

function classifyMilestone(row: ResourceLedgerRow): ResourceMilestoneKind {
  const note = row.note ?? '';
  if (note.startsWith('Chốt buổi')) return 'session_use';
  if (note.startsWith('Hoàn tác')) return 'session_undo';
  if (note.startsWith('Mượn buổi')) return 'gun_borrow';
  if (note.startsWith('Trả buổi')) return 'gun_return';
  if (row.txn_type === 'in') return 'manual_in';
  return 'manual_out';
}

const MILESTONE_LABEL: Record<ResourceMilestoneKind, string> = {
  opening: 'Nhập kho ban đầu',
  session_use: 'Dùng cho buổi tập',
  session_undo: 'Hoàn tác chốt buổi',
  manual_in: 'Nhập kho',
  manual_out: 'Xuất kho',
  gun_borrow: 'Mượn cho buổi tập',
  gun_return: 'Hoàn tác ghi mượn',
};

const MILESTONE_STATUS: Record<ResourceMilestoneKind, string> = {
  opening: 'Tồn đầu',
  session_use: 'Hoàn thành',
  session_undo: 'Hoàn tác',
  manual_in: 'Nhập kho',
  manual_out: 'Xuất kho',
  gun_borrow: 'Ghi sổ mượn',
  gun_return: 'Hoàn tác ghi mượn',
};

function resolveMilestoneStatus(
  kind: ResourceMilestoneKind,
  row: ResourceLedgerRow & { inventory_finalized_at?: string | null },
  laterReturnForSession: boolean,
): string {
  if (kind === 'gun_borrow') {
    if (laterReturnForSession) return 'Hoàn tác ghi mượn';
    return MILESTONE_STATUS.gun_borrow;
  }
  return MILESTONE_STATUS[kind];
}

function milestoneQuantityMeta(
  kind: ResourceMilestoneKind,
  row: ResourceLedgerRow,
  stockDelta: number | null,
): { change: number | null; quantity_kind: 'stock' | 'allocation' } {
  if (kind === 'gun_borrow' || kind === 'gun_return') {
    return { change: Math.abs(row.quantity), quantity_kind: 'allocation' };
  }
  return { change: stockDelta, quantity_kind: 'stock' };
}

export function listResourceLedger(db: InventoryDb, resourceId: number): ResourceMilestoneRow[] {
  const resource = db.prepare(`
    SELECT id, current_qty, unit, resource_type FROM resources WHERE id = ?
  `).get(resourceId) as {
    id: number;
    current_qty: number;
    unit: string | null;
    resource_type: string;
  } | undefined;
  if (!resource) return [];

  const rows = db.prepare(`
    SELECT rt.*,
      r.name AS resource_name,
      r.unit,
      r.resource_type,
      s.session_date,
      s.title AS session_title,
      s.inventory_finalized_at,
      t.name AS team_name
    FROM resource_transactions rt
    JOIN resources r ON r.id = rt.resource_id
    LEFT JOIN sessions s ON s.id = rt.session_id
    LEFT JOIN teams t ON t.id = s.team_id
    WHERE rt.resource_id = ?
    ORDER BY rt.id ASC
  `).all(resourceId) as (ResourceLedgerRow & { inventory_finalized_at?: string | null })[];

  const hasLaterGunReturn = (borrowRowId: number, sessionId: number | null): boolean => {
    if (!sessionId) return false;
    return rows.some(
      (r) => r.session_id === sessionId
        && r.id > borrowRowId
        && r.note?.startsWith('Trả buổi'),
    );
  };

  const initialRow = rows.find((r) => isInitialStockNote(r.note));
  const netStockDelta = rows.reduce((sum, row) => sum + stockTxnDelta(row), 0);
  const openingQty = initialRow
    ? Math.abs(initialRow.quantity)
    : Math.max(0, resource.current_qty - netStockDelta);

  const milestones: ResourceMilestoneRow[] = [];

  if (openingQty > 0 || initialRow || rows.length > 0) {
    const synthetic = !initialRow && openingQty > 0;
    milestones.push({
      id: initialRow?.id ?? 0,
      resource_id: resourceId,
      milestone_kind: 'opening',
      event_date: initialRow?.txn_date ?? rows[0]?.txn_date ?? new Date().toISOString(),
      label: MILESTONE_LABEL.opening,
      detail: initialRow?.note ?? null,
      quantity_change: openingQty,
      quantity_kind: 'stock',
      balance_after: openingQty,
      unit: resource.unit,
      resource_type: resource.resource_type,
      session_id: null,
      session_date: null,
      session_title: null,
      team_name: null,
      status: MILESTONE_STATUS.opening,
      is_synthetic: synthetic,
    });
  }

  let balance = openingQty;
  for (const row of rows) {
    if (isInitialStockNote(row.note)) continue;

    const kind = classifyMilestone(row);
    const affectsBalance = !isGunLedgerNote(row.note);
    const delta = affectsBalance ? stockTxnDelta(row) : null;
    if (delta != null) balance += delta;
    const qtyMeta = milestoneQuantityMeta(kind, row, delta);
    const status = resolveMilestoneStatus(
      kind,
      row,
      kind === 'gun_borrow' ? hasLaterGunReturn(row.id, row.session_id) : false,
    );

    milestones.push({
      id: row.id,
      resource_id: resourceId,
      milestone_kind: kind,
      event_date: row.txn_date,
      label: MILESTONE_LABEL[kind],
      detail: row.note,
      quantity_change: qtyMeta.change,
      quantity_kind: qtyMeta.quantity_kind,
      balance_after: affectsBalance ? balance : undefined,
      unit: row.unit ?? resource.unit,
      resource_type: row.resource_type ?? resource.resource_type,
      session_id: row.session_id,
      session_date: row.session_date ?? null,
      session_title: row.session_title ?? null,
      team_name: row.team_name ?? null,
      status,
      is_synthetic: false,
    });
  }

  return milestones;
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

  if (warnings.length > 0) {
    const w = warnings[0];
    throw new Error(
      `${w.name}: kho còn ${w.have} ${w.unit ?? 'viên'}, cần ${w.need} khi chốt — nhập thêm đạn trước khi chốt kho.`,
    );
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
      if (qty > 0 && gun.resource_id) {
        const res = db.prepare(`SELECT name FROM resources WHERE id = ?`).get(gun.resource_id) as { name: string };
        const teamLabel = (session.team_name as string) ?? 'đội';
        createTxn(
          db,
          gun.resource_id,
          'out',
          qty,
          sessionId,
          `Mượn buổi #${sessionId} — ${res?.name ?? 'Súng'} (${qty} khẩu, ${teamLabel})`,
          { affectsStock: false },
        );
      }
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
  const session = db.prepare(`SELECT team_id FROM sessions WHERE id = ?`).get(sessionId) as
    { team_id: number | null } | undefined;
  if (!session?.team_id) return 0;

  const members = db.prepare(`
    SELECT tm.athlete_id
    FROM team_members tm
    JOIN athletes a ON a.id = tm.athlete_id
    WHERE tm.team_id = ? AND (a.status IS NULL OR a.status = '' OR a.status = 'active')
  `).all(session.team_id) as { athlete_id: number }[];

  if (!members.length) return 0;

  const selectRec = db.prepare(`
    SELECT attendance_status FROM session_records WHERE session_id = ? AND athlete_id = ?
  `);

  let count = 0;
  for (const m of members) {
    const rec = selectRec.get(sessionId, m.athlete_id) as { attendance_status: string } | undefined;
    const status = rec?.attendance_status ?? 'present';
    if (status !== 'absent') count += 1;
  }
  return count;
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

  if (!members.length) {
    throw new Error('Đội chưa có VĐV — thêm thành viên vào đội trước khi cấu hình đạn.');
  }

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
