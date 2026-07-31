import type { RingGeom, TargetViewport } from './target-face-layout';
import {
  buildRingGeometryFromTarget,
  cardinalLabelFontSize,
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
import type { SimulatedTargetDef } from '@shared/selection-scoring/simulated-targets';
import {
  labelLayoutFor,
  printedLabelScores,
  ringLineOnBlack,
  scoreOnBlackZone,
} from '@shared/selection-scoring/issf-target-spec';

interface LayerProps {
  target: SimulatedTargetDef;
  viewport: TargetViewport;
  viewSize: number;
  innerTenR: number;
}

const VERTICAL_LABELS = [
  { key: 'n', dx: 0, dy: -1 },
  { key: 's', dx: 0, dy: 1 },
] as const;

function ringStrokeWidth(score: number): number {
  if (score === 7 || score === 5) return 1.05;
  return 0.85;
}

function IssfLabels({
  cx,
  cy,
  target,
  rings,
  innerTenR,
}: {
  cx: number;
  cy: number;
  target: SimulatedTargetDef;
  rings: RingGeom[];
  innerTenR: number;
}) {
  const layout = labelLayoutFor(target.kind);
  const scores = printedLabelScores(target.kind);
  const dirs = layout === 'vertical' ? VERTICAL_LABELS : CARDINALS;

  return (
    <>
      {scores.map((score) => {
        const lr = labelRadius(rings, score, innerTenR);
        if (lr < 2) return null;
        const fs = cardinalLabelFontSize(score, lr);
        const onBlack = scoreOnBlackZone(target.kind, score);
        const fill = onBlack ? TARGET_LABEL_ON_BLACK : TARGET_LABEL_ON_PAPER;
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

/** GTR 6.3.4.6 / 6.3.4.5 — nền đen tâm (7–10), trắng ngoài (1–6). */
export function IssfPrecisionTargetLayers({ target, viewport, viewSize, innerTenR }: LayerProps) {
  const { cx, cy, scale } = viewport;
  const rings = buildRingGeometryFromTarget(target, scale);
  const outer = rings[rings.length - 1];
  const blackR = (target.blackOuterMm / 2) * scale;

  return (
    <>
      <rect x={0} y={0} width={viewSize} height={viewSize} fill={TARGET_FRAME} />

      {outer && (
        <circle
          cx={cx}
          cy={cy}
          r={outer.r + 1.5}
          fill={TARGET_FRAME}
          stroke={TARGET_FRAME_EDGE}
          strokeWidth={0.6}
        />
      )}

      {outer && <circle cx={cx} cy={cy} r={outer.r} fill={TARGET_PAPER} />}

      <circle cx={cx} cy={cy} r={blackR} fill={TARGET_BLACK} />

      {rings.map((ring) => {
        const onBlack = ringLineOnBlack(target.kind, ring.score);
        return (
          <circle
            key={`ring-${ring.score}`}
            cx={cx}
            cy={cy}
            r={ring.r}
            fill="none"
            stroke={onBlack ? TARGET_LINE_ON_BLACK : TARGET_LINE}
            strokeWidth={ringStrokeWidth(ring.score)}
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
          strokeWidth={0.9}
        />
      )}

      <IssfLabels cx={cx} cy={cy} target={target} rings={rings} innerTenR={innerTenR} />
    </>
  );
}

export type { RingGeom };
