import { defineConfig } from 'vite';
import { appVersion } from './scripts/version.mjs';

// Game server (server/cli.ts) as one Node module: dist-server/server.mjs. Packages (ws) stay external.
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
