import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { appVersion } from './scripts/version.mjs';

/**
 * Absturzprotokoll (nur Dev-Server): Das Spiel schickt Berichte über Hänger und Fehler an /__diag/report,
 * hier landen sie in logs/ABSTURZ.md (neueste unten), ein mitgeschickter Spielstand daneben als .iv4save.
 */
function diagPlugin(): Plugin {
  const dir = new URL('./logs/', import.meta.url);
  const file = new URL('ABSTURZ.md', dir);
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
              const name = `absturz-${stamp}.iv4save`;
              writeFileSync(new URL(name, dir), r.save);
              saveNote = `\n**Spielstand:** \`logs/${name}\` (im Spiel über „Laden → Datei importieren“)\n`;
            }
            if (!existsSync(file)) {
              writeFileSync(file, '# Absturzprotokoll\n\nVom Dev-Server geschrieben (vite.config.ts → diagPlugin). Neueste Einträge unten.\n');
            }
            const when = new Date().toLocaleString('de-DE');
            appendFileSync(file, `\n---\n\n## ${when} – ${r.title}\n\nArt: ${r.kind}\n${saveNote}\n${r.markdown}\n`);
            server.config.logger.warn(`[Absturzprotokoll] ${r.title} → logs/ABSTURZ.md`);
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
  // Dev: WebSocket des Spielservers (npm run server) über denselben Ursprung wie im Betrieb.
  server: { proxy: { '/ws': { target: `ws://localhost:${process.env.GAME_SERVER_PORT ?? 8787}`, ws: true } } },
  // Standard-Aufteilung beibehalten: Pixi lädt WebGPU-/Canvas-Renderer nur bei Bedarf nach,
  // das Handbuch ist ein eigener, erst beim Öffnen geladener Chunk.
  build: {
    target: 'es2022',
    // Zwei Seiten: Spiel und Karteneditor.
    rollupOptions: { input: { main: 'index.html', editor: 'editor.html' } },
  },
});
