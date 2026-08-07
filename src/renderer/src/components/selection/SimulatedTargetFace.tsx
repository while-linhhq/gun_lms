// SVG face for ISSF-style simulated targets.
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  type SimulatedTargetDef,
  scoreShotOnTarget,
  pelletRadiusSvg,
  pelletCenterDistMmForDecimalScore,
  placeShotForDecimalScore,
  usesDecimalScoring,
} from '@shared/selection-scoring/simulated-targets';
import type { SimShotMark } from '@shared/selection-scoring/types';
import { cn } from '@/components/ui';
import { IssfAp10TargetLayers } from './IssfAp10TargetLayers';
import { IssfPp25TargetLayers } from './IssfPp25TargetLayers';
import { IssfRfp25TargetLayers } from './IssfRfp25TargetLayers';
import { IssfRifle50TargetLayers } from './IssfRifle50TargetLayers';
import { IssfRifle50V1TargetLayers } from './IssfRifle50V1TargetLayers';
import { IssfAirRifle10TargetLayers } from './IssfAirRifle10TargetLayers';
import {
  resolveTargetViewport,
  scoringFaceMm,
  TARGET_DISPLAY_SIZE,
  TARGET_PAD,
  TARGET_SCORING_SIZE,
  TARGET_VIEW,
} from './target-face-layout';

/** Góc đặt nhanh: Đông / Nam / Tây / Bắc (SVG: +y xuống). */
const CARDINAL_ANGLES: { key: string; label: string; angle: number }[] = [
  { key: 'N', label: 'Trên', angle: -Math.PI / 2 },
  { key: 'E', label: 'Phải', angle: 0 },
  { key: 'S', label: 'Dưới', angle: Math.PI / 2 },
  { key: 'W', label: 'Trái', angle: Math.PI },
];

function parseEntryScore(raw: string): number | null {
  const t = raw.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0 || n > 10.9) return null;
  return Math.round(n * 10) / 10;
}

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
  /** Co bia theo khung cha (modal fit) — không gây scroll. */
  fill?: boolean;
  /** Chặn chiều cao khi fill (px) — để modal fit không tràn ra ngoài. */
  maxHeight?: number;
  /** Chặn chiều rộng khi fill (px) — giữ bia vuông trong khung hẹp. */
  maxWidth?: number;
}

type DraftShot = { nx: number; ny: number; score: number; innerTen: boolean };

