/**
 * Polyfills for Chromium in Electron 33 (packaged desktop).
 * pdfjs-dist 5+/6 expects newer JS builtins (toHex, Map.getOrInsertComputed).
 * Must run on the main thread AND inside the PDF.js worker.
 */
export function installDesktopPolyfills(): void {
  const u8 = Uint8Array.prototype as Uint8Array & { toHex?: () => string };
  if (typeof u8.toHex !== 'function') {
    // pdfjs fingerprints PDF bytes via Uint8Array.prototype.toHex (ES2024).
    u8.toHex = function toHex(this: Uint8Array) {
      let out = '';
      for (let i = 0; i < this.length; i++) {
        out += this[i]!.toString(16).padStart(2, '0');
      }
      return out;
    };
  }

  const mapProto = Map.prototype as Map<unknown, unknown> & {
    getOrInsert?: (key: unknown, defaultValue: unknown) => unknown;
    getOrInsertComputed?: (key: unknown, callback: (key: unknown) => unknown) => unknown;
  };

  if (typeof mapProto.getOrInsert !== 'function') {
    mapProto.getOrInsert = function getOrInsert(key, defaultValue) {
      if (this.has(key)) return this.get(key);
      this.set(key, defaultValue);
      return defaultValue;
    };
  }

  if (typeof mapProto.getOrInsertComputed !== 'function') {
    // pdfjs PDFObjects uses Map.prototype.getOrInsertComputed (proposal / ES2026).
    mapProto.getOrInsertComputed = function getOrInsertComputed(key, callback) {
      if (this.has(key)) return this.get(key);
      const value = callback(key);
      this.set(key, value);
      return value;
    };
  }
}
