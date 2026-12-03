import { fork } from 'node:child_process';
import { watch } from 'node:fs';
import { build } from 'vite';

/**
 * npm run server: build the page (dist/) and the game server (dist-server/), start the server and keep watching.
 * A change rebuilds what is affected; after a server rebuild (or a change to .env) the server restarts and saves
 * its games first. Both builds read the version once at startup, so page and server always match.
 */
const SERVER = 'dist-server/server.mjs';

let child = null;
let restarting = false;
let quitting = false;
const log = (text) => console.log(`[watch] ${text}`);

/** Start a Vite build in watch mode; `onBuilt` runs after every successful build. */
async function watchBuild(configFile, onBuilt) {
  const watcher = await build({ configFile, logLevel: 'warn', build: { watch: {} } });
  let first = true;
  let ready;
  const initial = new Promise((r) => (ready = r));
  watcher.on('event', (e) => {
    if (e.code === 'BUNDLE_END') e.result?.close?.();
    if (e.code === 'ERROR') {
      log(`Build failed (${configFile}): ${e.error?.message ?? e.error}`);
      e.result?.close?.();
    }
    if (e.code === 'END' || (e.code === 'ERROR' && first)) {
      if (first) {
        first = false;
        ready();
      } else if (e.code === 'END') onBuilt();
    }
  });
  await initial;
  return watcher;
}

function start() {
  child = fork(SERVER, [], { stdio: ['inherit', 'inherit', 'inherit', 'ipc'] });
  const me = child;
  me.on('exit', (code) => {
    if (child !== me) return;
    child = null;
    if (quitting) return;
    if (!restarting) log(`Server stopped (exit code ${code}) – it starts again after the next change`);
  });
}

/** Stop the running server gracefully (it saves all games) and wait for it. */
function stop() {
  const c = child;
  if (!c) return Promise.resolve();
  return new Promise((done) => {
    c.once('exit', () => done());
    if (c.connected) c.send('shutdown');
    else c.kill();
  });
}

async function restart(why) {
  if (restarting || quitting) return;
  restarting = true;
  log(`${why} – restarting the server …`);
  await stop();
  restarting = false;
  if (!quitting) start();
}

log('Building page and server …');
const watchers = await Promise.all([
  watchBuild('vite.config.ts', () => log('Page rebuilt – reload the browser')),
  watchBuild('vite.server.config.ts', () => void restart('Server rebuilt')),
]);
start();

let envTimer;
try {
  watch('.', (_, name) => {
    if (name !== '.env') return;
    clearTimeout(envTimer);
    envTimer = setTimeout(() => void restart('.env changed'), 200);
  });
} catch {
  // no file watching for .env – not essential
}

async function quit() {
  if (quitting) return;
  quitting = true;
  await stop();
  await Promise.all(watchers.map((w) => w.close()));
  process.exit(0);
}
process.on('SIGINT', () => void quit());
process.on('SIGTERM', () => void quit());
