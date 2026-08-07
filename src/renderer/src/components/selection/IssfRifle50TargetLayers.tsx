/** GTR 6.3.4.1 — 50m Rifle (RIF50).
 * Giống AR: chấm trắng tâm nhỏ = 10đ (không vẽ vạch vòng 10);
 * các vòng 9→1 sát tâm theo cùng tỉ lệ AR (×145,4/45,5).
 */
import type { TargetViewport } from './target-face-layout';
import {
  buildRingGeometry,
  CARDINALS,
  labelRadius,
  TARGET_BLACK,
  TARGET_FRAME,
  TARGET_FRAME_EDGE,
  TARGET_LABEL_ON_BLACK,
  TARGET_LABEL_ON_PAPER,
  TARGET_LINE,
  TARGET_PAPER,
} from './target-face-layout';
import { ISSF_RIFLE50 } from '@shared/selection-scoring/issf-target-spec';

interface Props {
  viewport: TargetViewport;
  viewSize: number;
  innerTenR: number;
}

const RIFLE50_LINE_ON_BLACK = '#d8d2c6';

function Rifle50Labels({
  cx,
  cy,
  rings,
  scale,
}: {
  cx: number;
  cy: number;
  rings: ReturnType<typeof buildRingGeometry>;
  scale: number;
}) {
  const fs = Math.max(5, ISSF_RIFLE50.labelMaxHeightMm * scale * 1.35);
  return (
    <>
      {ISSF_RIFLE50.printedScores.map((score) => {
        const lr = labelRadius(rings, score, 0);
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

export function IssfRifle50TargetLayers({ viewport, viewSize }: Props) {
  const { cx, cy, scale } = viewport;
  const rings = buildRingGeometry(ISSF_RIFLE50.ringOuterMm, ISSF_RIFLE50.scoreMin, scale);
  const cardR = (ISSF_RIFLE50.cardVisibleMm / 2) * scale;
  const blackR = (ISSF_RIFLE50.blackOuterMm / 2) * scale;
  const ringStroke = Math.max(0.45, ISSF_RIFLE50.ringLineMm * scale);
  const centerR = rings.find((r) => r.score === 10)?.r ?? 0;

  // Không vẽ vạch vòng 10 — chấm trắng tâm nhỏ chính là 10đ.
  const drawnRings = rings.filter((ring) => ring.score !== 10);
  const whiteRings = drawnRings.filter((ring) => ring.r > blackR + 0.02);
  const blackRings = drawnRings.filter((ring) => ring.r <= blackR + 0.02);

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
      <circle cx={cx} cy={cy} r={cardR} fill={TARGET_PAPER} stroke="none" />

      {whiteRings.map((ring) => (
        <circle
          key={`ring-w-${ring.score}`}
          cx={cx}
          cy={cy}
          r={ring.r}
          fill="none"
          stroke={TARGET_LINE}
          strokeWidth={ringStroke}
        />
      ))}

      <circle cx={cx} cy={cy} r={blackR} fill={TARGET_BLACK} stroke="none" strokeWidth={0} />

      {blackRings.map((ring) => (
        <circle
          key={`ring-b-${ring.score}`}
          cx={cx}
          cy={cy}
          r={ring.r}
          fill="none"
          stroke={RIFLE50_LINE_ON_BLACK}
          strokeWidth={ringStroke}
        />
      ))}

      {/* Chấm trắng nhỏ = 10đ (giữ kích thước nhỏ; vòng 9 đã sát hơn). */}
      {centerR > 0 && (
        <circle cx={cx} cy={cy} r={centerR} fill={TARGET_PAPER} stroke="none" />
      )}

      <Rifle50Labels cx={cx} cy={cy} rings={rings} scale={scale} />
    </>
  );
}
