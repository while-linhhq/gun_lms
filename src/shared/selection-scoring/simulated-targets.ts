/** Built-in ISSF targets for selection scoring (GTR 6.3.4.x).
 * Ring diameters = outer diameter of scoring zones (mm).
 * Map: APM→AP10, SPP+STP→PP25, RFP→RFP25; RIF50/AR10 assignable.
 */

import type { ScoringTemplateId, SimShotMark } from './types';
import {
  ISSF_AP10,
  ISSF_AR10,
  ISSF_PP25,
  ISSF_RFP25,
  ISSF_RIFLE50,
  ISSF_RIFLE50_V1,
} from './issf-target-spec';

export type SimulatedTargetKind = 'ap10' | 'pp25' | 'rfp25' | 'rifle50' | 'rifle50v1' | 'ar10';

export interface SimulatedTargetDef {
  id: string;
  kind: SimulatedTargetKind;
  code: string;
  name: string;
  nameVi: string;
  distance_m: number;
  /** ISSF GTR section (e.g. 6.3.4.6). */
  issfSection: string;
  templates: ScoringTemplateId[];
  blackOuterMm: number;
  ringOuterMm: number[];
  innerTenMm?: number;
  pelletDiameterMm: number;
  scoreMin: number;
  note?: string;
}

/** GTR 6.3.4.6 — 10m Air Pistol */
export const TARGET_AP10: SimulatedTargetDef = {
  id: 'issf-ap10',
  kind: 'ap10',
  code: 'AP10',
  name: 'ISSF 10m Air Pistol Men',
  nameVi: 'Bia Air Pistol Men (10m AP)',
  distance_m: 10,
  issfSection: ISSF_AP10.section,
  templates: ['APM'],
  blackOuterMm: ISSF_AP10.blackOuterMm,
  ringOuterMm: [...ISSF_AP10.ringOuterMm],
  innerTenMm: ISSF_AP10.innerTenMm,
  pelletDiameterMm: ISSF_AP10.pelletDiameterMm,
  scoreMin: 1,
  note: 'APM · Air Pistol Men · GTR 6.3.4.6 · thẻ 170 mm · đen Ø59,5 mm (vòng 7–10).',
};

/** GTR 6.3.4.5 — 25m Precision (Sport / Standard Pistol) */
export const TARGET_PP25: SimulatedTargetDef = {
  id: 'issf-pp25',
  kind: 'pp25',
  code: 'PP25',
  name: 'ISSF 25m Precision Pistol',
  nameVi: 'Bia chính xác 25m (SP / STP)',
  distance_m: 25,
  issfSection: ISSF_PP25.section,
  templates: ['SPP', 'STP'],
  blackOuterMm: ISSF_PP25.blackOuterMm,
  ringOuterMm: [...ISSF_PP25.ringOuterMm],
  innerTenMm: ISSF_PP25.innerTenMm,
  pelletDiameterMm: ISSF_PP25.pelletDiameterMm,
  scoreMin: 1,
  note: 'SPP / STP · GTR 6.3.4.5 · thẻ 550 mm · đen Ø200 mm (vòng 7–10).',
};

/** GTR 6.3.4.4 — 25m Rapid Fire Pistol */
export const TARGET_RFP25: SimulatedTargetDef = {
  id: 'issf-rfp25',
  kind: 'rfp25',
  code: 'RFP25',
  name: 'ISSF 25m Rapid Fire Pistol Men',
  nameVi: 'Bia bắn nhanh 25m Nam (RFP)',
  distance_m: 25,
  issfSection: ISSF_RFP25.section,
  templates: ['RFP', 'PAIR'],
  blackOuterMm: ISSF_RFP25.blackOuterMm,
  ringOuterMm: [...ISSF_RFP25.ringOuterMm],
  innerTenMm: ISSF_RFP25.innerTenMm,
  pelletDiameterMm: ISSF_RFP25.pelletDiameterMm,
  scoreMin: ISSF_RFP25.scoreMin,
  note: 'RFP · GTR 6.3.4.4. Số in dọc: 5–9. Vùng đen 5–10.',
};

