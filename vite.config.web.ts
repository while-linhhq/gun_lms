import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Browser dev for Cloudflare tunnel (gun-lms.aivo.io.vn → localhost:5173).
// No Electron window — uses sql.js browser-mock. Usage: pnpm dev
export default defineConfig({
  root: 'src/renderer',
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src/renderer/src'),
      '@shared': resolve(__dirname, 'src/shared'),
    },
  },
  plugins: [react(), tailwindcss()],
  // sql.js is a CommonJS module; let Vite pre-bundle it (esbuild) so the
  // `import initSqlJs from 'sql.js'` default-export interop works. The wasm
  // binary is imported separately via `?url` and handled as an asset.
  optimizeDeps: {
    include: ['sql.js', 'pdfjs-dist', 'docx-preview', 'xlsx'],
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    open: false,
    allowedHosts: ['gun-lms.aivo.io.vn'],
  },
});
