// SVG face for ISSF-style simulated targets + optional click-to-mark shots.
import { useMemo, useRef, useState, type MouseEvent } from 'react';
import {
  type SimulatedTargetDef,
  targetFaceMm,
  scoreHitMm,
  distMmFromSvg,
} from '@shared/selection-scoring/simulated-targets';
import { Badge, Button, cn } from '@/components/ui';

const VIEW = 320;

export interface SimShot {
  id: string;
  x: number; // svg coords
  y: number;
  score: number;
  innerTen: boolean;
}

interface SimulatedTargetFaceProps {
  target: SimulatedTargetDef;
  /** Allow placing practice shots by click. */
  interactive?: boolean;
  className?: string;
  size?: number;
}

export function SimulatedTargetFace({
  target,
  interactive = false,
  className,
  size = VIEW,
}: SimulatedTargetFaceProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [shots, setShots] = useState<SimShot[]>([]);
  const faceMm = targetFaceMm(target);
  const cx = VIEW / 2;
  const cy = VIEW / 2;
  const scale = VIEW / faceMm; // px per mm in viewBox units

  const rings = useMemo(() => {
    // Draw outer → inner so higher scores sit on top labels
    return target.ringOuterMm
      .map((d, i) => ({ score: 10 - i, r: (d / 2) * scale }))
      .sort((a, b) => b.r - a.r);
  }, [target, scale]);

  const blackR = (target.blackOuterMm / 2) * scale;

  const onSvgClick = (e: MouseEvent<SVGSVGElement>) => {
    if (!interactive) return;
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * VIEW;
    const y = ((e.clientY - rect.top) / rect.height) * VIEW;
    const dist = distMmFromSvg(target, x, y, VIEW);
    const { score, innerTen } = scoreHitMm(target, dist);
    setShots((prev) => [
      ...prev,
      { id: `${Date.now()}-${prev.length}`, x, y, score, innerTen },
    ]);
  };

  const total = shots.reduce((s, sh) => s + sh.score, 0);
  const xCount = shots.filter((s) => s.innerTen).length;

  return (
    <div className={cn('space-y-3', className)}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VIEW} ${VIEW}`}
        width={size}
        height={size}
        className={cn(
          'mx-auto block rounded-lg border border-[var(--border)] bg-[#f4f1e8] shadow-inner',
          interactive && 'cursor-crosshair',
        )}
        onClick={onSvgClick}
        role={interactive ? 'img' : 'presentation'}
        aria-label={target.nameVi}
      >
        {/* Paper */}
        <rect x={0} y={0} width={VIEW} height={VIEW} fill="#f7f4ec" />

        {/* White outer rings then black aiming area */}
        {rings.map((ring) => {
          const inBlack = ring.r <= blackR + 0.5;
          return (
            <circle
              key={ring.score}
              cx={cx}
              cy={cy}
              r={ring.r}
              fill={inBlack ? '#1a1a1a' : 'none'}
              stroke={inBlack ? '#e8e4d8' : '#222'}
              strokeWidth={0.8}
            />
          );
        })}

        {/* Ensure black disc under rings that fall inside black */}
        <circle cx={cx} cy={cy} r={blackR} fill="#1a1a1a" opacity={0.15} />

        {/* Ring score labels (white on black, dark on white) */}
        {rings.map((ring) => {
          if (ring.score < target.scoreMin) return null;
          const inBlack = ring.r <= blackR + 0.5;
          const labelR = Math.max(ring.r - 6, 4);
          return (
            <text
              key={`lbl-${ring.score}`}
              x={cx}
              y={cy - labelR}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize={9}
              fontWeight={600}
              fill={inBlack ? '#f0ebe0' : '#333'}
              className="select-none"
            >
              {ring.score}
            </text>
          );
        })}

        {/* Inner-10 */}
        {target.innerTenMm != null && (
          <circle
            cx={cx}
            cy={cy}
            r={(target.innerTenMm / 2) * scale}
            fill="none"
            stroke="#c9a227"
            strokeWidth={1.2}
          />
        )}

        {/* Center cross */}
        <line x1={cx - 4} y1={cy} x2={cx + 4} y2={cy} stroke="#c9a227" strokeWidth={1} />
        <line x1={cx} y1={cy - 4} x2={cx} y2={cy + 4} stroke="#c9a227" strokeWidth={1} />

        {/* Shots */}
        {shots.map((s) => (
          <g key={s.id}>
            <circle
              cx={s.x}
              cy={s.y}
              r={3.2}
              fill={s.score >= 9 ? '#22c55e' : s.score >= 7 ? '#eab308' : s.score > 0 ? '#ef4444' : '#64748b'}
              stroke="#fff"
              strokeWidth={0.8}
            />
          </g>
        ))}
      </svg>

      {interactive && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge color="blue">{shots.length} phát</Badge>
            <span className="tabular-nums font-semibold">Tổng: {total}</span>
            {xCount > 0 && <span className="text-xs text-[var(--text-muted)]">X: {xCount}</span>}
            {shots.length > 0 && (
              <span className="text-xs text-[var(--text-muted)]">
                Gần nhất: {shots[shots.length - 1].score}
                {shots[shots.length - 1].innerTen ? 'X' : ''}
              </span>
            )}
          </div>
          <Button size="sm" variant="ghost" disabled={!shots.length} onClick={() => setShots([])}>
            Xóa phát
          </Button>
        </div>
      )}
    </div>
  );
}
