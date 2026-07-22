// SVG face for ISSF-style simulated targets + optional click-to-mark shots.
// Uses absolute mm scale on a shared paper so AP10 vs PP25 look different sizes.
import { useMemo, useRef, useState, type MouseEvent } from 'react';
import {
  type SimulatedTargetDef,
  targetFaceMm,
  scoreHitMm,
} from '@shared/selection-scoring/simulated-targets';
import { Badge, Button, cn } from '@/components/ui';

/** Shared paper (mm) — larger than any face so absolute sizes stay comparable. */
const PAPER_MM = 540;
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
  // Absolute scale: 1 mm → same SVG units on every target
  const mm = VIEW / PAPER_MM;
  const blackR = (target.blackOuterMm / 2) * mm;
  const faceR = (faceMm / 2) * mm;

  const rings = useMemo(() => {
    // outer → inner for stroke layering
    return target.ringOuterMm
      .map((d, i) => ({ score: 10 - i, r: (d / 2) * mm, d }))
      .filter((r) => r.score >= target.scoreMin)
      .sort((a, b) => b.r - a.r);
  }, [target, mm]);

  const svgToMmDist = (svgX: number, svgY: number) => {
    const px = Math.hypot(svgX - cx, svgY - cy);
    return px / mm;
  };

  const onSvgClick = (e: MouseEvent<SVGSVGElement>) => {
    if (!interactive) return;
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * VIEW;
    const y = ((e.clientY - rect.top) / rect.height) * VIEW;
    const dist = svgToMmDist(x, y);
    const { score, innerTen } = scoreHitMm(target, dist);
    setShots((prev) => [
      ...prev,
      { id: `${Date.now()}-${prev.length}`, x, y, score, innerTen },
    ]);
  };

  const total = shots.reduce((s, sh) => s + sh.score, 0);
  const xCount = shots.filter((s) => s.innerTen).length;

  // Scale bar: 50 mm
  const barMm = 50;
  const barLen = barMm * mm;
  const barY = VIEW - 18;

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
        <rect x={0} y={0} width={VIEW} height={VIEW} fill="#f3efe4" />

        {/* Soft outer paper circle for face bound */}
        <circle
          cx={cx}
          cy={cy}
          r={faceR + 2}
          fill="#faf8f2"
          stroke="#d4cfc0"
          strokeWidth={1}
        />

        {/* Solid black aiming mark (ISSF) */}
        <circle cx={cx} cy={cy} r={blackR} fill="#141414" />

        {/* Scoring rings: white lines on black, dark lines on white paper */}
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
              strokeWidth={onBlack ? 1 : 1.1}
            />
          );
        })}

        {/* Score labels along top radius — only every other on dense faces if needed */}
        {rings.map((ring) => {
          const onBlack = ring.r <= blackR + 0.3;
          // Place label midway in the band (between this ring and next smaller)
          const next = rings.find((r) => r.score === ring.score - 1);
          const innerR = next ? next.r : 0;
          const labelR = (ring.r + innerR) / 2;
          if (labelR < 8) return null;
          return (
            <text
              key={`lbl-${ring.score}`}
              x={cx}
              y={cy - labelR}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize={ring.score >= 8 ? 10 : 9}
              fontWeight={700}
              fill={onBlack ? '#f5f0e6' : '#222'}
              className="select-none"
            >
              {ring.score}
            </text>
          );
        })}

        {/* Inner-10 (X) */}
        {target.innerTenMm != null && (
          <circle
            cx={cx}
            cy={cy}
            r={(target.innerTenMm / 2) * mm}
            fill="none"
            stroke="#d4a017"
            strokeWidth={1.4}
          />
        )}

        {/* Center cross */}
        <line x1={cx - 5} y1={cy} x2={cx + 5} y2={cy} stroke="#d4a017" strokeWidth={1.2} />
        <line x1={cx} y1={cy - 5} x2={cx} y2={cy + 5} stroke="#d4a017" strokeWidth={1.2} />

        {/* Shots */}
        {shots.map((s) => (
          <circle
            key={s.id}
            cx={s.x}
            cy={s.y}
            r={3.4}
            fill={s.score >= 9 ? '#22c55e' : s.score >= 7 ? '#eab308' : s.score > 0 ? '#ef4444' : '#64748b'}
            stroke="#fff"
            strokeWidth={0.9}
          />
        ))}

        {/* Absolute scale bar */}
        <line
          x1={16}
          y1={barY}
          x2={16 + barLen}
          y2={barY}
          stroke="#444"
          strokeWidth={2}
        />
        <line x1={16} y1={barY - 4} x2={16} y2={barY + 4} stroke="#444" strokeWidth={1.5} />
        <line
          x1={16 + barLen}
          y1={barY - 4}
          x2={16 + barLen}
          y2={barY + 4}
          stroke="#444"
          strokeWidth={1.5}
        />
        <text x={16 + barLen / 2} y={barY - 7} textAnchor="middle" fontSize={9} fill="#444">
          {barMm} mm
        </text>

        {/* Face diameter caption */}
        <text x={VIEW - 12} y={barY + 2} textAnchor="end" fontSize={9} fill="#666">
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
