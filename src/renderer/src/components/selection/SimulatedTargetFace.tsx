// SVG face for ISSF-style simulated targets + optional click-to-mark shots.
// Fit face to frame (zoom OK); keep correct ring / black ratios per target.
import { useMemo, useRef, useState, type MouseEvent } from 'react';
import {
  type SimulatedTargetDef,
  targetFaceMm,
  scoreHitMm,
} from '@shared/selection-scoring/simulated-targets';
import { Badge, Button, cn } from '@/components/ui';

const VIEW = 320;
/** Padding so outermost ring isn't clipped. */
const PAD = 18;

export interface SimShot {
  id: string;
  x: number;
  y: number;
  score: number;
  innerTen: boolean;
}

interface SimulatedTargetFaceProps {
  target: SimulatedTargetDef;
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
  // Fit outermost ring to frame — zoom per target; ratios stay ISSF-correct
  const scale = (VIEW - PAD * 2) / faceMm; // svg units per mm
  const blackR = (target.blackOuterMm / 2) * scale;
  const faceR = (faceMm / 2) * scale;

  const rings = useMemo(() => {
    return target.ringOuterMm
      .map((d, i) => ({ score: 10 - i, r: (d / 2) * scale }))
      .filter((r) => r.score >= target.scoreMin)
      .sort((a, b) => b.r - a.r);
  }, [target, scale]);

  const onSvgClick = (e: MouseEvent<SVGSVGElement>) => {
    if (!interactive) return;
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * VIEW;
    const y = ((e.clientY - rect.top) / rect.height) * VIEW;
    const distMm = Math.hypot(x - cx, y - cy) / scale;
    const { score, innerTen } = scoreHitMm(target, distMm);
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
        <rect x={0} y={0} width={VIEW} height={VIEW} fill="#f3efe4" />

        {/* Paper disc under face */}
        <circle cx={cx} cy={cy} r={faceR + 3} fill="#faf8f2" stroke="#d4cfc0" strokeWidth={1} />

        {/* Solid black aiming mark */}
        <circle cx={cx} cy={cy} r={blackR} fill="#141414" />

        {rings.map((ring) => {
          const onBlack = ring.r <= blackR + 0.3;
          return (
            <circle
              key={ring.score}
              cx={cx}
              cy={cy}
              r={ring.r}
              fill="none"
              stroke={onBlack ? '#f0ebe0' : '#1a1a1a'}
              strokeWidth={onBlack ? 1.1 : 1.2}
            />
          );
        })}

        {rings.map((ring) => {
          const onBlack = ring.r <= blackR + 0.3;
          const next = rings.find((r) => r.score === ring.score - 1);
          const innerR = next ? next.r : 0;
          const labelR = (ring.r + innerR) / 2;
          if (labelR < 10) return null;
          return (
            <text
              key={`lbl-${ring.score}`}
              x={cx}
              y={cy - labelR}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize={ring.score >= 8 ? 11 : 10}
              fontWeight={700}
              fill={onBlack ? '#f5f0e6' : '#222'}
              className="select-none"
            >
              {ring.score}
            </text>
          );
        })}

        {target.innerTenMm != null && (
          <circle
            cx={cx}
            cy={cy}
            r={(target.innerTenMm / 2) * scale}
            fill="none"
            stroke="#d4a017"
            strokeWidth={1.5}
          />
        )}

        <line x1={cx - 6} y1={cy} x2={cx + 6} y2={cy} stroke="#d4a017" strokeWidth={1.3} />
        <line x1={cx} y1={cy - 6} x2={cx} y2={cy + 6} stroke="#d4a017" strokeWidth={1.3} />

        {shots.map((s) => (
          <circle
            key={s.id}
            cx={s.x}
            cy={s.y}
            r={3.6}
            fill={s.score >= 9 ? '#22c55e' : s.score >= 7 ? '#eab308' : s.score > 0 ? '#ef4444' : '#64748b'}
            stroke="#fff"
            strokeWidth={0.9}
          />
        ))}

        <text x={12} y={VIEW - 12} fontSize={10} fontWeight={600} fill="#555">
          {target.code}
        </text>
        <text x={VIEW - 12} y={VIEW - 12} textAnchor="end" fontSize={9} fill="#666">
          Ø {faceMm.toFixed(0)} mm · đen {target.blackOuterMm} mm
        </text>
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
