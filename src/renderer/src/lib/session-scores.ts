// Score column helpers for per-session athlete evaluation.

export interface ScoreColumnDef {
  id: string;
  name: string;
  max?: number | null;
}

export const DEFAULT_SCORE_COLUMNS: ScoreColumnDef[] = [
  { id: 'default', name: 'Điểm', max: null },
];

export function newColumnId(): string {
  return `col_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

export function parseScoreColumns(json: string | null | undefined): ScoreColumnDef[] {
  if (!json) return [...DEFAULT_SCORE_COLUMNS];
  try {
    const arr = JSON.parse(json) as ScoreColumnDef[];
    if (Array.isArray(arr) && arr.length > 0) return arr;
  } catch {
    /* ignore */
  }
  return [...DEFAULT_SCORE_COLUMNS];
}

export function stringifyScoreColumns(cols: ScoreColumnDef[]): string {
  return JSON.stringify(cols);
}

export function parseScoreValues(json: string | null | undefined): Record<string, string> {
  if (!json) return {};
  try {
    const obj = JSON.parse(json) as Record<string, number | string | null>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v === null || v === undefined) out[k] = '';
      else out[k] = String(v);
    }
    return out;
  } catch {
    return {};
  }
}

export function stringifyScoreValues(values: Record<string, string>): string | null {
  const obj: Record<string, number> = {};
  let hasAny = false;
  for (const [k, v] of Object.entries(values)) {
    if (v === '' || v == null) continue;
    const n = Number(v);
    if (!Number.isFinite(n)) continue;
    obj[k] = n;
    hasAny = true;
  }
  return hasAny ? JSON.stringify(obj) : null;
}

export function calcPerformanceScore(values: Record<string, string>): number | null {
  const nums: number[] = [];
  for (const v of Object.values(values)) {
    if (v === '' || v == null) continue;
    const n = Number(v);
    if (Number.isFinite(n)) nums.push(n);
  }
  if (!nums.length) return null;
  return +nums.reduce((a, b) => a + b, 0).toFixed(2);
}
