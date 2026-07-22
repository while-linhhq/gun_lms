/** Built-in ISSF-style simulated targets for selection scoring (no photo upload).
 * Ring diameters are outer diameters of scoring zones in millimetres (ISSF GTR approx).
 * Map: APM→AP10, SPP+STP→PP25, RFP→RFP25.
 */

import type { ScoringTemplateId, SimShotMark } from './types';

export type SimulatedTargetKind = 'ap10' | 'pp25' | 'rfp25';

export interface SimulatedTargetDef {
  id: string;
  kind: SimulatedTargetKind;
  code: string;
  name: string;
  nameVi: string;
  distance_m: 10 | 25;
  /** Form templates that use this face by default. */
  templates: ScoringTemplateId[];
  /** Outer diameter of black aiming mark (mm). */
  blackOuterMm: number;
  /**
   * Outer diameter (mm) of scoring rings 10…1 (index 0 = 10-ring).
   * RFP only uses 5–10 (length 6); precision/air use 1–10 (length 10).
   */
  ringOuterMm: number[];
  /** Inner-10 (X) diameter mm when applicable. */
  innerTenMm?: number;
  /** Lowest printed score ring (1 precision/air, 5 RFP). */
  scoreMin: number;
  note?: string;
}

/** ISSF 10m Air Pistol — black ≈ 59.5 mm (outer of 7-ring). */
export const TARGET_AP10: SimulatedTargetDef = {
  id: 'issf-ap10',
  kind: 'ap10',
  code: 'AP10',
  name: 'ISSF 10m Air Pistol',
  nameVi: 'Bia súng hơi 10m (AP)',
  distance_m: 10,
  templates: ['APM'],
  blackOuterMm: 59.5,
  // 10…1 outer diameters (mm)
  ringOuterMm: [11.5, 27.5, 43.5, 59.5, 75.5, 91.5, 107.5, 123.5, 139.5, 155.5],
  innerTenMm: 5.0,
  scoreMin: 1,
  note: 'Dùng cho form APM (10m Air Pistol).',
};

/** ISSF 25m Precision target — Sport Pistol & Standard Pistol (black ≈ 200 mm). */
export const TARGET_PP25: SimulatedTargetDef = {
  id: 'issf-pp25',
  kind: 'pp25',
  code: 'PP25',
  name: 'ISSF 25m Precision Pistol',
  nameVi: 'Bia chính xác 25m (SP / STP)',
  distance_m: 25,
  templates: ['SPP', 'STP'],
  blackOuterMm: 200,
  ringOuterMm: [50, 100, 150, 200, 250, 300, 350, 400, 450, 500],
  innerTenMm: 25,
  scoreMin: 1,
  note: 'Dùng cho form SPP (Sport Pistol) và STP (Standard Pistol).',
};

/** ISSF 25m Rapid Fire — black ≈ 500 mm (rings 5–10). */
export const TARGET_RFP25: SimulatedTargetDef = {
  id: 'issf-rfp25',
  kind: 'rfp25',
  code: 'RFP25',
  name: 'ISSF 25m Rapid Fire Pistol',
  nameVi: 'Bia bắn nhanh 25m (RFP)',
  distance_m: 25,
  templates: ['RFP'],
  blackOuterMm: 500,
  // 10…5 only
  ringOuterMm: [100, 180, 260, 340, 420, 500],
  scoreMin: 5,
  note: 'Dùng cho form RFP. Năm bia trên hàng, khoảng tâm ~75 cm (mô phỏng 1 mặt).',
};

/** Catalog of standard simulated targets (seed — not user-editable yet). */
export const SIMULATED_TARGETS: SimulatedTargetDef[] = [
  TARGET_AP10,
  TARGET_PP25,
  TARGET_RFP25,
];

export function getSimulatedTarget(id: string): SimulatedTargetDef | null {
  return SIMULATED_TARGETS.find((t) => t.id === id) ?? null;
}

