// SVG face for ISSF-style simulated targets.
import { useMemo, useRef, type MouseEvent } from 'react';
import {
  type SimulatedTargetDef,
  scoreFromNorm,
  scoreDecimalFromNorm,
  pelletRadiusSvg,
} from '@shared/selection-scoring/simulated-targets';
import type { SimShotMark } from '@shared/selection-scoring/types';
import { cn } from '@/components/ui';
import { IssfAp10TargetLayers } from './IssfAp10TargetLayers';
import { IssfPp25TargetLayers } from './IssfPp25TargetLayers';
import { IssfRfp25TargetLayers } from './IssfRfp25TargetLayers';
import { IssfRifle50TargetLayers } from './IssfRifle50TargetLayers';
import {
  resolveTargetViewport,
  TARGET_DISPLAY_SIZE,
  TARGET_PAD,
  TARGET_SCORING_SIZE,
  TARGET_VIEW,
} from './target-face-layout';

interface SimulatedTargetFaceProps {
  target: SimulatedTargetDef;
  shots?: SimShotMark[];
  onShotsChange?: (shots: SimShotMark[]) => void;
  /** When set, intercepts click placement (e.g. live match engine). Return false to reject. */
  onShotPlaced?: (nx: number, ny: number) => boolean;
  interactive?: boolean;
  readOnly?: boolean;
  className?: string;
  size?: number;
  maxShots?: number;
}

function scoreShot(t: SimulatedTargetDef, nx: number, ny: number): { score: number; innerTen: boolean } {
  return t.kind === 'rifle50'
    ? { score: scoreDecimalFromNorm(t, nx, ny), innerTen: false }
    : scoreFromNorm(t, nx, ny);
}

function rescoreShots(target: SimulatedTargetDef, shots: SimShotMark[]): SimShotMark[] {
  return shots.map((s) => {
    const { score, innerTen } = scoreShot(target, s.nx, s.ny);
    return { ...s, score, innerTen };
  });
}

function shotHoleStyle(score: number): { fill: string; stroke: string } {
  if (score >= 10) return { fill: '#14532d', stroke: '#bbf7d0' };
  if (score >= 9) return { fill: '#166534', stroke: '#dcfce7' };
  if (score >= 7) return { fill: '#854d0e', stroke: '#fef08a' };
  if (score > 0) return { fill: '#7f1d1d', stroke: '#fecaca' };
  return { fill: '#3f3f46', stroke: '#d4d4d8' };
}

