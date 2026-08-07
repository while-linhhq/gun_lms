/** GTR 6.3.4.2 — 10m Air Rifle (AR10).
 * Cùng kiểu bia RIF50, khác tỉ lệ (bảng ISSF):
 *   AR  10:0,5 · 9:5,5 · 4:30,5 · 1:45,5
 * Trắng 1–3 · đen 4–10 · số 1–8 · tâm trắng = vòng 10.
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
import { ISSF_AR10 } from '@shared/selection-scoring/issf-target-spec';

interface Props {
  viewport: TargetViewport;
  viewSize: number;
}

/** Vạch trắng trên nền đen — rõ khi phóng mặt chấm. */
const AR10_LINE_ON_BLACK = '#d8d2c6';

function Ar10Labels({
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
  const fs = Math.max(5, ISSF_AR10.labelMaxHeightMm * scale * 1.35);
  return (
    <>
      {ISSF_AR10.printedScores.map((score) => {
        const lr = labelRadius(rings, score, 0);
        if (lr < 2) return null;
        const onBlack = score >= ISSF_AR10.blackFromScore;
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

export function IssfAirRifle10TargetLayers({ viewport, viewSize }: Props) {
  const { cx, cy, scale } = viewport;
  const rings = buildRingGeometry(ISSF_AR10.ringOuterMm, ISSF_AR10.scoreMin, scale);
  const cardR = (ISSF_AR10.cardVisibleMm / 2) * scale;
  const blackR = (ISSF_AR10.blackOuterMm / 2) * scale;
  const ringStroke = Math.max(0.45, ISSF_AR10.ringLineMm * scale);
  const tenR = rings.find((r) => r.score === 10)?.r ?? 0;

  const whiteRings = rings.filter((ring) => ring.r > blackR + 0.02);
  const blackRings = rings.filter((ring) => ring.r <= blackR + 0.02);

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

      {/* Đen vòng 4–10 — không viền thêm ở ranh trắng/đen. */}
      <circle cx={cx} cy={cy} r={blackR} fill={TARGET_BLACK} stroke="none" strokeWidth={0} />

      {blackRings.map((ring) => (
        <circle
          key={`ring-b-${ring.score}`}
          cx={cx}
          cy={cy}
          r={ring.r}
          fill="none"
          stroke={AR10_LINE_ON_BLACK}
          strokeWidth={ringStroke}
        />
      ))}

      {/* Vòng 10 — chấm trắng đúng Ø0,5 mm (theo scale). */}
      {tenR > 0 && (
        <circle cx={cx} cy={cy} r={tenR} fill={TARGET_PAPER} stroke="none" />
      )}

      <Ar10Labels cx={cx} cy={cy} rings={rings} scale={scale} />
    </>
  );
}