export function defaultTargetForTemplate(templateId: ScoringTemplateId): SimulatedTargetDef {
  const hit = SIMULATED_TARGETS.find((t) => t.templates.includes(templateId));
  return hit ?? TARGET_AP10;
}

/** Max face diameter (outermost ring). */
export function targetFaceMm(t: SimulatedTargetDef): number {
  return Math.max(...t.ringOuterMm, t.blackOuterMm);
}

/**
 * Score a hit given distance from center in millimetres (pellet centre).
 * Returns integer ring score, optional inner-10 flag, or 0 if miss.
 */
export function scoreHitMm(
  t: SimulatedTargetDef,
  distMm: number,
): { score: number; innerTen: boolean } {
  if (!(distMm >= 0) || !Number.isFinite(distMm)) return { score: 0, innerTen: false };

  const rings = t.ringOuterMm;
  // rings[0] = 10, rings[1] = 9, …
  for (let i = 0; i < rings.length; i++) {
    const outerR = rings[i] / 2;
    if (distMm <= outerR + 1e-9) {
      const score = 10 - i;
      if (score < t.scoreMin) return { score: 0, innerTen: false };
      const innerTen = t.innerTenMm != null && distMm <= t.innerTenMm / 2 + 1e-9 && score === 10;
      return { score, innerTen };
    }
  }
  return { score: 0, innerTen: false };
}

/** Map SVG viewBox unit distance → mm (viewBox is square 0..size, center at size/2). */
export function distMmFromSvg(
  t: SimulatedTargetDef,
  svgX: number,
  svgY: number,
  viewSize: number,
): number {
  const face = targetFaceMm(t);
  const cx = viewSize / 2;
  const cy = viewSize / 2;
  const px = Math.hypot(svgX - cx, svgY - cy);
  return (px / (viewSize / 2)) * (face / 2);
}

/** Distance from face center (mm) for a normalized shot (-1..1 over face radius). */
export function distMmFromNorm(t: SimulatedTargetDef, nx: number, ny: number): number {
  const faceR = targetFaceMm(t) / 2;
  return Math.hypot(nx, ny) * faceR;
}

export function scoreFromNorm(
  t: SimulatedTargetDef,
  nx: number,
  ny: number,
): { score: number; innerTen: boolean } {
  return scoreHitMm(t, distMmFromNorm(t, nx, ny));
}

export function normalizeSimShots(raw: unknown): SimShotMark[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: SimShotMark[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<SimShotMark>;
    const nx = Number(r.nx);
    const ny = Number(r.ny);
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) continue;
    const score = Number(r.score);
    out.push({
      id: typeof r.id === 'string' && r.id ? r.id : `s${out.length}`,
      nx: Math.max(-1.5, Math.min(1.5, nx)),
      ny: Math.max(-1.5, Math.min(1.5, ny)),
      score: Number.isFinite(score) ? score : 0,
      innerTen: r.innerTen === true,
    });
  }
  return out.length ? out : null;
}

/** Sum of ring scores from simulated shots (null if no shots). */
export function sumSimShotScores(shots: SimShotMark[] | null | undefined): number | null {
  if (!shots?.length) return null;
  return shots.reduce((s, sh) => s + (sh.score ?? 0), 0);
}

export function countSimInnerTens(shots: SimShotMark[] | null | undefined): number | null {
  if (!shots?.length) return null;
  return shots.filter((sh) => sh.innerTen).length;
}

/** Apply auto score fields from sim_shots when present. */
export function withScoresFromShots<T extends { score?: number | null; sim_shots?: SimShotMark[] | null; inner_tens?: number | null }>(
  row: T,
  opts?: { withInnerTens?: boolean },
): T {
  const shots = row.sim_shots;
  if (!shots?.length) return row;
  const score = sumSimShotScores(shots);
  const next = { ...row, score };
  if (opts?.withInnerTens) {
    next.inner_tens = countSimInnerTens(shots);
  }
  return next;
}
