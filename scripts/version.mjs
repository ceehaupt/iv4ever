import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/**
 * Game version: package version + git revision (Docker: APP_VERSION). Browser and game server are built with the same
 * version; only identical versions play together (the server requires it when logging in).
 */
export function appVersion() {
  if (process.env.APP_VERSION) return process.env.APP_VERSION;
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  let rev = 'dev';
  try {
    rev = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    // without git (e.g. an extracted archive)
  }
  return `${pkg.version}+${rev}`;
}
