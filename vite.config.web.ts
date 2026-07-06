import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Plain-browser dev config (no Electron). Serves the renderer against the
// sql.js browser harness so the UI can be tested like a normal web app.
// Usage: pnpm dev:web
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
    include: ['sql.js'],
  },
  server: {
    port: 5178,
    open: false,
    allowedHosts: ['gun-lms.aivo.io.vn'],
  },
});
