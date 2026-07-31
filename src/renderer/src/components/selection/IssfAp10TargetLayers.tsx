/** GTR 6.3.4.6 — 10m Air Pistol (APM / Air Pistol Men). Linear mm scale, no distortion. */
import type { TargetViewport } from './target-face-layout';
import {
  ap10LabelFontSize,
  ap10RingStroke,
  buildRingGeometry,
  CARDINALS,
  labelRadius,
  TARGET_BLACK,
  TARGET_FRAME,
  TARGET_FRAME_EDGE,
  TARGET_LABEL_ON_BLACK,
  TARGET_LABEL_ON_PAPER,
  TARGET_LINE,
  TARGET_LINE_ON_BLACK,
  TARGET_PAPER,
} from './target-face-layout';
import { ISSF_AP10 } from '@shared/selection-scoring/issf-target-spec';

interface Props {
  viewport: TargetViewport;
  viewSize: number;
  innerTenR: number;
}

const AP10_VERTICAL = [
  { key: 'n', dx: 0, dy: -1 },
  { key: 's', dx: 0, dy: 1 },
] as const;

/** Vòng 1–6 (trắng): chỉ trục dọc. Vòng 7–8 (đen): 4 hướng. 9–10: không in số. */
function Ap10Labels({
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
  return (
    <>
      {ISSF_AP10.printedScores.map((score) => {
        const lr = labelRadius(rings, score, innerTenR);
        if (lr < 1.5) return null;
        const fs = ap10LabelFontSize(scale);
        const onBlack = score >= ISSF_AP10.blackFromScore;
        const fill = onBlack ? TARGET_LABEL_ON_BLACK : TARGET_LABEL_ON_PAPER;
        const dirs = score <= 6 ? AP10_VERTICAL : CARDINALS;
        return dirs.map(({ key, dx, dy }) => (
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

export function IssfAp10TargetLayers({ viewport, viewSize, innerTenR }: Props) {
  const { cx, cy, scale } = viewport;
  const rings = buildRingGeometry(ISSF_AP10.ringOuterMm, 1, scale);
  const cardR = (ISSF_AP10.cardVisibleMm / 2) * scale;
  const blackR = (ISSF_AP10.blackOuterMm / 2) * scale;
  const ringStroke = ap10RingStroke(scale);

  return (
    <>
      <rect x={0} y={0} width={viewSize} height={viewSize} fill={TARGET_FRAME} />

      {/* Thẻ bia tối thiểu 170×170 mm — nền kem (vòng 6→1). */}
      <circle
        cx={cx}
        cy={cy}
        r={cardR + 1.2}
        fill={TARGET_FRAME}
        stroke={TARGET_FRAME_EDGE}
        strokeWidth={0.5}
      />
      <circle cx={cx} cy={cy} r={cardR} fill={TARGET_PAPER} />

      {/* Vùng ngắm đen: vòng 7–10, Ø 59,5 mm. */}
      <circle cx={cx} cy={cy} r={blackR} fill={TARGET_BLACK} />

      {rings.map((ring) => {
        const onBlack = ring.score >= ISSF_AP10.blackFromScore;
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

      {/* Hồng tâm (inner ten) Ø 5 mm — không ghi số; vòng 10 cũng không in (chấm ngầm 10đ). */}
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

      <Ap10Labels cx={cx} cy={cy} rings={rings} innerTenR={innerTenR} scale={scale} />
    </>
  );
}
