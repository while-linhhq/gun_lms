/** SVG layout — ISSF simulated target faces. */
import type { SimulatedTargetDef } from '@shared/selection-scoring/simulated-targets';
import { targetFaceMm } from '@shared/selection-scoring/simulated-targets';
import { ISSF_AP10, ISSF_AR10, ISSF_PP25, ISSF_RFP25, ISSF_RIFLE50, ISSF_RIFLE50_V1 } from '@shared/selection-scoring/issf-target-spec';

export const TARGET_VIEW = 480;
export const TARGET_PAD = 10;
export const TARGET_DISPLAY_SIZE = 440;
export const TARGET_SCORING_SIZE = 680;

export const TARGET_FRAME = '#18181b';
export const TARGET_FRAME_EDGE = '#3f3f46';
export const TARGET_PAPER = '#f8f5ec';
export const TARGET_BLACK = '#0a0a0a';
export const TARGET_LINE = '#1a1a1a';
export const TARGET_LINE_ON_BLACK = '#8a8278';
export const TARGET_LABEL_ON_BLACK = '#ece8de';
export const TARGET_LABEL_ON_PAPER = '#1a1a1a';

export interface RingGeom {
  score: number;
  r: number;
}

export interface TargetViewport {
  cx: number;
  cy: number;
  faceRSvg: number;
  scale: number;
  viewDiameterMm: number;
  normScale: number;
}

/** Bán kính chấm điểm (mm) — ngoài cùng vòng 1. */
export function scoringFaceMm(target: SimulatedTargetDef): number {
  if (target.kind === 'ap10') return ISSF_AP10.scoringFaceMm;
  if (target.kind === 'pp25') return ISSF_PP25.scoringFaceMm;
  if (target.kind === 'rfp25') return ISSF_RFP25.scoringFaceMm;
  if (target.kind === 'rifle50') return ISSF_RIFLE50.scoringFaceMm;
  if (target.kind === 'rifle50v1') return ISSF_RIFLE50_V1.scoringFaceMm;
  if (target.kind === 'ar10') return ISSF_AR10.scoringFaceMm;
  return targetFaceMm(target);
}

/** Đường kính thẻ bia hiển thị (mm). */
export function displayCardDiameterMm(target: SimulatedTargetDef): number {
  if (target.kind === 'ap10') return ISSF_AP10.cardVisibleMm;
  if (target.kind === 'pp25') return ISSF_PP25.cardVisibleMm;
  if (target.kind === 'rfp25') return ISSF_RFP25.cardVisibleMm;
  if (target.kind === 'rifle50') return ISSF_RIFLE50.cardVisibleMm;
  if (target.kind === 'rifle50v1') return ISSF_RIFLE50_V1.cardVisibleMm;
  if (target.kind === 'ar10') return ISSF_AR10.cardVisibleMm;
  return targetFaceMm(target);
}

export function buildRingGeometry(
  ringOuterMm: readonly number[],
  scoreMin: number,
  scale: number,
): RingGeom[] {
  return ringOuterMm
    .map((d, i) => ({ score: 10 - i, r: (d / 2) * scale }))
    .filter((ring) => ring.score >= scoreMin)
    .sort((a, b) => a.r - b.r);
}

/** @deprecated Use buildRingGeometry with explicit rings */
export function buildRingGeometryFromTarget(target: SimulatedTargetDef, scale: number): RingGeom[] {
  return buildRingGeometry(target.ringOuterMm, target.scoreMin, scale);
}

export function ringByScore(rings: RingGeom[], score: number): RingGeom | undefined {
  return rings.find((r) => r.score === score);
}

export function labelRadius(rings: RingGeom[], score: number, innerTenR: number): number {
  const ring = ringByScore(rings, score);
  if (!ring) return 0;
  const higher = ringByScore(rings, score + 1);
  const innerR = higher ? higher.r : innerTenR;
  return (ring.r + innerR) / 2;
}

/** AP10: độ dày vạch vòng 0,1–0,2 mm. */
export function ap10RingStroke(scale: number): number {
  return Math.max(0.35, ISSF_AP10.ringLineMm * scale);
}

/** AP10: chiều cao số vòng ≤ 2 mm. */
export function ap10LabelFontSize(scale: number): number {
  return ISSF_AP10.labelMaxHeightMm * scale;
}

export function rfpRingStroke(scale: number): number {
  return Math.max(0.4, ISSF_RFP25.ringLineMm * scale);
}

export function rfpLabelFontSize(scale: number): number {
  return ISSF_RFP25.labelMaxHeightMm * scale;
}

export function pp25RingStroke(scale: number): number {
  return Math.max(0.4, ISSF_PP25.ringLineMm * scale);
}

export function pp25LabelFontSize(scale: number): number {
  return ISSF_PP25.labelMaxHeightMm * scale;
}

export function rifle50RingStroke(scale: number): number {
  return Math.max(0.4, ISSF_RIFLE50.ringLineMm * scale);
}

export function rifle50LabelFontSize(scale: number): number {
  return ISSF_RIFLE50.labelMaxHeightMm * scale;
}

export function focusViewDiameterMm(target: SimulatedTargetDef): number | null {
  // Phóng mặt chấm + lề ngoài vòng 1 (theo Ø viên) — AR/RIF cùng cách.
  if (target.kind === 'ar10') {
    return ISSF_AR10.scoringFaceMm + ISSF_AR10.pelletDiameterMm * 2.2;
  }
  if (target.kind === 'rifle50') {
    return ISSF_RIFLE50.scoringFaceMm + ISSF_RIFLE50.pelletDiameterMm * 2.2;
  }
  if (target.kind === 'rifle50v1') {
    return ISSF_RIFLE50_V1.scoringFaceMm + ISSF_RIFLE50_V1.pelletDiameterMm * 2.2;
  }
  return null;
}

export function resolveTargetViewport(
  target: SimulatedTargetDef,
  view: number,
  pad: number,
  scoringFocus: boolean,
): TargetViewport {
  const cx = view / 2;
  const cy = view / 2;
  const faceRSvg = (view - pad * 2) / 2;
  const faceMm = scoringFaceMm(target);
  const focusMm = scoringFocus ? focusViewDiameterMm(target) : null;
  const viewDiameterMm = focusMm ?? displayCardDiameterMm(target);
  const scale = (view - pad * 2) / viewDiameterMm;
  const normScale = viewDiameterMm / faceMm;
  return { cx, cy, faceRSvg, scale, viewDiameterMm, normScale };
}

const CARDINALS = [
  { key: 'n', dx: 0, dy: -1 },
  { key: 's', dx: 0, dy: 1 },
  { key: 'w', dx: -1, dy: 0 },
  { key: 'e', dx: 1, dy: 0 },
] as const;

export function cardinalLabelFontSize(_score: number, labelR: number): number {
  return Math.min(13, Math.max(6, labelR * 0.19));
}

export { CARDINALS };