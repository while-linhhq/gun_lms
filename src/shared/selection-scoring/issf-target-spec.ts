/** ISSF General Technical Rules (GTR) — target face specifications. */

export type IssfTargetKind = 'ap10' | 'pp25' | 'rfp25' | 'rifle50';

/** GTR 6.3.4.6 — 10m Air Pistol (APM / Air Pistol Men, SIUS Ascor) */
export const ISSF_AP10 = {
  section: '6.3.4.6',
  /** Outer scoring ring diameters 10→1 (mm). */
  ringOuterMm: [11.5, 27.5, 43.5, 59.5, 75.5, 91.5, 107.5, 123.5, 139.5, 155.5],
  innerTenMm: 5.0,
  /** Black centre — outer edge of ring 7 (mm). */
  blackOuterMm: 59.5,
  /** Minimum visible target card (mm). */
  cardVisibleMm: 170,
  /** Scoring face — outer edge of ring 1 (mm). */
  scoringFaceMm: 155.5,
  pelletDiameterMm: 4.5,
  /** Ring boundary line thickness 0.1–0.2 mm (mid). */
  ringLineMm: 0.15,
  /** Zone numbers max height (mm). */
  labelMaxHeightMm: 2,
  /** GTR: 1–8 in trên bia; 9–10 không in. Vùng trắng (1–6): chỉ trục dọc. */
  printedScores: [8, 7, 6, 5, 4, 3, 2, 1],
  labelLayout: 'cardinal' as const,
  blackFromScore: 7,
} as const;
/** GTR 6.3.4.5 — 25m Precision / Standard Pistol (SPP, STP) */
export const ISSF_PP25 = {
  section: '6.3.4.5',
  /** Outer diameters 10→1 (mm). */
  ringOuterMm: [50, 100, 150, 200, 250, 300, 350, 400, 450, 500],
  innerTenMm: 25,
  /** Black zone rings 7–10 (mm). */
  blackOuterMm: 200,
  /** Scoring face — outer edge of ring 1 (mm). */
  scoringFaceMm: 500,
  /** Square target card (mm). */
  cardVisibleMm: 550,
  pelletDiameterMm: 5.6,
  /** Ring lines: thin on black, dark on white. */
  ringLineMm: 0.75,
  /** Zone numbers ~5 mm high (GTR). */
  labelMaxHeightMm: 5,
  /** GTR: numbers 1–9 (10 unmarked). */
  printedScores: [9, 8, 7, 6, 5, 4, 3, 2, 1],
  labelLayout: 'cardinal' as const,
  blackFromScore: 7,
} as const;

/** GTR 6.3.4.4 — 25m Rapid Fire Pistol Men */
export const ISSF_RFP25 = {
  section: '6.3.4.4',
  /** Outer diameters 10→5 (mm) — GTR official. */
  ringOuterMm: [100, 180, 260, 340, 420, 500],
  innerTenMm: 50,
  /** Black zone rings 5–10 (mm). */
  blackOuterMm: 500,
  scoringFaceMm: 500,
  /** Minimum visible card width (mm). */
  cardVisibleMm: 550,
  pelletDiameterMm: 5.6,
  scoreMin: 5,
  /** Ring lines on black: 0.5–1.0 mm (mid). */
  ringLineMm: 0.75,
  /** Zone numbers ~5 mm high (GTR). */
  labelMaxHeightMm: 5,
  /** 5–9 on vertical axis only; 10 unmarked. */
  printedScores: [9, 8, 7, 6, 5],
  labelLayout: 'vertical' as const,
  blackFromScore: 5,
  /** Aiming line bar height (mm). Length = r5 − r9 per side (stops at ring 9). */
  aimingLineHeightMm: 5,
} as const;
/** GTR 6.3.4.1 — 50m Rifle (RIF). Điểm phẩy .0–.9 theo tỉ lệ span vòng. */
export const ISSF_RIFLE50 = {
  section: '6.3.4.1',
  /** Outer ring diameters 10→1 (mm). Vòng 10 Ø10,4; vòng 1 Ø100. */
  ringOuterMm: [10.4, 20.4, 30.4, 40.4, 50.4, 60.4, 70.4, 80.4, 90.4, 100],
  innerTenMm: 5.0,
  /** Black centre — outer edge of ring 4 (mm). Đen vòng 4–10. */
  blackOuterMm: 40.4,
  /** Scoring face — outer edge of ring 1 (mm). */
  scoringFaceMm: 100,
  /** Minimum visible target card (mm). */
  cardVisibleMm: 115,
  pelletDiameterMm: 5.6,
  /** Rings 1–10 scored. */
  scoreMin: 1,
  /** Ring boundary line thickness 0.2–0.4 mm (mid). */
  ringLineMm: 0.3,
  /** Zone numbers max height (mm). */
  labelMaxHeightMm: 2.5,
  /** GTR: 1–9 in trên bia; 10 không in. */
  printedScores: [9, 8, 7, 6, 5, 4, 3, 2, 1],
  labelLayout: 'cardinal' as const,
  blackFromScore: 4,
} as const;
export type IssfLabelLayout = 'cardinal' | 'vertical';

export function issfSpec(kind: IssfTargetKind) {
  switch (kind) {
    case 'ap10': return ISSF_AP10;
    case 'pp25': return ISSF_PP25;
    case 'rfp25': return ISSF_RFP25;
    case 'rifle50': return ISSF_RIFLE50;
  }
}

export function printedLabelScores(kind: IssfTargetKind): number[] {
  return [...issfSpec(kind).printedScores];
}

export function labelLayoutFor(kind: IssfTargetKind): IssfLabelLayout {
  return issfSpec(kind).labelLayout;
}

export function scoreOnBlackZone(kind: IssfTargetKind, score: number): boolean {
  return score >= issfSpec(kind).blackFromScore;
}

export function ringLineOnBlack(kind: IssfTargetKind, score: number): boolean {
  return score >= issfSpec(kind).blackFromScore;
}
