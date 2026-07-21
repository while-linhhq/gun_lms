import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';

export function XlsxViewer({ bytes }: { bytes: Uint8Array }) {
  const [sheetIdx, setSheetIdx] = useState(0);
  const { names, error, rows } = useMemo(() => {
    try {
      const wb = XLSX.read(bytes, { type: 'array' });
      const names = wb.SheetNames ?? [];
      if (!names.length) return { names: [] as string[], error: 'File không có sheet', rows: [] as string[][] };
      const idx = Math.min(Math.max(0, sheetIdx), names.length - 1);
      const sheet = wb.Sheets[names[idx]];
      const matrix = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(sheet, {
        header: 1,
        defval: '',
        raw: false,
      }) as unknown as string[][];
      // Cap preview size
      const rows = matrix.slice(0, 500).map((r) => (r ?? []).slice(0, 40).map((c) => String(c ?? '')));
      return { names, error: null as string | null, rows };
    } catch (e: any) {
      return { names: [] as string[], error: e?.message ?? 'Không mở được XLSX', rows: [] as string[][] };
    }
  }, [bytes, sheetIdx]);

  if (error) {
    return <p className="py-6 text-center text-sm text-red-600">{error}</p>;
  }

  return (
    <div className="space-y-2">
      {names.length > 1 && (
        <div className="flex flex-wrap gap-1">
          {names.map((n, i) => (
            <button
              key={n}
              type="button"
              onClick={() => setSheetIdx(i)}
              className={
                i === sheetIdx
                  ? 'rounded-full bg-[var(--navy)] px-2.5 py-1 text-xs font-semibold text-white'
                  : 'rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--bg-subtle)]'
              }
            >
              {n}
            </button>
          ))}
        </div>
      )}
      <div className="max-h-[70vh] overflow-auto rounded-lg border border-[var(--border)]">
        {rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-[var(--text-muted)]">Sheet trống</p>
        ) : (
          <table className="min-w-full border-collapse text-left text-xs">
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri} className={ri === 0 ? 'bg-[var(--bg-subtle)] font-semibold' : ''}>
                  {row.map((cell, ci) => (
                    <td
                      key={ci}
                      className="whitespace-pre-wrap border border-[var(--border)] px-2 py-1 align-top text-[var(--text)]"
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {rows.length >= 500 && (
        <p className="text-[11px] text-[var(--text-muted)]">Chỉ hiển thị 500 dòng đầu (xem trước).</p>
      )}
    </div>
  );
}
