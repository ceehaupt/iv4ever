import { Trail } from '../diag/trail';
import type { Crumb, DiagInfo } from '../protocol';

/**
 * Watchdog for the crash log. Runs in the worker because a hung main thread can't write
 * anything down itself: the main thread sends a heartbeat every second and, before every larger
 * piece of work, a step of its trail. If the heartbeat stops, the worker sends a report
 * (trail, save game, rendering) to the dev server (vite.config.ts → logs/CRASH.md).
 */

/** After this much silence the main thread counts as hung. */
const HANG_MS = 8000;
/** If the worker itself was busy, heartbeats arrive late – don't judge for this long afterwards. */
const GRACE_MS = 3000;

export interface WatchdogContext {
  /** Short description of the game (turn, map, units …) as Markdown lines. */
  summary(): string;
  /** Current save game as text (for reproducing), null = no game. */
  save(): string | null;
}

const mainTrail = new Trail(80);
const workerTrail = new Trail(40);
let lastBeat = 0;
let info: DiagInfo | null = null;
let busy = 0;
let idleSince = Date.now();
let hangReported = 0;
let ctx: WatchdogContext | null = null;

export function startWatchdog(context: WatchdogContext): void {
  ctx = context;
  setInterval(check, 1000);
}

export function onMainCrumb(c: Crumb): void {
  mainTrail.add(c);
}

export function onBeat(at: number, i: DiagInfo): void {
  lastBeat = Date.now();
  info = i;
  if (hangReported) {
    const secs = ((lastBeat - hangReported) / 1000 + HANG_MS / 1000).toFixed(0);
    send('Recovery', `Main thread responds again (after about ${secs} s)`, `The hang just now resolved itself after about ${secs} s.`, false);
    hangReported = 0;
  }
  void at;
}

/** The worker begins or ends a piece of work (for the grace period and its own trail). */
export function workerBegin(name: string): Crumb {
  busy++;
  const c: Crumb = { at: Date.now(), name, phase: 'begin' };
  workerTrail.add(c);
  return c;
}

export function workerEnd(name: string, ms: number): Crumb {
  busy = Math.max(0, busy - 1);
  if (!busy) idleSince = Date.now();
  const c: Crumb = { at: Date.now(), name, phase: 'end', ms };
  workerTrail.add(c);
  return c;
}

/** Report about an error in the worker. */
export function reportWorkerError(err: unknown): void {
  const e = err instanceof Error ? err : new Error(String(err));
  send('Worker error', `Error in the simulation: ${e.message}`,
    `**Error:** ${e.message}\n\n\`\`\`\n${e.stack ?? '(no stack)'}\n\`\`\`\n\n${context()}`, true);
}

/** Report triggered by the main thread (e.g. an error there) – the worker adds trail and save game. */
export function reportFromMain(kind: string, title: string, details: string): void {
  send(kind, title, `${details}\n\n${context()}`, true);
}

function check(): void {
  // Tab in the background: heartbeats arrive throttled (about once a minute) – that's not a hang.
  if (!lastBeat || hangReported || busy || info?.hidden) return;
  // An open confirmation dialog is waiting for the player – that's not a hang.
  if (mainTrail.openStep()?.startsWith('Dialog')) return;
  const now = Date.now();
  if (now - idleSince < GRACE_MS) return;
  const silent = now - lastBeat;
  if (silent < HANG_MS) return;
  hangReported = now;
  const open = mainTrail.openStep();
  const where = open
    ? `**Probably hanging here:** "${open}" (begun, not finished).`
    : '**No open step** – probably while drawing (Pixi), in an input without a trail, or in a loop between two steps.';
  send('Hang', `Main thread not responding (for ${(silent / 1000).toFixed(0)} s)`,
    `**What happened:** The main thread has not sent a heartbeat for ${(silent / 1000).toFixed(0)} s – the browser then reports "Page unresponsive".\n\n${where}\n\n${context()}`, true);
}

function context(): string {
  const now = Date.now();
  const i = info;
  const view = i
    ? `- Map view: ${i.graphics}, zoom ${i.zoom.toFixed(2)}, ${i.fps} fps\n- Graphics: ${i.gpu}\n- Memory (JS heap): ${i.memoryMb === null ? 'unknown' : `${i.memoryMb} MB`}\n- Open panels: ${i.openPanels || 'none'}\n- Selected unit: ${i.selectedUnit >= 0 ? i.selectedUnit : 'none'}`
    : '- (no heartbeat received yet)';
  return `### Game\n\n- Game version: ${__APP_VERSION__} (git revision the dev server was running)\n${ctx?.summary() ?? '- no game'}\n\n### Rendering (last heartbeat)\n\n${view}\n\n` +
    `### Last steps of the main thread (newest at the bottom)\n\n${mainTrail.markdown(now)}\n\n` +
    `### Last steps of the worker (newest at the bottom)\n\n${workerTrail.markdown(now, 20)}\n`;
}

function send(kind: string, title: string, markdown: string, withSave: boolean): void {
  let save: string | undefined;
  if (withSave) {
    try {
      save = ctx?.save() ?? undefined;
    } catch {
      // Save game not available – send the report anyway
    }
  }
  fetch('/__diag/report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, title, markdown, save }),
  }).catch(() => {
    // No dev server (e.g. published build) – then only in the console.
    console.warn(`[Crash log] ${title}\n${markdown}`);
  });
}