function rescoreShots(target: SimulatedTargetDef, shots: SimShotMark[]): SimShotMark[] {
  return shots.map((s) => {
    const { score, innerTen } = scoreShotOnTarget(target, s.nx, s.ny);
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

function ShotMark({
  x,
  y,
  holeR,
  score,
  label,
  holeLabelFs,
  decimalScoring,
  preview,
}: {
  x: number;
  y: number;
  holeR: number;
  score: number;
  label: number;
  holeLabelFs: number;
  decimalScoring: boolean;
  preview?: boolean;
}) {
  const style = shotHoleStyle(score);
  return (
    <g opacity={preview ? 0.88 : 1}>
      <circle
        cx={x}
        cy={y}
        r={holeR + 0.55}
        fill="none"
        stroke={style.stroke}
        strokeWidth={preview ? 1.1 : 0.5}
        strokeDasharray={preview ? '3 2' : undefined}
        opacity={0.55}
      />
      <circle
        cx={x}
        cy={y}
        r={holeR}
        fill={style.fill}
        fillOpacity={preview ? 0.55 : decimalScoring ? 0.82 : 1}
        stroke="#fafafa"
        strokeWidth={0.45}
      />
      {holeLabelFs > 0 && (
        <text
          x={x}
          y={y}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={holeLabelFs}
          fontWeight={700}
          fill="#fff"
          className="select-none pointer-events-none"
        >
          {label}
        </text>
      )}
    </g>
  );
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
  fill = false,
  maxHeight,
  maxWidth,
}: SimulatedTargetFaceProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  /** Fill: cạnh vuông thực tế của box (min chiều rộng/cao khung) — giữ box vuông,
   *  SVG không letterbox → mapping click chính xác. */
  const [fitSize, setFitSize] = useState<number | null>(null);
  useEffect(() => {
    if (!fill) { setFitSize(null); return; }
    const el = boxRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setFitSize(Math.round(Math.min(r.width, r.height)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fill]);
  const [draft, setDraft] = useState<DraftShot | null>(null);
  /** RIF / RIF(1) / AR: nhập điểm → vòng dẫn → chọn vị trí. */
  const [entryScoreRaw, setEntryScoreRaw] = useState('');
  const entryScore = parseEntryScore(entryScoreRaw);

  const canEdit = interactive && !readOnly && (!!onShotsChange || !!onShotPlaced);
  // AR/RIF: luôn phóng theo mặt chấm (không theo thẻ lớn) — đúng tỉ lệ vòng ↔ viên đạn.
  const viewport = resolveTargetViewport(
    target,
    TARGET_VIEW,
    TARGET_PAD,
    usesDecimalScoring(target),
  );
  const { cx, cy, faceRSvg, scale, normScale } = viewport;
  const innerTenR = target.innerTenMm != null && target.innerTenMm > 0 ? (target.innerTenMm / 2) * scale : 0;
  // AR & RIF: lỗ vẽ đúng tỉ lệ mm×scale.
  const holeR = pelletRadiusSvg(target, scale);
  const issfPrecision = target.kind === 'pp25';
  const issfAp10 = target.kind === 'ap10';
  const issfRfp = target.kind === 'rfp25';
  const issfRifle = target.kind === 'rifle50';
  const issfRifleV1 = target.kind === 'rifle50v1';
  const issfAr10 = target.kind === 'ar10';
  const decimalScoring = usesDecimalScoring(target);
  const scoreEntryEnabled = canEdit && decimalScoring;
  const scoreEntryActive = scoreEntryEnabled && entryScore != null;
  const displaySize = size ?? (canEdit
    ? (issfAr10 ? Math.round(TARGET_SCORING_SIZE * 1.22) : TARGET_SCORING_SIZE)
    : (issfAr10 ? Math.round(TARGET_DISPLAY_SIZE * 1.2) : TARGET_DISPLAY_SIZE));
  const atMax = maxShots > 0 && shots.length >= maxShots;

  const guideDistMm = useMemo(() => {
    if (!scoreEntryActive || entryScore == null) return null;
    return pelletCenterDistMmForDecimalScore(target, entryScore);
  }, [scoreEntryActive, entryScore, target]);

  const guideRSvg = useMemo(() => {
    if (guideDistMm == null) return null;
    const faceR = scoringFaceMm(target) / 2;
    return (guideDistMm / faceR / normScale) * faceRSvg;
  }, [guideDistMm, target, normScale, faceRSvg]);

  const committedSum = useMemo(
    () => shots.reduce((a, s) => a + scoreShotOnTarget(target, s.nx, s.ny).score, 0),
    [shots, target],
  );
  // Σ live: đã chốt + điểm phát đang kéo (góc dưới phải cập nhật theo chuột).
  const liveSum = committedSum + (draft?.score ?? 0);
  const liveCount = shots.length + (draft ? 1 : 0);
  const liveInnerTens =
    shots.filter((s) => scoreShotOnTarget(target, s.nx, s.ny).innerTen).length
    + (draft?.innerTen ? 1 : 0);

  const pushShots = (next: SimShotMark[]) => {
    onShotsChange?.(rescoreShots(target, next));
  };

  const clientToNorm = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = ((clientX - rect.left) / rect.width) * TARGET_VIEW;
    const y = ((clientY - rect.top) / rect.height) * TARGET_VIEW;
    return {
      nx: ((x - cx) / faceRSvg) * normScale,
      ny: ((y - cy) / faceRSvg) * normScale,
    };
  };

  const normToSvg = (nx: number, ny: number) => ({
    x: cx + (nx / normScale) * faceRSvg,
    y: cy + (ny / normScale) * faceRSvg,
  });

  const scoreAt = (nx: number, ny: number): DraftShot => {
    const { score, innerTen } = scoreShotOnTarget(target, nx, ny);
    return { nx, ny, score, innerTen };
  };

  const cancelDraft = () => {
    draggingRef.current = false;
    setDraft(null);
  };

  const commitDraft = (d: DraftShot) => {
    draggingRef.current = false;
    setDraft(null);
    if (onShotPlaced) {
      onShotPlaced(d.nx, d.ny);
      return;
    }
    if (!onShotsChange) return;
    pushShots([...shots, {
      id: `${Date.now()}-${shots.length}`,
      nx: d.nx,
      ny: d.ny,
      score: d.score,
      innerTen: d.innerTen,
    }]);
  };

  const placeByEntryScore = (angleRad: number) => {
    if (!scoreEntryActive || entryScore == null || atMax) return;
    const placed = placeShotForDecimalScore(target, entryScore, angleRad);
    if (!placed) return;
    commitDraft(placed);
  };

  useEffect(() => {
    if (!draft) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cancelDraft();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [draft]);

  // Đổi bia / hết slot → hủy draft + nhập điểm.
  useEffect(() => {
    cancelDraft();
    setEntryScoreRaw('');
  }, [target.id]);

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!canEdit || atMax || e.button !== 0) return;
    e.preventDefault();
    const pt = clientToNorm(e.clientX, e.clientY);
    if (!pt) return;

    // Chế độ nhập điểm: click → đặt trên vòng dẫn theo góc click.
    if (scoreEntryActive) {
      const angle = Math.atan2(pt.ny, pt.nx);
      placeByEntryScore(angle);
      return;
    }

    draggingRef.current = true;
    setDraft(scoreAt(pt.nx, pt.ny));
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current || scoreEntryActive) return;
    const pt = clientToNorm(e.clientX, e.clientY);
    if (!pt) return;
    setDraft(scoreAt(pt.nx, pt.ny));
  };

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current || scoreEntryActive) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    const pt = clientToNorm(e.clientX, e.clientY);
    const finalDraft = pt ? scoreAt(pt.nx, pt.ny) : draft;
    if (finalDraft) commitDraft(finalDraft);
    else cancelDraft();
  };

  const onPointerCancel = () => {
    cancelDraft();
  };

  const drawn = shots.map((s) => {
    const scored = scoreShotOnTarget(target, s.nx, s.ny);
    const pt = normToSvg(s.nx, s.ny);
    return { ...s, ...pt, score: scored.score, innerTen: scored.innerTen };
  });

  const draftSvg = draft ? normToSvg(draft.nx, draft.ny) : null;

  // Số thứ tự phát.
  const holeLabelFs = holeR >= 10 ? 9 : holeR >= 4.5 ? 7 : holeR >= 2 ? 5.5 : 5;

  return (
    <div className={cn(fill ? 'flex min-h-0 flex-1 flex-col gap-2 overflow-hidden' : 'space-y-3', className)}>
      {scoreEntryEnabled && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-1.5">
          <label className="text-xs font-medium text-[var(--text)]" htmlFor="rif-score-entry">
            Nhập điểm
          </label>
          <input
            id="rif-score-entry"
            type="text"
            inputMode="decimal"
            placeholder="vd. 9.3"
            value={entryScoreRaw}
            onChange={(e) => setEntryScoreRaw(e.target.value)}
            disabled={atMax}
            className="w-20 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-sm tabular-nums text-[var(--text)] outline-none focus:border-[var(--accent)]"
          />
          {entryScore != null ? (
            <span className="text-xs text-amber-600 dark:text-amber-400">
              Vòng {entryScore.toFixed(1)} · chọn vị trí
            </span>
          ) : entryScoreRaw.trim() ? (
            <span className="text-xs text-red-500">0.0–10.9</span>
          ) : (
            <span className="text-xs text-[var(--text-faint)]">
              Hiện vòng dẫn trên bia
            </span>
          )}
          <div className="ml-auto flex flex-wrap gap-1">
            {CARDINAL_ANGLES.map((c) => (
              <button
                key={c.key}
                type="button"
                disabled={!scoreEntryActive || atMax}
                title={c.label}
                onClick={() => placeByEntryScore(c.angle)}
                className="rounded-md border border-[var(--border)] px-2.5 py-1 text-xs font-medium text-[var(--text-muted)] transition hover:bg-[var(--bg)] disabled:opacity-40"
              >
                {c.label}
              </button>
            ))}
            {entryScoreRaw && (
              <button
                type="button"
                className="rounded-md border border-[var(--border)] px-2 py-1 text-xs text-[var(--text-faint)] hover:bg-[var(--bg)]"
                onClick={() => setEntryScoreRaw('')}
              >
                Tắt
              </button>
            )}
          </div>
        </div>
      )}

      <div
        className={cn(
          'overflow-hidden rounded-xl border border-zinc-700/80 bg-zinc-900 shadow-lg',
          fill && 'flex min-h-0 flex-1 flex-col',
        )}
      >
        <div
          ref={boxRef}
          className={cn(
            fill && 'flex min-h-0 flex-1 items-center justify-center overflow-hidden',
          )}
        >
          <svg
            ref={svgRef}
            viewBox={`0 0 ${TARGET_VIEW} ${TARGET_VIEW}`}
            width={fill ? TARGET_VIEW : displaySize}
            height={fill ? TARGET_VIEW : displaySize}
            style={
              fill
                ? fitSize
                  ? { width: fitSize, height: fitSize, maxWidth: maxWidth ?? '100%', maxHeight: maxHeight ?? '100%', touchAction: 'none' }
                  : { width: '100%', height: '100%', maxWidth: maxWidth ?? '100%', maxHeight: maxHeight ?? '100%', touchAction: 'none' }
                : { width: '100%', height: 'auto', maxWidth: displaySize, touchAction: 'none' }
            }
            className={cn(
              'mx-auto block select-none',
              canEdit && !atMax && 'cursor-crosshair',
              draft && 'cursor-grabbing',
              scoreEntryActive && 'cursor-pointer',
            )}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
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
          ) : issfRifleV1 ? (
            <IssfRifle50V1TargetLayers
              viewport={viewport}
              viewSize={TARGET_VIEW}
              innerTenR={innerTenR}
            />
          ) : issfAr10 ? (
            <IssfAirRifle10TargetLayers
              viewport={viewport}
              viewSize={TARGET_VIEW}
            />
          ) : (
            <IssfPp25TargetLayers
              viewport={viewport}
              viewSize={TARGET_VIEW}
              innerTenR={innerTenR}
            />
          )}

          {guideRSvg != null && entryScore != null && (
            <g className="pointer-events-none">
              <circle
                cx={cx}
                cy={cy}
                r={guideRSvg}
                fill="none"
                stroke="#f59e0b"
                strokeWidth={1.6}
                strokeDasharray="5 4"
                opacity={0.95}
              />
              <circle
                cx={cx}
                cy={cy}
                r={guideRSvg}
                fill="none"
                stroke="#fbbf24"
                strokeWidth={0.6}
                opacity={0.45}
              />
              {CARDINAL_ANGLES.map((c) => {
                const mx = cx + Math.cos(c.angle) * guideRSvg;
                const my = cy + Math.sin(c.angle) * guideRSvg;
                return (
                  <g key={c.key}>
                    <circle
                      cx={mx}
                      cy={my}
                      r={holeR * 0.55}
                      fill="#f59e0b"
                      fillOpacity={0.35}
                      stroke="#fbbf24"
                      strokeWidth={0.8}
                    />
                    <text
                      x={mx}
                      y={my - holeR * 0.9 - 4}
                      textAnchor="middle"
                      fontSize={9}
                      fontWeight={700}
                      fill="#fbbf24"
                    >
                      {entryScore.toFixed(1)}
                    </text>
                  </g>
                );
              })}
            </g>
          )}

          {drawn.map((s, i) => (
            <ShotMark
              key={s.id}
              x={s.x}
              y={s.y}
              holeR={holeR}
              score={s.score}
              label={i + 1}
              holeLabelFs={holeLabelFs}
              decimalScoring={decimalScoring}
            />
          ))}

          {draft && draftSvg && (
            <ShotMark
              x={draftSvg.x}
              y={draftSvg.y}
              holeR={holeR}
              score={draft.score}
              label={shots.length + 1}
              holeLabelFs={holeLabelFs}
              decimalScoring={decimalScoring}
              preview
            />
          )}
        </svg>
        </div>

        <div className="flex shrink-0 items-center justify-between border-t border-zinc-700/60 bg-zinc-900/90 px-3 py-1.5 text-[11px] text-zinc-400">
          <span className="font-medium tracking-wide text-zinc-300">
            {target.code}
            <span className="ml-1.5 font-normal text-zinc-500">ISSF {target.issfSection}</span>
            {draft ? (
              <span className="ml-2 font-normal text-amber-400/90">
                đang kéo · {decimalScoring ? draft.score.toFixed(1) : draft.score}
              </span>
            ) : scoreEntryActive && entryScore != null ? (
              <span className="ml-2 font-normal text-amber-400/90">
                nhập {entryScore.toFixed(1)} · click / chọn hướng
              </span>
            ) : null}
          </span>
          <span className={cn('tabular-nums', draft && 'text-amber-300')}>
            {liveCount} phát · Σ {decimalScoring ? liveSum.toFixed(1) : liveSum}
            {liveInnerTens > 0 ? ` · X ${liveInnerTens}` : ''}
          </span>
        </div>
      </div>

      {canEdit && (
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 text-xs">
          <button
            type="button"
            className="rounded-md border border-[var(--border)] px-3 py-1.5 text-[var(--text-muted)] transition hover:bg-[var(--bg-subtle)] disabled:opacity-40"
            disabled={!shots.length || !!draft}
            onClick={() => pushShots(shots.slice(0, -1))}
          >
            Xóa phát cuối
          </button>
          <button
            type="button"
            className="rounded-md border border-[var(--border)] px-3 py-1.5 text-[var(--text-muted)] transition hover:bg-[var(--bg-subtle)] disabled:opacity-40"
            disabled={!shots.length || !!draft}
            onClick={() => pushShots([])}
          >
            Xóa hết
          </button>
          {maxShots > 0 && (
            <span className="tabular-nums text-[var(--text-faint)]">
              {shots.length}/{maxShots}
            </span>
          )}
          <span className="text-[var(--text-faint)]">
            {scoreEntryActive
              ? 'Click trên vòng dẫn hoặc chọn hướng · Esc hủy kéo'
              : 'Giữ chuột kéo để chỉnh · Esc hủy'}
          </span>
        </div>
      )}
    </div>
  );
}