/** GTR 6.3.4.1 — 50m Rifle. Chấm điểm phẩy .0–.9 theo tỉ lệ span vòng. */
export const TARGET_RIFLE50: SimulatedTargetDef = {
  id: 'issf-rifle50',
  kind: 'rifle50',
  code: 'RIF50',
  name: 'ISSF 50m Rifle',
  nameVi: 'Bia súng trường 50m (RIF)',
  distance_m: 50,
  issfSection: ISSF_RIFLE50.section,
  templates: [] as ScoringTemplateId[],
  blackOuterMm: ISSF_RIFLE50.blackOuterMm,
  ringOuterMm: [...ISSF_RIFLE50.ringOuterMm],
  innerTenMm: ISSF_RIFLE50.innerTenMm,
  pelletDiameterMm: ISSF_RIFLE50.pelletDiameterMm,
  scoreMin: ISSF_RIFLE50.scoreMin,
  note: 'RIF · kiểu AR · tâm nhỏ = 10đ · vòng sát tâm (×145,4/45,5) · đen Ø97,5 · điểm thập phân .0–.9.',
};

/** Bản RIF50 gốc (lúc pull) — giữ song song với bản đã chỉnh. */
export const TARGET_RIFLE50_V1: SimulatedTargetDef = {
  id: 'issf-rifle50-v1',
  kind: 'rifle50v1',
  code: 'RIF50-1',
  name: 'ISSF 50m Rifle (1)',
  nameVi: 'Bia súng trường 50m (1) (RIF)',
  distance_m: 50,
  issfSection: ISSF_RIFLE50_V1.section,
  templates: [] as ScoringTemplateId[],
  blackOuterMm: ISSF_RIFLE50_V1.blackOuterMm,
  ringOuterMm: [...ISSF_RIFLE50_V1.ringOuterMm],
  innerTenMm: ISSF_RIFLE50_V1.innerTenMm,
  pelletDiameterMm: ISSF_RIFLE50_V1.pelletDiameterMm,
  scoreMin: ISSF_RIFLE50_V1.scoreMin,
  note: 'RIF bản gốc · thẻ 115 mm · đen Ø40,4 mm (vòng 4–10) · số in 1–9 · chấm thập phân .0–.9.',
};

/** GTR 6.3.4.2 — 10m Air Rifle. Chấm điểm phẩy .0–.9. */
export const TARGET_AR10: SimulatedTargetDef = {
  id: 'issf-ar10',
  kind: 'ar10',
  code: 'AR10',
  name: 'ISSF 10m Air Rifle',
  nameVi: 'Bia súng trường hơi 10m (AR)',
  distance_m: 10,
  issfSection: ISSF_AR10.section,
  templates: [] as ScoringTemplateId[],
  blackOuterMm: ISSF_AR10.blackOuterMm,
  ringOuterMm: [...ISSF_AR10.ringOuterMm],
  pelletDiameterMm: ISSF_AR10.pelletDiameterMm,
  scoreMin: ISSF_AR10.scoreMin,
  note: 'AR · GTR 6.3.4.2 · vòng 1 Ø45,5 · đen Ø30,5 · viên Ø1,75 (cùng tỉ lệ RIF Ø5,6/145,4) · số in 1–8 · điểm thập phân .0–.9.',
};

export const SIMULATED_TARGETS: SimulatedTargetDef[] = [
  TARGET_AP10,
  TARGET_PP25,
  TARGET_RFP25,
  TARGET_RIFLE50,
  TARGET_RIFLE50_V1,
  TARGET_AR10,
];

export function getSimulatedTarget(id: string): SimulatedTargetDef | null {
  return SIMULATED_TARGETS.find((t) => t.id === id) ?? null;
}

export function defaultTargetForTemplate(templateId: ScoringTemplateId): SimulatedTargetDef {
  const hit = SIMULATED_TARGETS.find((t) => t.templates.includes(templateId));
  return hit ?? TARGET_AP10;
}

export function targetFaceMm(t: SimulatedTargetDef): number {
  return Math.max(...t.ringOuterMm, t.blackOuterMm);
}

export function usesDecimalScoring(t: SimulatedTargetDef): boolean {
  return t.kind === 'rifle50' || t.kind === 'rifle50v1' || t.kind === 'ar10';
}

