import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const SERVER_PORT = Number(process.env.GAME_SERVER_PORT ?? 8790);
process.env.GAME_SERVER_PORT = String(SERVER_PORT);
// Frische Spielablage je Lauf, damit „Meine Spiele“ nur die Spiele dieses Laufs zeigt.
const DATA_DIR = join(tmpdir(), `iv4ever-e2e-${process.pid}`);

// Oberflächentests (e2e/). Der Determinismus-Test läuft in allen drei Engines, die übrigen nur in Chromium.
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  // In der CI zusätzlich „list“, damit die vollständige Fehlermeldung im Log steht.
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  // Langsame CI-Rechner: einmal wiederholen, um echte Fehler von Zeitproblemen zu unterscheiden (Wiederholung steht im Log).
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: 'http://localhost:5199', trace: 'retain-on-failure' },
  webServer: [
    // Vite leitet /ws an den Spielserver weiter (vite.config.ts) – wie im Betrieb derselbe Ursprung.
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
