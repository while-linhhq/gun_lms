/** GTR 6.3.4.4 — 25m Rapid Fire Pistol Men. */
import type { TargetViewport } from './target-face-layout';
import {
  buildRingGeometry,
  labelRadius,
  rfpLabelFontSize,
  rfpRingStroke,
  TARGET_BLACK,
  TARGET_FRAME,
  TARGET_FRAME_EDGE,
  TARGET_LABEL_ON_BLACK,
  TARGET_LINE_ON_BLACK,
  TARGET_PAPER,
} from './target-face-layout';
import { ISSF_RFP25 } from '@shared/selection-scoring/issf-target-spec';

interface Props {
  viewport: TargetViewport;
  viewSize: number;
  innerTenR: number;
}

const RFP_VERTICAL = [
  { key: 'n', dx: 0, dy: -1 },
  { key: 's', dx: 0, dy: 1 },
] as const;

function RfpLabels({
  cx,
  cy,
  rings,
  innerTenR,
  scale,
}: {
  cx: number;
  cy: number;
  rings: ReturnType<typeof buildRingGeometry>;
  innerTenR: number;
  scale: number;
}) {
  const fs = rfpLabelFontSize(scale);
  return (
    <>
      {ISSF_RFP25.printedScores.map((score) => {
        const lr = labelRadius(rings, score, innerTenR);
        if (lr < 2) return null;
        return RFP_VERTICAL.map(({ key, dx, dy }) => (
          <text
            key={`${score}-${key}`}
            x={cx + dx * lr}
            y={cy + dy * lr}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize={fs}
            fontWeight={600}
            fontFamily="ui-sans-serif, system-ui, sans-serif"
            fill={TARGET_LABEL_ON_BLACK}
            className="select-none pointer-events-none"
          >
            {score}
          </text>
        ));
      })}
    </>
  );
}

/** Vạch ngắm trắng: từ mép đen (vòng 5) vào chạm rìa ngoài vòng 8. */
function RfpAimingLines({
  cx,
  cy,
  rOuter,
  rInner,
  scale,
}: {
  cx: number;
  cy: number;
  rOuter: number;
  rInner: number;
  scale: number;
}) {
  const span = rOuter - rInner;
  if (span <= 0) return null;
  const h = ISSF_RFP25.aimingLineHeightMm * scale;
  return (
    <>
      <rect x={cx - rOuter} y={cy - h / 2} width={span} height={h} fill={TARGET_PAPER} />
      <rect x={cx + rInner} y={cy - h / 2} width={span} height={h} fill={TARGET_PAPER} />
    </>
  );
}

export function IssfRfp25TargetLayers({ viewport, viewSize, innerTenR }: Props) {
  const { cx, cy, scale } = viewport;
  const rings = buildRingGeometry(ISSF_RFP25.ringOuterMm, ISSF_RFP25.scoreMin, scale);
  const cardR = (ISSF_RFP25.cardVisibleMm / 2) * scale;
  const blackR = (ISSF_RFP25.blackOuterMm / 2) * scale;
  const rOuter = blackR;
  // ringOuterMm: 10,9,8,7,6,5 — index 2 = Ø vòng 8 (260 mm) → rìa ngoài vòng 8.
  const r8Outer = (ISSF_RFP25.ringOuterMm[2] / 2) * scale;
  const ringStroke = rfpRingStroke(scale);

  return (
    <>
      <rect x={0} y={0} width={viewSize} height={viewSize} fill={TARGET_FRAME} />

      <circle
        cx={cx}
        cy={cy}
        r={cardR + 1.2}
        fill={TARGET_FRAME}
        stroke={TARGET_FRAME_EDGE}
        strokeWidth={0.5}
      />
      <circle cx={cx} cy={cy} r={cardR} fill={TARGET_PAPER} />

      {/* Vùng đen 5–10, Ø 500 mm. */}
      <circle cx={cx} cy={cy} r={blackR} fill={TARGET_BLACK} />

      {rings.map((ring) => (
        <circle
          key={`ring-${ring.score}`}
          cx={cx}
          cy={cy}
          r={ring.r}
          fill="none"
          stroke={TARGET_LINE_ON_BLACK}
          strokeWidth={ringStroke}
        />
      ))}

      {innerTenR > 0 && (
        <circle
          cx={cx}
          cy={cy}
          r={innerTenR}
          fill="none"
          stroke={TARGET_LINE_ON_BLACK}
          strokeWidth={ringStroke}
        />
      )}

      <RfpAimingLines cx={cx} cy={cy} rOuter={rOuter} rInner={r8Outer} scale={scale} />

      <RfpLabels cx={cx} cy={cy} rings={rings} innerTenR={innerTenR} scale={scale} />
    </>
  );
}
