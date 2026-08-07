/** Polyfills needed for Chromium versions in packaged Electron (e.g. Electron 33). */
export function installDesktopPolyfills(): void {
  const proto = Uint8Array.prototype as Uint8Array & { toHex?: () => string };
  if (typeof proto.toHex !== 'function') {
    // pdfjs-dist ≥5.4 fingerprints PDF bytes via Uint8Array.prototype.toHex
    // (ES2024). Electron 33's Chromium often lacks it → "a.toHex is not a function".
    proto.toHex = function toHex(this: Uint8Array) {
      let out = '';
      for (let i = 0; i < this.length; i++) {
        out += this[i]!.toString(16).padStart(2, '0');
      }
      return out;
    };
  }
}
