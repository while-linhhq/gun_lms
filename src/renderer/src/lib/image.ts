// Client-side avatar image processing: read a File, crop to a 3:4 portrait
// and downscale, then return a JPEG data URL. Works in both Electron and
// browser builds (no filesystem access needed — the data URL is stored in
// the `avatar_path` column and rendered directly by <img src>).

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
