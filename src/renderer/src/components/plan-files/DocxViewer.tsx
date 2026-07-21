import { useEffect, useRef, useState } from 'react';
import { renderAsync } from 'docx-preview';
import { Spinner } from '@/components/ui';

export function DocxViewer({ bytes }: { bytes: Uint8Array }) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const el = ref.current;
    if (!el) return;
    el.innerHTML = '';
    setLoading(true);
    setError(null);

    (async () => {
      try {
        const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        await renderAsync(ab as ArrayBuffer, el, undefined, {
          className: 'docx-preview-body',
          inWrapper: true,
          ignoreWidth: false,
          breakPages: true,
        });
        if (!cancelled) setLoading(false);
      } catch (e: any) {
        if (!cancelled) {
          setError(e?.message ?? 'Không mở được DOCX');
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      el.innerHTML = '';
    };
  }, [bytes]);

  return (
    <div>
      {loading && (
        <div className="flex justify-center py-8"><Spinner /></div>
      )}
      {error && (
        <p className="py-6 text-center text-sm text-red-600">{error}</p>
      )}
      <div
        ref={ref}
        className="max-h-[70vh] overflow-auto rounded-lg border border-[var(--border)] bg-white p-3 text-sm text-[var(--text)]
          [&_.docx-wrapper]:bg-white [&_.docx]:mx-auto"
      />
    </div>
  );
}