/** ISSF: score by shot-hole inner edge touching ring boundary. */
function ringTouchEpsMm(_t: SimulatedTargetDef): number {
  return 0;
}

function shotTouchesRing(distMm: number, pelletR: number, boundaryR: number, eps: number): boolean {
  return distMm - pelletR <= boundaryR + eps;
}

/**
 * ISSF ring scoring — pellet inner-edge touch.
 * 10x (inner ten): cùng quy tắc chạm vạch hồng tâm (không yêu cầu cả lỗ nằm trong X).
 */
export function scoreHitMm(
  t: SimulatedTargetDef,
  distMm: number,
): { score: number; innerTen: boolean } {
  if (!(distMm >= 0) || !Number.isFinite(distMm)) return { score: 0, innerTen: false };

  const pelletR = t.pelletDiameterMm / 2;
  const eps = ringTouchEpsMm(t);
  const rings = t.ringOuterMm;

  for (let i = 0; i < rings.length; i++) {
    const score = 10 - i;
    if (score < t.scoreMin) break;
    const boundaryR = rings[i] / 2;
    if (shotTouchesRing(distMm, pelletR, boundaryR, eps)) {
      const innerTenR = t.innerTenMm != null && t.innerTenMm > 0 ? t.innerTenMm / 2 : null;
      // ISSF: chạm (hoặc trong) vòng inner-ten → 10x. Cùng edge rule với vòng điểm.
      const innerTen = innerTenR != null
        && score === 10
        && shotTouchesRing(distMm, pelletR, innerTenR, eps);
      return { score, innerTen };
    }
  }
  return { score: 0, innerTen: false };
}

export function tenZoneOuterRadiusMm(t: SimulatedTargetDef): number {
  return t.ringOuterMm[0] / 2;
}

export function pelletRadiusSvg(t: SimulatedTargetDef, scale: number): number {
  return (t.pelletDiameterMm / 2) * scale;
}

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

export function distMmFromNorm(t: SimulatedTargetDef, nx: number, ny: number): number {
  const faceMm =
    t.kind === 'ap10'
      ? ISSF_AP10.scoringFaceMm
      : t.kind === 'pp25'
        ? ISSF_PP25.scoringFaceMm
        : t.kind === 'rfp25'
          ? ISSF_RFP25.scoringFaceMm
          : t.kind === 'rifle50'
            ? ISSF_RIFLE50.scoringFaceMm
            : t.kind === 'rifle50v1'
              ? ISSF_RIFLE50_V1.scoringFaceMm
            : t.kind === 'ar10'
              ? ISSF_AR10.scoringFaceMm
              : targetFaceMm(t);
  const faceR = faceMm / 2;
  return Math.hypot(nx, ny) * faceR;
}

/** Bán kính “tâm” (mm) dùng cho logic bao trọn → 10.9.
 * RIF/AR: chấm trắng = vòng 10. RIF(1): vòng 10 lớn hơn viên → dùng inner-ten.
 */
function decimalCenterRadiusMm(t: SimulatedTargetDef): number {
  const ring10R = t.ringOuterMm[0] / 2;
  const pelletR = t.pelletDiameterMm / 2;
  if (pelletR + 1e-9 < ring10R && t.innerTenMm != null && t.innerTenMm > 0) {
    return t.innerTenMm / 2;
  }
  return ring10R;
}

/** Decimal 0.0–10.9 — chạm vạch = điểm vòng đó.
 * Vùng tâm (RIF / RIF(1) / AR): chỉ hai mức (không nội suy 10.1–10.8) —
 *   đè hết tâm (điểm tâm bia nằm trong lỗ đạn) → 10.9
 *   đè không hết (chỉ chồng một phần đĩa tâm) → 10.0
 */
