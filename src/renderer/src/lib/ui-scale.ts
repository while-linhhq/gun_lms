/** Whole-app UI scale (like Windows Display Scale / browser zoom). */

/** Fixed presets from 90%–150%. */
export const UI_SCALE_OPTIONS = [90, 100, 110, 120, 125, 130, 140, 150] as const;
export type UiScalePercent = (typeof UI_SCALE_OPTIONS)[number];

const STORAGE_KEY = 'gun_lms.ui_scale';

export function isUiScalePercent(value: unknown): value is UiScalePercent {
  return typeof value === 'number' && (UI_SCALE_OPTIONS as readonly number[]).includes(value);
}

export function getUiScale(): UiScalePercent {
  try {
    const raw = Number(localStorage.getItem(STORAGE_KEY));
    if (isUiScalePercent(raw)) return raw;
    // Legacy 80% removed — fall back to default.
    if (raw === 80) return 100;
  } catch {
    /* ignore */
  }
  return 100;
}

export function applyUiScale(percent: UiScalePercent = getUiScale()): void {
  if (typeof document === 'undefined') return;
  // Chromium / Electron: scales layout + text + SVG together (preserves ratios).
  document.documentElement.style.zoom = String(percent / 100);
}

export function setUiScale(percent: UiScalePercent): void {
  try {
    localStorage.setItem(STORAGE_KEY, String(percent));
  } catch {
    /* ignore */
  }
  applyUiScale(percent);
}
