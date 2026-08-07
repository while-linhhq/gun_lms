/** GTR 6.3.4.1 — 50m Rifle (RIF50). Đen vòng 4–10; số in 1–9; điểm phẩy .0–.9. */
import type { TargetViewport } from './target-face-layout';
import {
  buildRingGeometry,
  CARDINALS,
  labelRadius,
  rifle50LabelFontSize,
  rifle50RingStroke,
  TARGET_BLACK,
  TARGET_FRAME,
  TARGET_FRAME_EDGE,
  TARGET_LABEL_ON_BLACK,
  TARGET_LABEL_ON_PAPER,
  TARGET_LINE,
  TARGET_LINE_ON_BLACK,
  TARGET_PAPER,
} from './target-face-layout';
import { ISSF_RIFLE50 } from '@shared/selection-scoring/issf-target-spec';

interface Props {
  viewport: TargetViewport;
  viewSize: number;
  innerTenR: number;
}

function Rifle50Labels({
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
  const fs = rifle50LabelFontSize(scale);
  return (
    <>
      {ISSF_RIFLE50.printedScores.map((score) => {
        const lr = labelRadius(rings, score, innerTenR);
        if (lr < 2) return null;
        const onBlack = score >= ISSF_RIFLE50.blackFromScore;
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

export function IssfRifle50TargetLayers({ viewport, viewSize, innerTenR }: Props) {
  const { cx, cy, scale } = viewport;
  const rings = buildRingGeometry(ISSF_RIFLE50.ringOuterMm, ISSF_RIFLE50.scoreMin, scale);
  const cardR = (ISSF_RIFLE50.cardVisibleMm / 2) * scale;
  const blackR = (ISSF_RIFLE50.blackOuterMm / 2) * scale;
  const ringStroke = rifle50RingStroke(scale);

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

      {/* Vùng đen 4–10, Ø 40,4 mm. */}
      <circle cx={cx} cy={cy} r={blackR} fill={TARGET_BLACK} />

      {rings.map((ring) => {
        const onBlack = ring.score >= ISSF_RIFLE50.blackFromScore;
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

      <Rifle50Labels cx={cx} cy={cy} rings={rings} innerTenR={innerTenR} scale={scale} />
    </>
  );
}
