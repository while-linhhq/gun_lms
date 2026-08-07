/**
 * Configure pdfjs-dist for Electron 33.
 * Use the legacy build (older-environment polyfills) + our desktop polyfills
 * on both the main thread and the worker.
 */
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { installDesktopPolyfills } from './desktop-polyfills';
import pdfWorkerUrl from './pdf.worker.entry.ts?worker&url';

let configured = false;

export function configurePdfJs(): typeof pdfjs {
  installDesktopPolyfills();
  if (!configured) {
    pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    configured = true;
  }
  return pdfjs;
}

/** Fresh Uint8Array copy suitable for pdfjs getDocument({ data }). */
export function pdfDataCopy(bytes: Uint8Array): Uint8Array {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}