export function scoreDecimalFromNorm(t: SimulatedTargetDef, nx: number, ny: number): number {
  const distMm = distMmFromNorm(t, nx, ny);
  const pelletR = t.pelletDiameterMm / 2;
  const rings = t.ringOuterMm;
  const ring10R = rings[0] / 2;
  const centerR = decimalCenterRadiusMm(t);
  const maxR = rings[rings.length - 1] / 2;
  const EPS = 1e-6;

  // Đè hết tâm: điểm giữa bia nằm trong lỗ đạn → 10.9
  if (distMm <= pelletR + EPS) return 10.9;

  // Đè không hết: lỗ đạn chồng đĩa tâm nhưng chưa phủ điểm tâm → 10.0
  const centerOverlapDist = centerR + pelletR;
  if (distMm <= centerOverlapDist + EPS) return 10.0;

  const gaugeMm = Math.max(0, distMm - pelletR);
  if (gaugeMm > maxR) return 0;

  // Trong vòng 10 nhưng chưa chạm tâm nhỏ (RIF(1)) → 10.0
  if (gaugeMm <= ring10R + EPS) return 10.0;

  // Vòng 9 → 1: vẫn thập phân .0–.9
  for (let i = 1; i < rings.length; i++) {
    const outerR = rings[i] / 2;
    const innerR = rings[i - 1] / 2;
    if (gaugeMm <= outerR) {
      const scoreInt = 10 - i;
      const span = outerR - innerR;
      if (span <= 0) return scoreInt;
      const frac = (outerR - gaugeMm) / span;
      return Math.round((scoreInt + frac * 0.9) * 10) / 10;
    }
  }
  return 0;
}

/**
 * Bán kính tâm viên (mm) để được đúng điểm thập phân `score` (0.0–10.9).
 * Dùng để vẽ vòng dẫn + đặt phát theo điểm nhập.
 */
export function pelletCenterDistMmForDecimalScore(
  t: SimulatedTargetDef,
  score: number,
): number | null {
  if (!Number.isFinite(score) || score < 0 || score > 10.9) return null;
  const pelletR = t.pelletDiameterMm / 2;
  const rings = t.ringOuterMm;
  const centerR = decimalCenterRadiusMm(t);
  const rounded = Math.round(score * 10) / 10;
  /** Tránh trùng biên float: .0 nằm trong vòng, .9 nằm ngoài vòng cao hơn. */
  const EDGE = 1e-4;

  if (rounded >= 10) {
    const centerOverlapDist = centerR + pelletR;
    // Chỉ 10.0 / 10.9 — nhập 10.1–10.8 đặt như 10.0 (đè mép tâm).
    if (rounded >= 10.9) return Math.max(0, pelletR - EDGE);
    return centerOverlapDist - EDGE;
  }

  if (rounded < 1) {
    // 0.x: ngoài vòng 1 — đặt vừa miss / sát mép ngoài
    const maxR = rings[rings.length - 1] / 2;
    return maxR + pelletR + 0.01;
  }

  const scoreInt = Math.floor(rounded + 1e-9);
  const frac = Math.min(1, Math.max(0, (rounded - scoreInt) / 0.9));
  const i = 10 - scoreInt;
  if (i < 1 || i >= rings.length) return null;
  const outerR = rings[i] / 2;
  const innerR = rings[i - 1] / 2;
  // .0 → sát mép ngoài (trong vòng); .9 → sát mép trong (ngoài vùng 10).
  const span = Math.max(0, outerR - innerR - 2 * EDGE);
  const gaugeMm = outerR - EDGE - frac * span;
  return gaugeMm + pelletR;
}

/** Đặt phát tại điểm thập phân + góc (rad, 0 = đông, + = thuận kim đồng hồ từ đông… dùng atan2). */
export function placeShotForDecimalScore(
  t: SimulatedTargetDef,
  score: number,
  angleRad: number,
): { nx: number; ny: number; score: number; innerTen: boolean } | null {
  const distMm = pelletCenterDistMmForDecimalScore(t, score);
  if (distMm == null) return null;
  const faceMm =
    t.kind === 'rifle50'
      ? ISSF_RIFLE50.scoringFaceMm
      : t.kind === 'rifle50v1'
        ? ISSF_RIFLE50_V1.scoringFaceMm
        : t.kind === 'ar10'
          ? ISSF_AR10.scoringFaceMm
          : targetFaceMm(t);
  const faceR = faceMm / 2;
  const nx = (Math.cos(angleRad) * distMm) / faceR;
  const ny = (Math.sin(angleRad) * distMm) / faceR;
  const scored = scoreShotOnTarget(t, nx, ny);
  return { nx, ny, score: scored.score, innerTen: scored.innerTen };
}

