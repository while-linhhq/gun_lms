/** Built-in ISSF targets for selection scoring (GTR 6.3.4.x).

 * Ring diameters = outer diameter of scoring zones (mm).

 * Map: APM→AP10, SPP+STP→PP25, RFP→RFP25.

 */



import type { ScoringTemplateId, SimShotMark } from './types';

import {

  ISSF_AP10,

  ISSF_PP25,

  ISSF_RFP25,

  ISSF_RIFLE50,

} from './issf-target-spec';



export type SimulatedTargetKind = 'ap10' | 'pp25' | 'rfp25' | 'rifle50';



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

  templates: ['RFP'],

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

  note: 'RIF · GTR 6.3.4.1 · thẻ 115 mm · đen Ø40,4 mm (vòng 4–10) · chấm thập phân .0–.9.',

};



export const SIMULATED_TARGETS: SimulatedTargetDef[] = [

  TARGET_AP10,

  TARGET_PP25,

  TARGET_RFP25,

  TARGET_RIFLE50,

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



/** ISSF: score by shot-hole inner edge touching ring boundary. */

function ringTouchEpsMm(_t: SimulatedTargetDef): number {

  return 0;

}



function shotTouchesRing(distMm: number, pelletR: number, boundaryR: number, eps: number): boolean {

  return distMm - pelletR <= boundaryR + eps;

}



/**

 * ISSF ring scoring — pellet edge rule, inner ten when full hole inside X ring.

 * Higher ring touch → higher score.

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

      const innerTenR = t.innerTenMm != null ? t.innerTenMm / 2 : null;

      const innerTen = innerTenR != null

        && score === 10

        && distMm + pelletR <= innerTenR + eps;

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
            : targetFaceMm(t);
  const faceR = faceMm / 2;
  return Math.hypot(nx, ny) * faceR;
}



/** Training decimal score 0.0–10.9 from center distance (pellet center). */
export function scoreDecimalFromNorm(t: SimulatedTargetDef, nx: number, ny: number): number {
  const distMm = distMmFromNorm(t, nx, ny);
  const rings = t.ringOuterMm;
  const maxR = rings[rings.length - 1] / 2;
  if (distMm >= maxR) return 0;

  const innerTenR = t.innerTenMm != null ? t.innerTenMm / 2 : 0;
  if (innerTenR > 0 && distMm <= innerTenR) {
    return 10 + 0.9 * (1 - distMm / innerTenR);
  }

  for (let i = 0; i < rings.length; i++) {
    const outerR = rings[i] / 2;
    const innerR = i === 0 ? innerTenR : rings[i - 1] / 2;
    if (distMm <= outerR) {
      const scoreInt = 10 - i;
      const span = outerR - innerR;
      if (span <= 0) return scoreInt;
      const frac = (outerR - distMm) / span;
      return Math.round((scoreInt + frac * 0.9) * 10) / 10;
    }
  }
  return 0;
}



export function scoreFromNorm(

  t: SimulatedTargetDef,

  nx: number,

  ny: number,

): { score: number; innerTen: boolean } {

  return scoreHitMm(t, distMmFromNorm(t, nx, ny));

}



/** Score one shot: integer ISSF for pistol/AP faces, decimal 0.0–10.9 for rifle50. */
export function scoreShotOnTarget(

  t: SimulatedTargetDef,

  nx: number,

  ny: number,

): { score: number; innerTen: boolean } {

  return t.kind === 'rifle50'

    ? { score: scoreDecimalFromNorm(t, nx, ny), innerTen: false }

    : scoreFromNorm(t, nx, ny);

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

  if (opts?.withInnerTens) {

    next.inner_tens = countSimInnerTens(shots);

  }

  return next;

}


