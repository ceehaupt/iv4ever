import type { Crumb, DiagInfo, ToWorker } from '../protocol';
import { Trail } from './trail';

/**
 * Crash log, main thread side. Larger pieces of work are bracketed with track(); every step goes
 * straight to the worker (which as a watchdog detects and reports a hang, see worker/watchdog.ts).
 * Errors, long tasks and a worker that no longer responds are reported from here.
 * Reports end up in logs/CRASH.md via the dev server.
 */

/** If the worker doesn't answer a command for this long, it counts as hung. */
const WORKER_STUCK_MS = 30_000;
/** From this duration on, a main thread task is reported as a "short hang" (below that only noted). */
const FREEZE_REPORT_MS = 2000;
const LONG_TASK_NOTE_MS = 250;

let worker: Worker | null = null;
const FALLBACK: DiagInfo = { graphics: '?', zoom: 1, memoryMb: null, openPanels: '', selectedUnit: -1, hidden: false, fps: 0, gpu: '?' };
let info: () => DiagInfo = () => FALLBACK;
const mainTrail = new Trail(80);
const workerTrail = new Trail(40);
let pendingSince = 0;
/** Time windows of open dialogs (performance.now) – they block the main thread but are not a hang. */
const dialogs: { start: number; end: number }[] = [];
let workerStuckReported = false;
const lastReport = new Map<string, number>();

export function initDiag(w: Worker, getInfo: () => Omit<DiagInfo, 'hidden'>): void {
  worker = w;
  info = () => ({ ...getInfo(), hidden: document.hidden });
  setInterval(beat, 1000);
  // Report visibility immediately: in the background the watchdog sleeps (throttled timers are not a hang).
  document.addEventListener('visibilitychange', beat);
  window.addEventListener('error', (e) => reportError('Error', e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => reportError('Error (promise)', e.reason));
  // The worker itself crashed (script error on load or similar) – it can no longer report anything.
  w.addEventListener('error', (e) => direct('Worker crashed', `Worker error: ${e.message}`, `**Error:** ${e.message} (${e.filename}:${e.lineno})`));
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const ms = Math.round(entry.duration);
        const from = entry.startTime;
        const to = entry.startTime + entry.duration;
        if (dialogs.some((d) => d.start < to && d.end > from)) continue; // a dialog was waiting for the player
        if (ms >= FREEZE_REPORT_MS) {
          const open = mainTrail.openStep();
          direct('Short hang', `Main thread blocked for ${(ms / 1000).toFixed(1)} s`,
            `**What happened:** A main thread task ran for ${ms} ms in one go (then things continued).\n\n` +
            `Last begun: ${open ? `"${open}"` : 'unknown (see trail)'}.`);
        } else if (ms >= LONG_TASK_NOTE_MS) {
          note(`⚠ long task ${ms} ms`);
        }
      }
    }).observe({ type: 'longtask', buffered: false });
  } catch {
    // longtask is not available in every browser
  }
}

function post(msg: ToWorker): void {
  worker?.postMessage(msg);
}

function crumb(name: string, phase: Crumb['phase'], ms?: number): void {
  const c: Crumb = { at: Date.now(), name, phase, ms };
  mainTrail.add(c);
  post({ type: 'diagCrumb', crumb: c });
}

/** Confirmation dialog – noted in the trail as "Dialog" so the waiting time does not count as a hang. */
export function confirmDialog(text: string): boolean {
  const name = `Dialog: ${text.slice(0, 40)}`;
  crumb(name, 'begin');
  const start = performance.now();
  try {
    return window.confirm(text);
  } finally {
    const end = performance.now();
    dialogs.push({ start, end });
    if (dialogs.length > 20) dialogs.shift();
    crumb(name, 'end', end - start);
  }
}

/** Report an anomaly that is not a code error (e.g. graphics). */
export function reportIssue(kind: string, title: string, details: string): void {
  direct(kind, title, details);
}

/** Single event in the trail. */
export function note(name: string): void {
  crumb(name, 'note');
}

/** Bracket a piece of work: begin and end (with duration) go into the trail – if it hangs, it stays "open". */
export function track<T>(name: string, fn: () => T): T {
  crumb(name, 'begin');
  const t0 = performance.now();
  try {
    return fn();
  } finally {
    crumb(name, 'end', performance.now() - t0);
  }
}

/** The worker's trail (arrives with its messages). */
export function onWorkerCrumb(c: Crumb): void {
  workerTrail.add(c);
}

/** A task to the worker is on its way, or an answer has arrived. */
export function workerRequested(): void {
  if (!pendingSince) pendingSince = Date.now();
}

export function workerAnswered(): void {
  pendingSince = 0;
  workerStuckReported = false;
}

function beat(): void {
  let i: DiagInfo;
  try {
    i = info();
  } catch {
    i = FALLBACK;
  }
  post({ type: 'diagBeat', at: Date.now(), info: i });
  if (pendingSince && !workerStuckReported && Date.now() - pendingSince > WORKER_STUCK_MS) {
    workerStuckReported = true;
    const open = workerTrail.openStep();
    direct('Worker hangs', `Simulation has not responded for ${Math.round((Date.now() - pendingSince) / 1000)} s`,
      `**What happened:** The worker (simulation, AI) has not answered a task for a long time. The UI keeps running.\n\n` +
      `**Probably hanging here:** ${open ? `"${open}"` : 'unknown'}.`);
  }
}

/** JS heap memory in MB (Chromium only), otherwise null. */
export function memoryMb(): number | null {
  const m = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  return m ? Math.round(m.usedJSHeapSize / 1048576) : null;
}

function throttled(kind: string): boolean {
  const now = Date.now();
  if (now - (lastReport.get(kind) ?? 0) < 30_000) return true;
  lastReport.set(kind, now);
  return false;
}

function reportError(kind: string, err: unknown): void {
  if (throttled(kind)) return;
  const e = err instanceof Error ? err : new Error(String(err));
  const details = `**Error in the main thread:** ${e.message}\n\n\`\`\`\n${e.stack ?? '(no stack)'}\n\`\`\``;
  // Via the worker so the save game and its trail are included; the main thread is still running after all.
  post({ type: 'diagReport', kind, title: `Error: ${e.message}`, details });
}

/** Report directly from the main thread (when the worker can't help). */
function direct(kind: string, title: string, details: string): void {
  if (throttled(kind)) return;
  const now = Date.now();
  let i: DiagInfo;
  try {
    i = info();
  } catch {
    i = FALLBACK;
  }
  const markdown = `${details}\n\n- Game version: ${__APP_VERSION__}\n\n### Rendering\n\n- Map view: ${i.graphics}, zoom ${i.zoom.toFixed(2)}, ${i.fps} fps\n- Graphics: ${i.gpu}\n` +
    `- Memory (JS heap): ${i.memoryMb === null ? 'unknown' : `${i.memoryMb} MB`}\n- Open panels: ${i.openPanels || 'none'}\n\n` +
    `### Last steps of the main thread (newest at the bottom)\n\n${mainTrail.markdown(now)}\n\n` +
    `### Last steps of the worker (newest at the bottom)\n\n${workerTrail.markdown(now, 20)}\n`;
  fetch('/__diag/report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, title, markdown }),
  }).catch(() => console.warn(`[Crash log] ${title}\n${markdown}`));
}