export function scoreFromNorm(
  t: SimulatedTargetDef,
  nx: number,
  ny: number,
): { score: number; innerTen: boolean } {
  return scoreHitMm(t, distMmFromNorm(t, nx, ny));
}

/** Score one shot: integer ISSF for pistol/AP faces, decimal 0.0–10.9 for rifle faces. */
export function scoreShotOnTarget(
  t: SimulatedTargetDef,
  nx: number,
  ny: number,
): { score: number; innerTen: boolean } {
  if (!usesDecimalScoring(t)) return scoreFromNorm(t, nx, ny);
  const score = scoreDecimalFromNorm(t, nx, ny);
  // X / inner ten: cả lỗ đạn nằm trong vòng X (cùng scoreHitMm).
  const { innerTen } = scoreFromNorm(t, nx, ny);
  return { score, innerTen };
}

export function rescoreSimShots(
  t: SimulatedTargetDef,
  shots: SimShotMark[] | null | undefined,
): SimShotMark[] | null {
  if (!shots?.length) return null;
  return shots.map((s) => {
    const { score, innerTen } = scoreShotOnTarget(t, s.nx, s.ny);
    return { ...s, score, innerTen };
  });
}

export function normalizeSimShots(
  raw: unknown,
  target?: SimulatedTargetDef,
): SimShotMark[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: SimShotMark[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<SimShotMark>;
    const nx = Number(r.nx);
    const ny = Number(r.ny);
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) continue;
    const base: SimShotMark = {
      id: typeof r.id === 'string' && r.id ? r.id : `s${out.length}`,
      nx: Math.max(-1.5, Math.min(1.5, nx)),
      ny: Math.max(-1.5, Math.min(1.5, ny)),
      score: 0,
      innerTen: false,
    };
    if (target) {
      const scored = scoreShotOnTarget(target, base.nx, base.ny);
      out.push({ ...base, score: scored.score, innerTen: scored.innerTen });
    } else {
      const score = Number(r.score);
      out.push({
        ...base,
        score: Number.isFinite(score) ? score : 0,
        innerTen: r.innerTen === true,
      });
    }
  }
  return out.length ? out : null;
}

export function sumSimShotScores(shots: SimShotMark[] | null | undefined): number | null {
  if (!shots?.length) return null;
  return shots.reduce((s, sh) => s + (sh.score ?? 0), 0);
}

export function countSimInnerTens(shots: SimShotMark[] | null | undefined): number | null {
  if (!shots?.length) return null;
  return shots.filter((sh) => sh.innerTen).length;
}

/** Số viên 10x nhập tay: null nếu trống; còn lại clamp 0..max (số nguyên). */
export function clampInnerTensInput(raw: unknown, max: number): number | null {
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || Number.isNaN(n)) return null;
  return Math.min(max, Math.max(0, Math.trunc(n)));
}

/** Gộp các phát từ nhiều loạt (read-only bia tổng quát). */
export function mergeSimShotsForOverview(
  groups: Array<SimShotMark[] | null | undefined>,
  idPrefix = 'ov',
): SimShotMark[] {
  const out: SimShotMark[] = [];
  groups.forEach((list, gi) => {
    if (!list?.length) return;
    list.forEach((s, si) => {
      out.push({ ...s, id: `${idPrefix}-${gi}-${si}-${s.id}` });
    });
  });
  return out;
}

export function withScoresFromShots<T extends { score?: number | null; sim_shots?: SimShotMark[] | null; inner_tens?: number | null }>(
  row: T,
  opts?: { withInnerTens?: boolean },
): T {
  const shots = row.sim_shots;
  if (!shots?.length) return row;
  const score = sumSimShotScores(shots);
  const next = { ...row, score };
  if (opts?.withInnerTens && (row.inner_tens == null || Number.isNaN(Number(row.inner_tens)))) {
    next.inner_tens = countSimInnerTens(shots);
  }
  return next;
}
