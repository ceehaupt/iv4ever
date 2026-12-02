import { defineConfig } from 'vitest/config';

// Vitest for unit tests in src/ and the game server (server/); e2e/ belongs to Playwright.
// Special runs via mode instead of `VAR=1 …` in the npm script (cmd on Windows doesn't understand that):
// `--mode docs` → UPDATE_DOCS (rewrite docs/RULES-DATA.md), `--mode autoplay` → AUTOPLAY (test games).
const MODE_ENV: Record<string, string> = { docs: 'UPDATE_DOCS', autoplay: 'AUTOPLAY' };

export default defineConfig(({ mode }) => ({
  define: { __APP_VERSION__: JSON.stringify('test') },
  test: {
    include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
    env: MODE_ENV[mode] ? { [MODE_ENV[mode]]: '1' } : {},
  },
}));
