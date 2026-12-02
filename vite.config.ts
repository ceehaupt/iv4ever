import { execSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

// Game version for online play: package version + git revision. Only identical versions may play together.
function appVersion(): string {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
  let rev = 'dev';
  try {
    rev = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    // without git (e.g. an extracted archive)
  }
  return `${pkg.version}+${rev}`;
}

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

export default defineConfig({
  plugins: [diagPlugin()],
  worker: { format: 'es' },
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  // Keep the default chunking: Pixi loads the WebGPU/canvas renderers only when needed,
  // the handbook is a separate chunk loaded only when opened.
  build: {
    target: 'es2022',
    // Two pages: game and map editor.
    rollupOptions: { input: { main: 'index.html', editor: 'editor.html' } },
  },
});
