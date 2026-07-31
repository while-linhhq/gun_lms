/** GTR 6.3.4.5 — 25m Precision / Standard Pistol (PP25). */
import type { TargetViewport } from './target-face-layout';
import {
  buildRingGeometry,
  CARDINALS,
  labelRadius,
  pp25LabelFontSize,
  pp25RingStroke,
  TARGET_BLACK,
  TARGET_FRAME,
  TARGET_FRAME_EDGE,
  TARGET_LABEL_ON_BLACK,
  TARGET_LABEL_ON_PAPER,
  TARGET_LINE,
  TARGET_LINE_ON_BLACK,
  TARGET_PAPER,
} from './target-face-layout';
import { ISSF_PP25 } from '@shared/selection-scoring/issf-target-spec';

interface Props {
  viewport: TargetViewport;
  viewSize: number;
  innerTenR: number;
}

function Pp25Labels({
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
  const fs = pp25LabelFontSize(scale);
  return (
    <>
      {ISSF_PP25.printedScores.map((score) => {
        const lr = labelRadius(rings, score, innerTenR);
        if (lr < 2) return null;
        const onBlack = score >= ISSF_PP25.blackFromScore;
        const fill = onBlack ? TARGET_LABEL_ON_BLACK : TARGET_LABEL_ON_PAPER;
        return CARDINALS.map(({ key, dx, dy }) => (
          <text
            key={`${score}-${key}`}
            x={cx + dx * lr}
            y={cy + dy * lr}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize={fs}
            fontWeight={600}
            fontFamily="ui-sans-serif, system-ui, sans-serif"
            fill={fill}
            className="select-none pointer-events-none"
          >
            {score}
          </text>
        ));
      })}
    </>
  );
}

export function IssfPp25TargetLayers({ viewport, viewSize, innerTenR }: Props) {
  const { cx, cy, scale } = viewport;
  const rings = buildRingGeometry(ISSF_PP25.ringOuterMm, 1, scale);
  const cardR = (ISSF_PP25.cardVisibleMm / 2) * scale;
  const blackR = (ISSF_PP25.blackOuterMm / 2) * scale;
  const ringStroke = pp25RingStroke(scale);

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

      {/* Vùng đen 7–10, Ø 200 mm. */}
      <circle cx={cx} cy={cy} r={blackR} fill={TARGET_BLACK} />

      {rings.map((ring) => {
        const onBlack = ring.score >= ISSF_PP25.blackFromScore;
        return (
          <circle
            key={`ring-${ring.score}`}
            cx={cx}
            cy={cy}
            r={ring.r}
            fill="none"
            stroke={onBlack ? TARGET_LINE_ON_BLACK : TARGET_LINE}
            strokeWidth={ringStroke}
          />
        );
      })}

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

      <Pp25Labels cx={cx} cy={cy} rings={rings} innerTenR={innerTenR} scale={scale} />
    </>
  );
}
