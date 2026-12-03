import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const SERVER_PORT = Number(process.env.GAME_SERVER_PORT ?? 8790);
process.env.GAME_SERVER_PORT = String(SERVER_PORT);
// Fresh game storage per run, so that "My games" only shows the games of this run.
const DATA_DIR = join(tmpdir(), `iv4ever-e2e-${process.pid}`);

// UI tests (e2e/). The determinism test runs in all three engines, the others only in Chromium.
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  // In CI additionally "list" so the full error message ends up in the log.
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  // Slow CI machines: retry once to tell real failures from timing problems (the retry shows in the log).
  retries: process.env.CI ? 1 : 0,
  // English browser: the game picks its language from the browser (tests expect English texts; e2e/i18n.spec.ts switches).
  use: { baseURL: 'http://localhost:5199', trace: 'retain-on-failure', locale: 'en-US' },
  webServer: [
    // Vite forwards /ws to the game server (vite.config.ts) – the same origin as in production.
    { command: 'npx vite --port 5199 --strictPort', url: 'http://localhost:5199', reuseExistingServer: !process.env.CI },
    {
      command: 'npx vite build --config vite.server.config.ts --logLevel warn && node dist-server/server.mjs',
      env: { PORT: String(SERVER_PORT), DATA_DIR },
      url: `http://localhost:${SERVER_PORT}/healthz`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] }, testMatch: /determinism/ },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, testMatch: /determinism/ },
  ],
});
