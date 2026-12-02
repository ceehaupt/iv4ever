import { defineConfig } from 'vitest/config';

// Vitest für Unit-Tests in src/ und den Spielserver (server/); e2e/ gehört Playwright.
// Sonderläufe per Modus statt `VAR=1 …` im npm-Skript (das versteht cmd unter Windows nicht):
// `--mode docs` → UPDATE_DOCS (docs/REGELN-DATEN.md neu schreiben), `--mode autoplay` → AUTOPLAY (Testpartien).
const MODE_ENV: Record<string, string> = { docs: 'UPDATE_DOCS', autoplay: 'AUTOPLAY' };

export default defineConfig(({ mode }) => ({
  define: { __APP_VERSION__: JSON.stringify('test') },
  test: {
    include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
    env: MODE_ENV[mode] ? { [MODE_ENV[mode]]: '1' } : {},
  },
}));
