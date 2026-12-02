import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/**
 * Spielversion: Paketversion + Git-Stand (Docker: APP_VERSION). Browser und Spielserver werden mit derselben Version
 * gebaut; nur gleiche Versionen spielen zusammen (der Server verlangt sie beim Anmelden).
 */
export function appVersion() {
  if (process.env.APP_VERSION) return process.env.APP_VERSION;
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  let rev = 'dev';
  try {
    rev = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    // ohne Git (z. B. entpacktes Archiv)
  }
  return `${pkg.version}+${rev}`;
}
