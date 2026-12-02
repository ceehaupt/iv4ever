import { defineConfig } from 'vite';
import { appVersion } from './scripts/version.mjs';

// Spielserver (server/cli.ts) als ein Node-Modul: dist-server/server.mjs. Pakete (ws) bleiben extern.
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  build: {
    ssr: 'server/cli.ts',
    outDir: 'dist-server',
    target: 'node22',
    emptyOutDir: true,
    rollupOptions: { output: { entryFileNames: 'server.mjs', format: 'es' } },
  },
});
