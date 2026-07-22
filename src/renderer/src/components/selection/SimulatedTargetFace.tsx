// SVG face for ISSF-style simulated targets.
// Fit face to frame; keep ring/black ratios. Controlled shots for scoring forms.
import { useMemo, useRef, type MouseEvent } from 'react';
import {
  type SimulatedTargetDef,
  targetFaceMm,
  scoreFromNorm,
} from '@shared/selection-scoring/simulated-targets';
import type { SimShotMark } from '@shared/selection-scoring/types';
import { cn } from '@/components/ui';

const VIEW = 320;
const PAD = 18;

interface SimulatedTargetFaceProps {
  target: SimulatedTargetDef;
  /** Controlled shots (normalized). */
  shots?: SimShotMark[];
  onShotsChange?: (shots: SimShotMark[]) => void;
  /** Allow placing/removing shots. */
  interactive?: boolean;
  readOnly?: boolean;
  className?: string;
  size?: number;
  /** Max shots (0 = unlimited). */
  maxShots?: number;
}

export function SimulatedTargetFace({
  target,
  shots = [],
  onShotsChange,
  interactive = false,
  readOnly = false,
  className,
  size = VIEW,
  maxShots = 0,
}: SimulatedTargetFaceProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const faceMm = targetFaceMm(target);
  const cx = VIEW / 2;
  const cy = VIEW / 2;
  const faceRSvg = (VIEW - PAD * 2) / 2;
  const scale = (VIEW - PAD * 2) / faceMm; // svg units per mm
  const blackR = (target.blackOuterMm / 2) * scale;
  const faceR = faceRSvg;

  const rings = useMemo(() => {
    return target.ringOuterMm
      .map((d, i) => ({ score: 10 - i, r: (d / 2) * scale }))
      .filter((r) => r.score >= target.scoreMin)
      .sort((a, b) => b.r - a.r);
  }, [target, scale]);

  const canEdit = interactive && !readOnly && !!onShotsChange;

  const onSvgClick = (e: MouseEvent<SVGSVGElement>) => {
    if (!canEdit) return;
    if (maxShots > 0 && shots.length >= maxShots) return;
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * VIEW;
    const y = ((e.clientY - rect.top) / rect.height) * VIEW;
    const nx = (x - cx) / faceRSvg;
    const ny = (y - cy) / faceRSvg;
    const { score, innerTen } = scoreFromNorm(target, nx, ny);
    const next: SimShotMark = {
      id: `${Date.now()}-${shots.length}`,
      nx,
      ny,
      score,
      innerTen,
    };
    onShotsChange!([...shots, next]);
  };

  const removeLast = () => {
    if (!canEdit || !shots.length) return;
    onShotsChange!(shots.slice(0, -1));
  };

  const clearAll = () => {
    if (!canEdit) return;
    onShotsChange!([]);
  };

  // Convert norm shots → svg for render
  const drawn = shots.map((s) => ({
    ...s,
    x: cx + s.nx * faceRSvg,
    y: cy + s.ny * faceRSvg,
  }));

  return (
    <div className={cn('space-y-2', className)}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VIEW} ${VIEW}`}
        width={size}
        height={size}
        className={cn(
          'mx-auto block rounded-lg border border-[var(--border)] bg-[#f4f1e8] shadow-inner',
          canEdit && 'cursor-crosshair',
        )}
        onClick={onSvgClick}
        role={canEdit ? 'img' : 'presentation'}
        aria-label={target.nameVi}
      >
        <rect x={0} y={0} width={VIEW} height={VIEW} fill="#f3efe4" />
        <circle cx={cx} cy={cy} r={faceR + 3} fill="#faf8f2" stroke="#d4cfc0" strokeWidth={1} />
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

        {drawn.map((s) => (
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
          {shots.length} phát · Σ {shots.reduce((a, s) => a + s.score, 0)}
        </text>
      </svg>

      {canEdit && (
        <div className="flex justify-center gap-2 text-xs">
          <button
            type="button"
            className="rounded border border-[var(--border)] px-2 py-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] disabled:opacity-40"
            disabled={!shots.length}
            onClick={removeLast}
          >
            Xóa phát cuối
          </button>
          <button
            type="button"
            className="rounded border border-[var(--border)] px-2 py-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] disabled:opacity-40"
            disabled={!shots.length}
            onClick={clearAll}
          >
            Xóa hết
          </button>
          {maxShots > 0 && (
            <span className="self-center text-[var(--text-faint)]">
              {shots.length}/{maxShots}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
