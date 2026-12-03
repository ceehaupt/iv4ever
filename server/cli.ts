import { resolve } from 'node:path';
import { startServer } from './server';

/**
 * Entry point of the game server (built into dist-server/server.mjs, see vite.server.config.ts).
 * Environment: PORT, DATA_DIR, STATIC_DIR, TRUST_PROXY, MAX_GAMES, MAX_LOADED, MAX_GAMES_PER_IP_HOUR, IDLE_UNLOAD_MS,
 * BASIC_AUTH_USER + BASIC_AUTH_PASSWORD (login in front of everything; both empty = no login).
 * Also read from `.env` in the working directory (variables already set take precedence).
 */
try {
  process.loadEnvFile('.env');
} catch (e) {
  if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
}
const env = process.env;
const num = (v: string | undefined) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);

const authUser = env.BASIC_AUTH_USER ?? '';
const authPassword = env.BASIC_AUTH_PASSWORD ?? '';
if (!authUser !== !authPassword) {
  console.error('BASIC_AUTH_USER and BASIC_AUTH_PASSWORD must both be set (or both be empty).');
  process.exit(1);
}

const server = await startServer({
  port: num(env.PORT) ?? 8787,
  dataDir: resolve(env.DATA_DIR ?? 'data'),
  staticDir: resolve(env.STATIC_DIR ?? 'dist'),
  trustProxy: env.TRUST_PROXY === '1' || env.TRUST_PROXY === 'true',
  ...(authUser ? { basicAuth: { user: authUser, password: authPassword } } : {}),
  limits: Object.fromEntries(Object.entries({
    maxGames: num(env.MAX_GAMES),
    maxLoaded: num(env.MAX_LOADED),
    maxGamesPerIpHour: num(env.MAX_GAMES_PER_IP_HOUR),
    idleUnloadMs: num(env.IDLE_UNLOAD_MS),
  }).filter(([, v]) => v !== undefined)),
});

// Shutdown (docker stop): save everything, close connections with "restart".
let stopping = false;
function shutdown(): void {
  if (stopping) return;
  stopping = true;
  void server.close().then(() => process.exit(0), () => process.exit(1));
}
for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, shutdown);
// Watch mode (scripts/server-watch.mjs) asks for a restart via IPC – on Windows signals end a process without cleanup.
process.on('message', (m) => {
  if (m === 'shutdown') shutdown();
});
