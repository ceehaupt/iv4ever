import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { appVersion, devVersion } from './scripts/version.mjs';
import { pageMetadata, publicSiteUrl } from './scripts/page-metadata.mjs';

/**
 * Crash log (dev server only): the game sends reports about hangs and errors to /__diag/report,
 * here they end up in logs/CRASH.md (newest at the bottom), an attached save game next to it as .iv4save.
 */
function diagPlugin(): Plugin {
  const dir = new URL('./logs/', import.meta.url);
  const file = new URL('CRASH.md', dir);
  return {
    name: 'iv4ever-diag',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__diag/report', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        let body = '';
        req.setEncoding('utf8');
        req.on('data', (chunk: string) => (body += chunk));
        req.on('end', () => {
          try {
            const r = JSON.parse(body) as { kind: string; title: string; markdown: string; save?: string };
            mkdirSync(dir, { recursive: true });
            const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
            let saveNote = '';
            if (r.save) {
              const name = `crash-${stamp}.iv4save`;
              writeFileSync(new URL(name, dir), r.save);
              saveNote = `\n**Save game:** \`logs/${name}\` (in the game via "Load → Import file")\n`;
            }
            if (!existsSync(file)) {
              writeFileSync(file, '# Crash log\n\nWritten by the dev server (vite.config.ts → diagPlugin). Newest entries at the bottom.\n');
            }
            const when = new Date().toLocaleString('en-GB');
            appendFileSync(file, `\n---\n\n## ${when} – ${r.title}\n\nKind: ${r.kind}\n${saveNote}\n${r.markdown}\n`);
            server.config.logger.warn(`[Crash log] ${r.title} → logs/CRASH.md`);
            res.statusCode = 204;
          } catch {
            res.statusCode = 400;
          }
          res.end();
        });
      });
    },
  };
}

/** Dev proxy to the game server: pass on its login from .env (BASIC_AUTH_USER/PASSWORD), the browser only knows Vite. */
function gameServerAuth(mode: string): Record<string, string> {
  const env = { ...loadEnv(mode, process.cwd(), 'BASIC_AUTH_'), ...process.env };
  const user = env.BASIC_AUTH_USER ?? '';
  const password = env.BASIC_AUTH_PASSWORD ?? '';
  return user && password ? { authorization: `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}` } : {};
}

function sharingMetadata(mode: string): Plugin {
  const siteUrl = publicSiteUrl(process.env.VITE_SITE_URL ?? loadEnv(mode, process.cwd(), 'VITE_SITE_URL').VITE_SITE_URL);
  return {
    name: 'iv4ever-sharing-metadata',
    transformIndexHtml(html, context) {
      const editor = context.filename.endsWith('editor.html');
      return { html, tags: pageMetadata(editor, siteUrl) };
    },
  };
}

export default defineConfig(({ command, mode }) => ({
  plugins: [diagPlugin(), sharingMetadata(mode)],
  worker: { format: 'es' },
  // Dev server: fixed dev version (see scripts/version.mjs), builds: package version + git revision.
  define: { __APP_VERSION__: JSON.stringify(command === 'serve' ? devVersion() : appVersion()) },
  // Dev: WebSocket of the game server (npm run server) via the same origin as in production.
  server: {
    proxy: { '/ws': { target: `ws://localhost:${process.env.GAME_SERVER_PORT ?? 8787}`, ws: true, headers: gameServerAuth(mode) } },
  },
  // Keep the default chunking: Pixi loads the WebGPU/canvas renderers only when needed,
  // the handbook is a separate chunk loaded only when opened.
  build: {
    target: 'es2022',
    // Two pages: game and map editor.
    rollupOptions: { input: { main: 'index.html', editor: 'editor.html' } },
  },
}));
