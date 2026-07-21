// Target image cell — upload + interactive viewer (pan/zoom/crop).
import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Layers, X, ZoomIn } from 'lucide-react';
import { fileToResultPhotoDataUrl, imageDisplaySrc, persistResultPhoto } from '@/lib/image';
import { TargetImageViewer } from '@/components/selection/TargetImageViewer';
import { cn } from '@/components/ui';

interface TargetImageCellProps {
  value: string | null;
  cropValue?: string | null;
  onChange: (value: string | null) => void;
  onCropChange?: (value: string | null) => void;
  /** Called after image is stored (upload/crop/rotate/clear) — use for auto-save. */
  onImageSaved?: () => void;
  label?: string;
  compact?: boolean;
  /** Minimal inline button for score-sheet table cells. */
  cell?: boolean;
}

function DualImagePreview({
  anchorRef,
  open,
  pinned,
  originalSrc,
  cropSrc,
  onClose,
  onOpenViewer,
  onMouseEnter,
  onMouseLeave,
}: {
  anchorRef: RefObject<HTMLElement | null>;
  open: boolean;
  pinned: boolean;
  originalSrc: string;
  cropSrc: string;
  onClose: () => void;
  onOpenViewer: () => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<{ top: number; left: number; placement: 'above' | 'below' }>({
    top: 0,
    left: 0,
    placement: 'above',
  });

  useEffect(() => {
    if (!open || !anchorRef.current) return;

    const update = () => {
      const r = anchorRef.current!.getBoundingClientRect();
      const popH = 220;
      const spaceAbove = r.top;
      const placement = spaceAbove >= popH + 12 ? 'above' : 'below';
      setStyle({
        left: r.left + r.width / 2,
        top: placement === 'above' ? r.top - 8 : r.bottom + 8,
        placement,
      });
    };

    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [open, anchorRef]);

  useEffect(() => {
    if (!open || !pinned) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (anchorRef.current?.contains(t) || popoverRef.current?.contains(t)) return;
      onClose();
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open, pinned, anchorRef, onClose]);

  if (!open) return null;

  const orig = imageDisplaySrc(originalSrc);
  const crop = imageDisplaySrc(cropSrc);

  return createPortal(
    <div
      ref={popoverRef}
      className={cn(
        'fixed z-[180] w-[min(92vw,340px)] -translate-x-1/2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-[var(--shadow-lg)]',
        style.placement === 'above' ? '-translate-y-full' : 'translate-y-0',
      )}
      style={{ top: style.top, left: style.left }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 px-0.5">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Gốc · Cắt
        </span>
        <button
          type="button"
          className="text-[10px] font-medium text-[var(--accent)] hover:underline"
          onClick={onOpenViewer}
        >
          Xem & chỉnh
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <PreviewPane label="Gốc" src={orig} onClick={onOpenViewer} />
        <PreviewPane label="Cắt" src={crop} onClick={onOpenViewer} />
      </div>
      {pinned && (
        <p className="mt-1.5 text-center text-[10px] text-[var(--text-faint)]">Click ngoài để đóng</p>
      )}
    </div>,
    document.body,
  );
}

function PreviewPane({
  label, src, onClick,
}: { label: string; src: string | null; onClick: () => void }) {
  return (
    <button
      type="button"
      className="group overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] text-left transition hover:border-[var(--accent)]"
      onClick={onClick}
    >
      <div className="border-b border-[var(--border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
        {label}
      </div>
      <div className="flex aspect-[4/3] items-center justify-center p-1">
        {src ? (
          <img src={src} alt={label} className="max-h-full max-w-full object-contain" />
        ) : (
          <span className="text-[10px] text-[var(--text-faint)]">—</span>
        )}
      </div>
    </button>
  );
}

export function TargetImageCell({
  value,
  cropValue = null,
  onChange,
  onCropChange,
  onImageSaved,
  label,
  compact,
  cell,
}: TargetImageCellProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [dualOpen, setDualOpen] = useState(false);
  const [dualPinned, setDualPinned] = useState(false);
  const leaveTimerRef = useRef<number | null>(null);

  const cancelLeaveTimer = () => {
    if (leaveTimerRef.current != null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  };

  const scheduleCloseDual = () => {
    cancelLeaveTimer();
    if (dualPinned) return;
    leaveTimerRef.current = window.setTimeout(() => setDualOpen(false), 150);
  };

  const storeDataUrl = async (dataUrl: string): Promise<string> => {
    return persistResultPhoto(dataUrl);
  };

  const commitImage = async (dataUrl: string | null, mode: 'replace' | 'crop' | 'clear') => {
    setError(null);
    setUploading(true);
    try {
      if (dataUrl == null || mode === 'clear') {
        onChange(null);
        onImageSaved?.();
        return;
      }
      const stored = await storeDataUrl(dataUrl);
      if (mode === 'crop') {
        onCropChange?.(stored);
      } else {
        onChange(stored);
      }
      onImageSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi lưu ảnh');
    } finally {
      setUploading(false);
    }
  };

  const pick = async (file: File) => {
    setError(null);
    setUploading(true);
    try {
      const dataUrl = await fileToResultPhotoDataUrl(file);
      const stored = await storeDataUrl(dataUrl);
      onChange(stored);
      onImageSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tải ảnh');
    } finally {
      setUploading(false);
    }
  };

  const clearAll = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    e?.preventDefault();
    onChange(null);
    setDualOpen(false);
    setDualPinned(false);
    onImageSaved?.();
  };

  const thumbSrc = value ? imageDisplaySrc(cropValue ?? value) : null;
  const hasBoth = !!(value && cropValue);

  const closeDual = () => {
    cancelLeaveTimer();
    setDualOpen(false);
    setDualPinned(false);
  };

  const openViewer = () => {
    if (value) {
      closeDual();
      setViewerOpen(true);
    }
  };

  const onThumbClick = () => {
    if (hasBoth) {
      if (dualPinned) closeDual();
      else {
        setDualOpen(true);
        setDualPinned(true);
      }
    } else {
      openViewer();
    }
  };

  const onThumbMouseEnter = () => {
    cancelLeaveTimer();
    if (hasBoth && !dualPinned) setDualOpen(true);
  };

  const onWrapMouseLeave = () => {
    scheduleCloseDual();
  };

  const onPreviewMouseEnter = () => {
    cancelLeaveTimer();
    if (hasBoth) setDualOpen(true);
  };

  const onPreviewMouseLeave = () => {
    scheduleCloseDual();
  };

  const fileInput = (
    <input
      ref={fileRef}
      type="file"
      accept="image/*"
      capture="environment"
      className="hidden"
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) void pick(f);
        e.target.value = '';
      }}
    />
  );

  const viewer = value ? (
    <TargetImageViewer
      open={viewerOpen}
      onClose={() => setViewerOpen(false)}
      originalSrc={value}
      cropSrc={cropValue}
      onSaveReplace={(dataUrl) => {
        setViewerOpen(false);
        void commitImage(dataUrl, 'replace');
      }}
      onSaveCropExtra={onCropChange ? (dataUrl) => {
        setViewerOpen(false);
        void commitImage(dataUrl, 'crop');
      } : undefined}
      onClearCrop={onCropChange ? () => {
        onCropChange(null);
        onImageSaved?.();
      } : undefined}
      onRotate={(dataUrl) => {
        void commitImage(dataUrl, 'replace');
      }}
    />
  ) : null;

  const dualPreview = hasBoth && value && cropValue ? (
    <DualImagePreview
      anchorRef={anchorRef}
      open={dualOpen}
      pinned={dualPinned}
      originalSrc={value}
      cropSrc={cropValue}
      onClose={closeDual}
      onOpenViewer={openViewer}
      onMouseEnter={onPreviewMouseEnter}
      onMouseLeave={onPreviewMouseLeave}
    />
  ) : null;

  if (cell) {
    return (
      <div className="flex flex-col items-center gap-0.5">
        <div
          ref={anchorRef}
          className="relative"
          onMouseEnter={onThumbMouseEnter}
          onMouseLeave={onWrapMouseLeave}
        >
          {thumbSrc ? (
            <button
              type="button"
              className="group relative h-10 w-14 overflow-hidden rounded border border-[var(--border)]"
              onClick={onThumbClick}
              title={hasBoth ? 'Hover hoặc click — xem gốc & cắt' : 'Xem ảnh bia'}
            >
              <img key={thumbSrc.slice(0, 80)} src={thumbSrc} alt="" className="h-full w-full object-cover" />
              {hasBoth && (
                <span className="absolute bottom-0 right-0 rounded-tl bg-black/55 p-0.5 text-white">
                  <Layers size={8} />
                </span>
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="flex h-10 w-14 flex-col items-center justify-center rounded border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
            >
              <Camera size={14} />
              <span className="text-[8px] font-semibold leading-tight">{uploading ? '…' : 'Ảnh bia'}</span>
            </button>
          )}
          {thumbSrc && (
            <button
              type="button"
              className="absolute -right-1 -top-1 z-10 rounded-full bg-[var(--ring-red)] p-0.5 text-white shadow"
              onClick={(e) => clearAll(e)}
            >
              <X size={10} />
            </button>
          )}
        </div>
        {error && <p className="max-w-[4.5rem] text-center text-[8px] leading-tight text-[var(--ring-red)]">{error}</p>}
        {fileInput}
        {dualPreview}
        {viewer}
      </div>
    );
  }

  return (
    <div className={cn('flex flex-col gap-1', compact && 'min-w-[88px]')}>
      {label && (
        <span className="text-[10px] font-medium uppercase tracking-wide text-[var(--text-faint)]">
          {label}
        </span>
      )}
      <div
        ref={anchorRef}
        className={cn(
          'relative overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)]',
          compact ? 'aspect-square w-[88px]' : 'aspect-[4/3] w-full',
        )}
        onMouseEnter={onThumbMouseEnter}
        onMouseLeave={onWrapMouseLeave}
      >
        {thumbSrc ? (
          <>
            <button type="button" className="block h-full w-full" onClick={onThumbClick}>
              <img key={thumbSrc.slice(0, 80)} src={thumbSrc} alt="Ảnh bia" className="h-full w-full object-cover" />
            </button>
            {hasBoth && (
              <span
                className="pointer-events-none absolute left-1 top-1 rounded bg-black/50 p-0.5 text-white"
                title="Có bản cắt — hover hoặc click"
              >
                <Layers size={12} />
              </span>
            )}
            <div className="absolute inset-x-0 bottom-0 flex justify-center gap-1 bg-black/45 p-1">
              <button
                type="button"
                className="rounded p-1 text-white hover:bg-white/20"
                title={hasBoth ? 'Xem gốc & cắt' : 'Xem & chỉnh'}
                onClick={(e) => { e.stopPropagation(); onThumbClick(); }}
              >
                <ZoomIn size={14} />
              </button>
              <button
                type="button"
                className="rounded p-1 text-white hover:bg-white/20"
                title="Xóa"
                onClick={(e) => clearAll(e)}
              >
                <X size={14} />
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="flex h-full w-full flex-col items-center justify-center gap-1 text-[var(--text-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--accent)] disabled:opacity-60"
          >
            <Camera size={compact ? 16 : 20} />
            <span className="text-[9px] font-semibold">{uploading ? '...' : 'Ảnh bia'}</span>
          </button>
        )}
      </div>
      {error && <p className="text-[10px] text-[var(--ring-red)]">{error}</p>}
      {fileInput}
      {dualPreview}
      {viewer}
    </div>
  );
}