export function SimulatedTargetFace({
  target,
  shots = [],
  onShotsChange,
  onShotPlaced,
  interactive = false,
  readOnly = false,
  className,
  size,
  maxShots = 0,
}: SimulatedTargetFaceProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const canEdit = interactive && !readOnly && (!!onShotsChange || !!onShotPlaced);
  const viewport = resolveTargetViewport(target, TARGET_VIEW, TARGET_PAD, false);
  const { cx, cy, faceRSvg, scale, normScale } = viewport;
  const innerTenR = target.innerTenMm != null ? (target.innerTenMm / 2) * scale : 0;
  const holeR = pelletRadiusSvg(target, scale);
  const issfPrecision = target.kind === 'pp25';
  const issfAp10 = target.kind === 'ap10';
  const issfRfp = target.kind === 'rfp25';
  const issfRifle = target.kind === 'rifle50';
  const displaySize = size ?? (canEdit ? TARGET_SCORING_SIZE : TARGET_DISPLAY_SIZE);

  const liveSum = useMemo(
    () => shots.reduce((a, s) => a + scoreShot(target, s.nx, s.ny).score, 0),
    [shots, target],
  );

  const pushShots = (next: SimShotMark[]) => {
    onShotsChange?.(rescoreShots(target, next));
  };

  const svgToNorm = (x: number, y: number) => ({
    nx: ((x - cx) / faceRSvg) * normScale,
    ny: ((y - cy) / faceRSvg) * normScale,
  });

  const normToSvg = (nx: number, ny: number) => ({
    x: cx + (nx / normScale) * faceRSvg,
    y: cy + (ny / normScale) * faceRSvg,
  });

  const onSvgClick = (e: MouseEvent<SVGSVGElement>) => {
    if (!canEdit) return;
    if (maxShots > 0 && shots.length >= maxShots) return;
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * TARGET_VIEW;
    const y = ((e.clientY - rect.top) / rect.height) * TARGET_VIEW;
    const { nx, ny } = svgToNorm(x, y);
    if (onShotPlaced) {
      onShotPlaced(nx, ny);
      return;
    }
    if (!onShotsChange) return;
    const { score, innerTen } = scoreShot(target, nx, ny);
    pushShots([...shots, {
      id: `${Date.now()}-${shots.length}`,
      nx,
      ny,
      score,
      innerTen,
    }]);
  };

  const drawn = shots.map((s) => {
    const scored = scoreShot(target, s.nx, s.ny);
    const pt = normToSvg(s.nx, s.ny);
    return { ...s, ...pt, score: scored.score, innerTen: scored.innerTen };
  });

  // 25m faces (PP25/RFP25) render smaller holes in SVG; keep the shot number visible
  // like the 10m face instead of dropping it below the old threshold.
  const holeLabelFs = holeR >= 4.5 ? 7 : holeR >= 2 ? 5.5 : 5;

  return (
    <div className={cn('space-y-3', className)}>
      <div className="overflow-hidden rounded-xl border border-zinc-700/80 bg-zinc-900 shadow-lg">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${TARGET_VIEW} ${TARGET_VIEW}`}
          width={displaySize}
          height={displaySize}
          style={{ width: '100%', height: 'auto', maxWidth: displaySize }}
          className={cn(
            'mx-auto block',
            canEdit && 'cursor-crosshair',
          )}
          onClick={onSvgClick}
          role={canEdit ? 'img' : 'presentation'}
          aria-label={target.nameVi}
        >
          {issfAp10 ? (
            <IssfAp10TargetLayers
              viewport={viewport}
              viewSize={TARGET_VIEW}
              innerTenR={innerTenR}
            />
          ) : issfPrecision ? (
            <IssfPp25TargetLayers
              viewport={viewport}
              viewSize={TARGET_VIEW}
              innerTenR={innerTenR}
            />
          ) : issfRfp ? (
            <IssfRfp25TargetLayers
              viewport={viewport}
              viewSize={TARGET_VIEW}
              innerTenR={innerTenR}
            />
          ) : issfRifle ? (
            <IssfRifle50TargetLayers
              viewport={viewport}
              viewSize={TARGET_VIEW}
              innerTenR={innerTenR}
            />
          ) : (
            <IssfPp25TargetLayers
              viewport={viewport}
              viewSize={TARGET_VIEW}
              innerTenR={innerTenR}
            />
          )}

          {drawn.map((s, i) => {
            const style = shotHoleStyle(s.score);
            return (
              <g key={s.id}>
                <circle
                  cx={s.x}
                  cy={s.y}
                  r={holeR + 0.6}
                  fill="none"
                  stroke={style.stroke}
                  strokeWidth={0.5}
                  opacity={0.55}
                />
                <circle
                  cx={s.x}
                  cy={s.y}
                  r={holeR}
                  fill={style.fill}
                  stroke="#fafafa"
                  strokeWidth={0.45}
                />
                {holeLabelFs > 0 && (
                  <text
                    x={s.x}
                    y={s.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={holeLabelFs}
                    fontWeight={700}
                    fill="#fff"
                    className="select-none pointer-events-none"
                  >
                    {i + 1}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        <div className="flex items-center justify-between border-t border-zinc-700/60 bg-zinc-900/90 px-3 py-2 text-[11px] text-zinc-400">
          <span className="font-medium tracking-wide text-zinc-300">
            {target.code}
            <span className="ml-1.5 font-normal text-zinc-500">ISSF {target.issfSection}</span>
          </span>
          <span className="tabular-nums">
            {shots.length} phát · Σ {issfRifle ? liveSum.toFixed(1) : liveSum}
            {shots.some((s) => scoreShot(target, s.nx, s.ny).innerTen)
              ? ` · X ${shots.filter((s) => scoreShot(target, s.nx, s.ny).innerTen).length}`
              : ''}
          </span>
        </div>
      </div>

      {canEdit && (
        <div className="flex items-center justify-center gap-2 text-xs">
          <button
            type="button"
            className="rounded-md border border-[var(--border)] px-3 py-1.5 text-[var(--text-muted)] transition hover:bg-[var(--bg-subtle)] disabled:opacity-40"
            disabled={!shots.length}
            onClick={() => pushShots(shots.slice(0, -1))}
          >
            Xóa phát cuối
          </button>
          <button
            type="button"
            className="rounded-md border border-[var(--border)] px-3 py-1.5 text-[var(--text-muted)] transition hover:bg-[var(--bg-subtle)] disabled:opacity-40"
            disabled={!shots.length}
            onClick={() => pushShots([])}
          >
            Xóa hết
          </button>
          {maxShots > 0 && (
            <span className="tabular-nums text-[var(--text-faint)]">
              {shots.length}/{maxShots}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
