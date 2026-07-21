// Interactive target image viewer — pan, zoom, rotate, crop.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  Crop, Maximize2, RotateCcw, RotateCw, ZoomIn, ZoomOut,
} from 'lucide-react';
import { Button, Modal, cn } from '@/components/ui';
import { cropImageDataUrl, imageDisplaySrc, loadImageFromSrc, rotateImageDataUrl } from '@/lib/image';

interface NormCrop {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ImgLayout {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface TargetImageViewerProps {
  open: boolean;
  onClose: () => void;
  originalSrc: string;
  cropSrc?: string | null;
  onSaveReplace: (dataUrl: string) => void;
  onSaveCropExtra?: (dataUrl: string) => void;
  onClearCrop?: () => void;
  onRotate?: (dataUrl: string) => void;
}

const MIN_SCALE = 0.2;
const MAX_SCALE = 8;
const MIN_CROP = 0.05;

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function computeContainedLayout(containerW: number, containerH: number, imgW: number, imgH: number): ImgLayout {
  if (!containerW || !containerH || !imgW || !imgH) {
    return { x: 0, y: 0, w: containerW, h: containerH };
  }
  const scale = Math.min(containerW / imgW, containerH / imgH);
  const w = imgW * scale;
  const h = imgH * scale;
  return { x: (containerW - w) / 2, y: (containerH - h) / 2, w, h };
}

export function TargetImageViewer({
  open,
  onClose,
  originalSrc,
  cropSrc,
  onSaveReplace,
  onSaveCropExtra,
  onClearCrop,
  onRotate,
}: TargetImageViewerProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [mode, setMode] = useState<'view' | 'crop'>('view');
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [imgSize, setImgSize] = useState({ w: 0, h: 0 });
  const [imgLayout, setImgLayout] = useState<ImgLayout>({ x: 0, y: 0, w: 0, h: 0 });
  const [showingCrop, setShowingCrop] = useState(false);
  const [cropNorm, setCropNorm] = useState<NormCrop>({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
  const [busy, setBusy] = useState(false);
  const [saveMenuOpen, setSaveMenuOpen] = useState(false);
  const dragRef = useRef<{
    kind: 'pan' | 'move' | 'resize';
    startX: number;
    startY: number;
    base: NormCrop | { x: number; y: number };
  } | null>(null);

  const displaySrc = imageDisplaySrc(showingCrop && cropSrc ? cropSrc : originalSrc) ?? originalSrc;

  const resetView = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const measureLayout = useCallback(() => {
    const vp = viewportRef.current;
    const img = imgRef.current;
    if (!vp) return;
    const vpRect = vp.getBoundingClientRect();
    const naturalW = img?.naturalWidth || imgSize.w;
    const naturalH = img?.naturalHeight || imgSize.h;
    setImgLayout(computeContainedLayout(vpRect.width, vpRect.height, naturalW, naturalH));
  }, [imgSize.w, imgSize.h]);

  useEffect(() => {
    if (!open) return;
    setMode('view');
    setShowingCrop(false);
    setSaveMenuOpen(false);
    resetView();
    setCropNorm({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
    void loadImageFromSrc(originalSrc).then((img) => {
      setImgSize({ w: img.width, h: img.height });
    }).catch(() => setImgSize({ w: 0, h: 0 }));
  }, [open, originalSrc, resetView]);

  useLayoutEffect(() => {
    if (!open) return;
    measureLayout();
    const vp = viewportRef.current;
    if (!vp) return;
    const ro = new ResizeObserver(() => measureLayout());
    ro.observe(vp);
    return () => ro.disconnect();
  }, [open, mode, imgSize, measureLayout]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const endDrag = useCallback(() => {
    dragRef.current = null;
  }, []);

  useEffect(() => {
    if (!open) return;

    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;

      if (d.kind === 'pan') {
        const base = d.base as { x: number; y: number };
        setOffset({
          x: base.x + (e.clientX - d.startX),
          y: base.y + (e.clientY - d.startY),
        });
        return;
      }

      const layout = imgLayout;
      if (!layout.w || !layout.h) return;
      const ndx = (e.clientX - d.startX) / layout.w;
      const ndy = (e.clientY - d.startY) / layout.h;
      const base = d.base as NormCrop;

      if (d.kind === 'move') {
        setCropNorm({
          ...base,
          x: clamp(base.x + ndx, 0, 1 - base.w),
          y: clamp(base.y + ndy, 0, 1 - base.h),
        });
      } else {
        setCropNorm({
          ...base,
          w: clamp(base.w + ndx, MIN_CROP, 1 - base.x),
          h: clamp(base.h + ndy, MIN_CROP, 1 - base.y),
        });
      }
    };

    const onUp = () => endDrag();

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [open, imgLayout, endDrag]);

  const onWheel = (e: React.WheelEvent) => {
    if (mode !== 'view') return;
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.9 : 1.1;
    setScale((s) => clamp(s * factor, MIN_SCALE, MAX_SCALE));
  };

  const startPan = (e: React.PointerEvent) => {
    if (mode !== 'view') return;
    e.preventDefault();
    dragRef.current = { kind: 'pan', startX: e.clientX, startY: e.clientY, base: { ...offset } };
  };

  const startCropDrag = (e: React.PointerEvent, kind: 'move' | 'resize') => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = { kind, startX: e.clientX, startY: e.clientY, base: { ...cropNorm } };
  };

  const applyCrop = async (replace: boolean) => {
    if (!imgSize.w || !imgSize.h) return;
    setBusy(true);
    setSaveMenuOpen(false);
    try {
      const cropped = await cropImageDataUrl(originalSrc, {
        x: cropNorm.x * imgSize.w,
        y: cropNorm.y * imgSize.h,
        width: cropNorm.w * imgSize.w,
        height: cropNorm.h * imgSize.h,
      });
      if (replace) onSaveReplace(cropped);
      else onSaveCropExtra?.(cropped);
      setMode('view');
      resetView();
    } finally {
      setBusy(false);
    }
  };

  const rotate = async (deg: 90 | -90) => {
    setBusy(true);
    try {
      const next = await rotateImageDataUrl(originalSrc, deg);
      onRotate?.(next);
      const img = await loadImageFromSrc(next);
      setImgSize({ w: img.width, h: img.height });
      resetView();
    } finally {
      setBusy(false);
    }
  };

  const cropScreen = {
    left: imgLayout.x + cropNorm.x * imgLayout.w,
    top: imgLayout.y + cropNorm.y * imgLayout.h,
    width: cropNorm.w * imgLayout.w,
    height: cropNorm.h * imgLayout.h,
  };

  if (!open) return null;

  return (
    <Modal open onClose={onClose} title="Ảnh bia — xem & chỉnh" xl>
      <div className="space-y-3 px-1 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-1">
            <ToolBtn
              active={mode === 'view'}
              onClick={() => { setMode('view'); setSaveMenuOpen(false); }}
              title="Xem (kéo di chuyển, lăn chuột zoom)"
            >
              Xem
            </ToolBtn>
            <ToolBtn
              active={mode === 'crop'}
              onClick={() => { setMode('crop'); resetView(); setSaveMenuOpen(false); measureLayout(); }}
              title="Cắt vùng bia"
            >
              <Crop size={14} /> Cắt
            </ToolBtn>
          </div>

          {mode === 'view' && (
            <div className="flex flex-wrap gap-1">
              <IconBtn title="Zoom in" onClick={() => setScale((s) => clamp(s * 1.2, MIN_SCALE, MAX_SCALE))}>
                <ZoomIn size={16} />
              </IconBtn>
              <IconBtn title="Zoom out" onClick={() => setScale((s) => clamp(s / 1.2, MIN_SCALE, MAX_SCALE))}>
                <ZoomOut size={16} />
              </IconBtn>
              <IconBtn title="Vừa khung" onClick={resetView}>
                <Maximize2 size={16} />
              </IconBtn>
              <IconBtn title="Xoay trái" disabled={busy} onClick={() => void rotate(-90)}>
                <RotateCcw size={16} />
              </IconBtn>
              <IconBtn title="Xoay phải" disabled={busy} onClick={() => void rotate(90)}>
                <RotateCw size={16} />
              </IconBtn>
            </div>
          )}

          {cropSrc && (
            <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => setShowingCrop((v) => !v)}>
              {showingCrop ? 'Xem ảnh gốc' : 'Xem bản cắt'}
            </Button>
          )}

          {mode === 'crop' && (
            <div className="relative ml-auto flex gap-2">
              <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => setMode('view')}>Hủy cắt</Button>
              <Button className="px-2 py-1 text-xs" disabled={busy} onClick={() => setSaveMenuOpen((v) => !v)}>
                Lưu vùng cắt
              </Button>
              {saveMenuOpen && (
                <div className="absolute right-0 top-full z-10 mt-1 min-w-[220px] rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1 shadow-lg">
                  <button
                    type="button"
                    className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-[var(--bg-subtle)]"
                    onClick={() => void applyCrop(true)}
                  >
                    Thay ảnh gốc
                  </button>
                  {onSaveCropExtra && (
                    <button
                      type="button"
                      className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-[var(--bg-subtle)]"
                      onClick={() => void applyCrop(false)}
                    >
                      Lưu thêm (giữ ảnh gốc)
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {cropSrc && onClearCrop && mode === 'view' && (
            <Button variant="ghost" className="ml-auto px-2 py-1 text-xs text-[var(--ring-red)]" onClick={onClearCrop}>
              Xóa bản cắt
            </Button>
          )}
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          {mode === 'view'
            ? 'Kéo để di chuyển · Lăn chuột zoom · Double-click reset'
            : 'Kéo khung vàng để di chuyển · Kéo góc dưới-phải để đổi kích thước'}
        </p>

        <div
          ref={viewportRef}
          className={cn(
            'relative h-[min(62vh,520px)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--navy)]/90',
            mode === 'view' ? 'cursor-grab active:cursor-grabbing' : '',
          )}
          onWheel={onWheel}
          onPointerDown={startPan}
          onDoubleClick={mode === 'view' ? resetView : undefined}
        >
          {mode === 'view' ? (
            <div
              className="flex h-full w-full items-center justify-center"
              style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})` }}
            >
              <img
                src={displaySrc}
                alt="Ảnh bia"
                className="max-h-full max-w-full select-none object-contain"
                draggable={false}
              />
            </div>
          ) : (
            <>
              <img
                ref={imgRef}
                src={imageDisplaySrc(originalSrc) ?? originalSrc}
                alt="Ảnh bia"
                className="pointer-events-none h-full w-full select-none object-contain"
                draggable={false}
                onLoad={measureLayout}
              />
              {/* Dim outside crop — không chặn pointer */}
              <div className="pointer-events-none absolute inset-0 bg-black/45" />
              <div
                className="absolute touch-none border-2 border-[var(--gold)] bg-transparent"
                style={{
                  left: cropScreen.left,
                  top: cropScreen.top,
                  width: cropScreen.width,
                  height: cropScreen.height,
                  boxShadow: '0 0 0 9999px rgba(0,0,0,0.35)',
                }}
                onPointerDown={(e) => startCropDrag(e, 'move')}
              >
                <div
                  className="absolute -bottom-2 -right-2 h-5 w-5 cursor-se-resize rounded-sm border-2 border-white bg-[var(--gold)]"
                  onPointerDown={(e) => startCropDrag(e, 'resize')}
                />
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

function ToolBtn({
  active, onClick, title, children,
}: { active?: boolean; onClick: () => void; title?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={cn(
        'flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold transition',
        active ? 'bg-[var(--bg)] text-[var(--text)] shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text)]',
      )}
    >
      {children}
    </button>
  );
}

function IconBtn({
  onClick, title, disabled, children,
}: { onClick: () => void; title: string; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className="rounded-md border border-[var(--border)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text)] disabled:opacity-50"
    >
      {children}
    </button>
  );
}
