import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/**
 * Game version: package version + git revision (Docker: APP_VERSION). Browser and game server are built with the same
 * version; only identical versions play together (the server requires it when logging in).
 */
export function appVersion() {
  if (process.env.APP_VERSION) return process.env.APP_VERSION;
  const pkg = packageJson();
  let rev = 'dev';
  try {
    rev = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    // without git (e.g. an extracted archive)
  }
  return `${pkg.version}+${rev}`;
}

/**
 * Version of the Vite dev server: fixed, not the git revision. Vite reads it only once at startup, so after a commit
 * the dev page and a freshly built game server would never match again. The game server accepts dev versions as long
 * as the protocol matches (server/server.ts).
 */
export function devVersion() {
  return `${packageJson().version}${DEV_SUFFIX}`;
}

export const DEV_SUFFIX = '+dev';

function packageJson() {
  return JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
}
