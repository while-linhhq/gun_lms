import { useEffect, useRef, useState } from 'react';
import * as pdfjs from 'pdfjs-dist';
import { Spinner } from '@/components/ui';
import { installDesktopPolyfills } from '@/lib/desktop-polyfills';

installDesktopPolyfills();

// Offline worker (Vite resolves asset URL)
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

export function PdfViewer({ bytes }: { bytes: Uint8Array }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [scale, setScale] = useState(1.15);

  useEffect(() => {
    let cancelled = false;
    const host = hostRef.current;
    if (!host) return;

    setLoading(true);
    setError(null);
    host.innerHTML = '';

    (async () => {
      try {
        // pdfjs expects a transferable buffer copy
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const doc = await pdfjs.getDocument({ data: copy }).promise;
        if (cancelled) return;
        for (let i = 1; i <= doc.numPages; i++) {
          if (cancelled) break;
          const page = await doc.getPage(i);
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.className = 'mx-auto mb-3 max-w-full rounded border border-[var(--border)] bg-white shadow-sm';
          const ctx = canvas.getContext('2d');
          if (!ctx) continue;
          await page.render({ canvasContext: ctx, viewport, canvas }).promise;
          host.appendChild(canvas);
        }
        if (!cancelled) setLoading(false);
      } catch (e: any) {
        if (!cancelled) {
          setError(e?.message ?? 'Không mở được PDF');
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      host.innerHTML = '';
    };
  }, [bytes, scale]);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-xs">
        <button
          type="button"
          className="rounded border border-[var(--border)] px-2 py-1 hover:bg-[var(--bg-subtle)]"
          onClick={() => setScale((s) => Math.max(0.6, +(s - 0.15).toFixed(2)))}
        >
          −
        </button>
        <span className="text-[var(--text-muted)]">{Math.round(scale * 100)}%</span>
        <button
          type="button"
          className="rounded border border-[var(--border)] px-2 py-1 hover:bg-[var(--bg-subtle)]"
          onClick={() => setScale((s) => Math.min(2.5, +(s + 0.15).toFixed(2)))}
        >
          +
        </button>
      </div>
      {loading && (
        <div className="flex justify-center py-8"><Spinner /></div>
      )}
      {error && (
        <p className="py-6 text-center text-sm text-red-600">{error}</p>
      )}
      <div ref={hostRef} className="max-h-[65vh] overflow-auto rounded-lg bg-[var(--bg-subtle)] p-2" />
    </div>
  );
}
