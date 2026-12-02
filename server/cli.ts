import { resolve } from 'node:path';
import { startServer } from './server';

/**
 * Entry point of the game server (built into dist-server/server.mjs, see vite.server.config.ts).
 * Environment: PORT, DATA_DIR, STATIC_DIR, TRUST_PROXY, MAX_GAMES, MAX_LOADED, MAX_GAMES_PER_IP_HOUR, IDLE_UNLOAD_MS.
 */
const env = process.env;
const num = (v: string | undefined) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);

const server = await startServer({
  port: num(env.PORT) ?? 8787,
  dataDir: resolve(env.DATA_DIR ?? 'data'),
  staticDir: resolve(env.STATIC_DIR ?? 'dist'),
  trustProxy: env.TRUST_PROXY === '1' || env.TRUST_PROXY === 'true',
  limits: Object.fromEntries(Object.entries({
    maxGames: num(env.MAX_GAMES),
    maxLoaded: num(env.MAX_LOADED),
    maxGamesPerIpHour: num(env.MAX_GAMES_PER_IP_HOUR),
    idleUnloadMs: num(env.IDLE_UNLOAD_MS),
  }).filter(([, v]) => v !== undefined)),
});

// Shutdown (docker stop): save everything, close connections with "restart".
let stopping = false;
for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, () => {
    if (stopping) return;
    stopping = true;
    void server.close().then(() => process.exit(0), () => process.exit(1));
  });
}
