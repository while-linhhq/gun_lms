/** PDF.js worker bootstrap — polyfill must run inside the worker global. */
import { installDesktopPolyfills } from './desktop-polyfills';

installDesktopPolyfills();

import 'pdfjs-dist/build/pdf.worker.min.mjs';
