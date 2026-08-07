/** PDF.js worker bootstrap — polyfills must run inside the worker global. */
import { installDesktopPolyfills } from './desktop-polyfills';

installDesktopPolyfills();

import 'pdfjs-dist/legacy/build/pdf.worker.min.mjs';
