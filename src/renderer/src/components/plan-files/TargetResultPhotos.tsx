import { useEffect, useRef, useState } from 'react';
import { Camera, Plus, X } from 'lucide-react';
import { Badge, cn } from '@/components/ui';
import {
  fileToResultPhotoDataUrl,
  imageDisplaySrc,
  persistResultPhotos,
} from '@/lib/image';
import { MAX_RESULT_PHOTOS } from '@/lib/session-photos';

type Props = {
  photos: string[];
  label?: string;
  disabled?: boolean;
  /** Persist immediately (grid cells) or only update local draft. */
  onChange: (photos: string[]) => void | Promise<void>;
  persistSub?: string;
};

export function TargetResultPhotos({
  photos,
  label = 'Ảnh chụp bia',
  disabled,
  onChange,
  persistSub = 'plan-targets',
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [lightbox, setLightbox] = useState<number | null>(null);
  const hasPhotos = photos.length > 0;
  const [open, setOpen] = useState(hasPhotos);

  useEffect(() => {
    if (hasPhotos) setOpen(true);
  }, [hasPhotos]);

  const apply = async (next: string[]) => {
    setError('');
    try {
      const persisted = await persistResultPhotos(next, {
        max: MAX_RESULT_PHOTOS,
        fileName: 'plan-target.jpg',
        sub: persistSub,
      });
      await onChange(persisted);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được ảnh');
    }
  };

  const onPick = async (files: File[]) => {
    const room = MAX_RESULT_PHOTOS - photos.length;
    if (room <= 0) {
      setError(`Tối đa ${MAX_RESULT_PHOTOS} ảnh`);
      return;
    }
    setUploading(true);
    setError('');
    try {
      const added: string[] = [];
      for (const file of files.slice(0, room)) {
        added.push(await fileToResultPhotoDataUrl(file));
      }
      await apply([...photos, ...added]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tải ảnh');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const removeAt = (index: number) => {
    if (disabled) return;
    void apply(photos.filter((_, i) => i !== index));
    if (lightbox === index) setLightbox(null);
    else if (lightbox != null && lightbox > index) setLightbox(lightbox - 1);
  };

  const slots = Array.from({ length: MAX_RESULT_PHOTOS }, (_, i) => photos[i] ?? null);
  const canAdd = photos.length < MAX_RESULT_PHOTOS && !disabled;
  const showBody = hasPhotos || open;

  return (
    <div
      className={cn(
        'overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]',
        showBody && !hasPhotos && 'border-sky-200',
      )}
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        capture="environment"
        className="hidden"
        disabled={disabled || uploading}
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          if (picked.length) void onPick(picked);
        }}
      />

      {lightbox != null && photos[lightbox] && (
        <PhotoLightbox
          photos={photos.map((p) => imageDisplaySrc(p)!).filter(Boolean)}
          index={lightbox}
          onClose={() => setLightbox(null)}
          onIndexChange={setLightbox}
        />
      )}

      {hasPhotos ? (
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg-subtle)]/60 px-2.5 py-1.5">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text)]">
            <Camera size={13} className="text-[var(--accent)]" />
            {label}
          </span>
          <Badge color="blue">{photos.length}/{MAX_RESULT_PHOTOS}</Badge>
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled}
          className={cn(
            'flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--bg-subtle)]',
            open && 'bg-sky-50/60',
          )}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]">
            <Camera size={13} className="text-[var(--accent)]" />
            {label}
            <span className="font-normal text-[var(--text-faint)]">0/{MAX_RESULT_PHOTOS}</span>
          </span>
          <span className="text-[10px] text-[var(--text-faint)]">{open ? 'Thu gọn' : 'Mở'}</span>
        </button>
      )}

      {showBody && (
        <div className="p-2">
          <div className="grid grid-cols-3 gap-2">
            {slots.map((photo, index) => {
              const src = photo ? imageDisplaySrc(photo) : null;
              if (src) {
                return (
                  <div
                    key={`p-${index}-${photo!.slice(0, 20)}`}
                    className="group relative aspect-[4/3] overflow-hidden rounded-md border border-[var(--border)] bg-[var(--bg-subtle)]"
                  >
                    <button
                      type="button"
                      className="absolute inset-0"
                      onClick={() => setLightbox(index)}
                      title="Xem ảnh lớn"
                    >
                      <img src={src} alt={`Ảnh ${index + 1}`} className="h-full w-full object-cover" />
                    </button>
                    {!disabled && (
                      <button
                        type="button"
                        onClick={() => removeAt(index)}
                        className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition hover:bg-red-600 group-hover:opacity-100"
                        title="Xóa ảnh"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                );
              }
              if (index === photos.length && canAdd) {
                return (
                  <button
                    key={`add-${index}`}
                    type="button"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                    className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed border-[var(--border-strong)] text-[var(--text-muted)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
                  >
                    <Plus size={16} />
                    <span className="text-[10px] font-semibold">
                      {uploading ? 'Đang tải…' : 'Thêm ảnh'}
                    </span>
                  </button>
                );
              }
              return (
                <div
                  key={`empty-${index}`}
                  className="flex aspect-[4/3] items-center justify-center rounded-md border border-dashed border-[var(--border)]"
                >
                  <span className="text-[9px] uppercase tracking-wide text-[var(--text-faint)]">Trống</span>
                </div>
              );
            })}
          </div>
          {!hasPhotos && (
            <p className="mt-1.5 text-center text-[10px] text-[var(--text-faint)]">
              Tải ảnh chụp bia thật (tối đa {MAX_RESULT_PHOTOS}) — song song hoặc thay chấm giả lập
            </p>
          )}
          {error && <p className="mt-1 text-center text-xs text-red-600">{error}</p>}
        </div>
      )}
    </div>
  );
}

function PhotoLightbox({
  photos,
  index,
  onClose,
  onIndexChange,
}: {
  photos: string[];
  index: number;
  onClose: () => void;
  onIndexChange: (i: number) => void;
}) {
  const hasPrev = index > 0;
  const hasNext = index < photos.length - 1;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && hasPrev) onIndexChange(index - 1);
      if (e.key === 'ArrowRight' && hasNext) onIndexChange(index + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onIndexChange, index, hasPrev, hasNext]);

  return (
    <div
      className="fixed inset-0 z-[250] flex flex-col items-center justify-center bg-black/90 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
      >
        <X size={22} />
      </button>
      <p className="mb-3 text-sm text-white/80">Ảnh {index + 1}/{photos.length}</p>
      <img
        src={photos[index]}
        alt=""
        className="max-h-[78vh] max-w-full rounded-xl object-contain"
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  );
}
