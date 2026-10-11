// Client-side avatar image processing: read a File, crop to a 3:4 portrait
// and downscale, then return a JPEG data URL. Works in both Electron and
// browser builds (no filesystem access needed — the data URL is stored in
// the `avatar_path` column and rendered directly by <img src>).

import { ipc } from '@/lib/ipc';

const TARGET_W = 360; // portrait width (px)
const TARGET_H = 480; // 3:4 ratio
const QUALITY = 0.82;

export const AVATAR_MAX_BYTES = 8 * 1024 * 1024; // 8 MB source cap

/** Load a File into an HTMLImageElement. */
function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Không đọc được ảnh.'));
    };
    img.src = url;
  });
}

/**
 * Convert an image File into a downscaled 3:4 JPEG data URL.
 * Center-crops the source to the target aspect ratio before scaling.
 */
export async function fileToAvatarDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Tệp không phải ảnh.');
  }
  if (file.size > AVATAR_MAX_BYTES) {
    throw new Error('Ảnh quá lớn (tối đa 8MB).');
  }
  const img = await loadImage(file);

  // Center-crop source to 3:4.
  const srcRatio = img.width / img.height;
  const dstRatio = TARGET_W / TARGET_H;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (srcRatio > dstRatio) {
    // Source too wide — crop sides.
    sw = Math.round(img.height * dstRatio);
    sx = Math.round((img.width - sw) / 2);
  } else {
    // Source too tall — crop top/bottom.
    sh = Math.round(img.width / dstRatio);
    sy = Math.round((img.height - sh) / 2);
  }

  const canvas = document.createElement('canvas');
  canvas.width = TARGET_W;
  canvas.height = TARGET_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không khởi tạo được canvas.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, TARGET_W, TARGET_H);

  return canvas.toDataURL('image/jpeg', QUALITY);
}

const REMOTE_PREFIXES = ['data:', 'http://', 'https://', 'blob:'];

/** True when the stored path is already usable as an <img src>. */
export function isDisplayableImageSrc(path: string): boolean {
  return REMOTE_PREFIXES.some((p) => path.startsWith(p));
}

/** Best-effort src for a DB-stored image path (data URL or local file). */
export function imageDisplaySrc(path: string | null | undefined): string | null {
  if (!path) return null;
  if (isDisplayableImageSrc(path)) return path;
  const normalized = path.replace(/\\/g, '/');
  return normalized.startsWith('/') ? `file://${normalized}` : `file:///${normalized}`;
}

/** Read a user-picked image file as a data URL (for confirm photos, etc.). */
export function fileToDataUrl(file: File, maxBytes = 10 * 1024 * 1024): Promise<string> {
  if (!file.type.startsWith('image/')) {
    return Promise.reject(new Error('Tệp không phải ảnh'));
  }
  if (file.size > maxBytes) {
    return Promise.reject(new Error('Ảnh tối đa 10MB'));
  }
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error('Không đọc được ảnh'));
    r.readAsDataURL(file);
  });
}

const RESULT_MAX_W = 1600;
const RESULT_QUALITY = 0.72;
export const RESULT_PHOTO_MAX_BYTES = 10 * 1024 * 1024;

/**
 * Compress a shooting-result photo for DB storage (bia đạn / target).
 * Downscales wide images and re-encodes as JPEG to keep the DB small enough
 * for browser localStorage / IndexedDB persistence.
 */
/** Persist a JPEG/data URL to app media storage; returns path (or data URL in browser). */
export async function persistResultPhoto(
  stored: string,
  fileName = 'target.jpg',
  sub = 'selection-targets',
): Promise<string> {
  if (!stored.startsWith('data:')) return stored;
  const m = stored.match(/^data:image\/(\w+);base64,(.+)$/);
  if (!m) throw new Error('Ảnh không hợp lệ');
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  try {
    const result = await ipc<{ path: string }>('media:saveImage', {
      sub,
      fileName: fileName.replace(/\.\w+$/, '') + `.${ext}`,
      dataBase64: m[2],
    });
    return result.path;
  } catch {
    // Fallback: lưu data URL trực tiếp (giống avatar VĐV) nếu ghi file thất bại.
    return stored;
  }
}

/** Persist up to N result photos; keeps already-saved paths as-is. */
export async function persistResultPhotos(
  photos: string[],
  opts?: { max?: number; fileName?: string; sub?: string },
): Promise<string[]> {
  const max = opts?.max ?? 3;
  const out: string[] = [];
  for (const photo of photos.filter(Boolean).slice(0, max)) {
    out.push(await persistResultPhoto(photo, opts?.fileName ?? 'target.jpg', opts?.sub ?? 'selection-targets'));
  }
  return out;
}

export async function fileToResultPhotoDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Tệp không phải ảnh');
  }
  if (file.size > RESULT_PHOTO_MAX_BYTES) {
    throw new Error('Ảnh tối đa 10MB');
  }
  const img = await loadImage(file);
  const scale = img.width > RESULT_MAX_W ? RESULT_MAX_W / img.width : 1;
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không khởi tạo được canvas');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', RESULT_QUALITY);
}

/** Load image from data URL or file:// path. */
export function loadImageFromSrc(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Không tải được ảnh'));
    img.src = imageDisplaySrc(src) ?? src;
  });
}

/** Crop region (image pixel coordinates) and re-encode as JPEG data URL. */
export async function cropImageDataUrl(
  src: string,
  crop: { x: number; y: number; width: number; height: number },
  quality = RESULT_QUALITY,
): Promise<string> {
  const img = await loadImageFromSrc(src);
  const x = Math.max(0, Math.min(crop.x, img.width - 1));
  const y = Math.max(0, Math.min(crop.y, img.height - 1));
  const w = Math.max(1, Math.min(crop.width, img.width - x));
  const h = Math.max(1, Math.min(crop.height, img.height - y));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w);
  canvas.height = Math.round(h);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không khởi tạo được canvas');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, x, y, w, h, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

/** Rotate image 90° clockwise or counter-clockwise. */
export async function rotateImageDataUrl(src: string, degrees: 90 | -90): Promise<string> {
  const img = await loadImageFromSrc(src);
  const canvas = document.createElement('canvas');
  const swap = Math.abs(degrees) === 90;
  canvas.width = swap ? img.height : img.width;
  canvas.height = swap ? img.width : img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không khởi tạo được canvas');
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((degrees * Math.PI) / 180);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  return canvas.toDataURL('image/jpeg', RESULT_QUALITY);
}
