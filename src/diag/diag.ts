import type { Crumb, DiagInfo, ToWorker } from '../protocol';
import { Trail } from './trail';

/**
 * Absturzprotokoll, Hauptthread-Seite. Größere Arbeiten werden mit track() umklammert; jeder Schritt geht
 * sofort an den Worker (der als Wachhund einen Hänger erkennt und meldet, siehe worker/watchdog.ts).
 * Fehler, lange Aufgaben und ein nicht mehr antwortender Worker werden von hier gemeldet.
 * Berichte landen über den Dev-Server in logs/ABSTURZ.md.
 */

/** Antwortet der Worker so lange nicht auf einen Befehl, gilt er als hängend. */
const WORKER_STUCK_MS = 30_000;
/** Ab dieser Dauer wird eine Aufgabe des Hauptthreads als „kurzer Hänger“ gemeldet (darunter nur vermerkt). */
const FREEZE_REPORT_MS = 2000;
const LONG_TASK_NOTE_MS = 250;

let worker: Worker | null = null;
const FALLBACK: DiagInfo = { graphics: '?', zoom: 1, memoryMb: null, openPanels: '', selectedUnit: -1, hidden: false, fps: 0, gpu: '?' };
let info: () => DiagInfo = () => FALLBACK;
const mainTrail = new Trail(80);
const workerTrail = new Trail(40);
let pendingSince = 0;
/** Zeitfenster offener Dialoge (performance.now) – blockieren den Hauptthread, sind aber kein Hänger. */
const dialogs: { start: number; end: number }[] = [];
let workerStuckReported = false;
const lastReport = new Map<string, number>();

export function initDiag(w: Worker, getInfo: () => Omit<DiagInfo, 'hidden'>): void {
  worker = w;
  info = () => ({ ...getInfo(), hidden: document.hidden });
  setInterval(beat, 1000);
  // Sichtbarkeit sofort melden: Im Hintergrund schläft der Wachhund (gedrosselte Zeitgeber sind kein Hänger).
  document.addEventListener('visibilitychange', beat);
  window.addEventListener('error', (e) => reportError('Fehler', e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => reportError('Fehler (Promise)', e.reason));
  // Der Worker selbst ist abgestürzt (Skriptfehler beim Laden o. Ä.) – er kann nichts mehr melden.
  w.addEventListener('error', (e) => direct('Worker abgestürzt', `Worker-Fehler: ${e.message}`, `**Fehler:** ${e.message} (${e.filename}:${e.lineno})`));
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const ms = Math.round(entry.duration);
        const from = entry.startTime;
        const to = entry.startTime + entry.duration;
        if (dialogs.some((d) => d.start < to && d.end > from)) continue; // Dialog wartete auf den Spieler
        if (ms >= FREEZE_REPORT_MS) {
          const open = mainTrail.openStep();
          direct('Kurzer Hänger', `Hauptthread ${(ms / 1000).toFixed(1)} s blockiert`,
            `**Was passiert ist:** Eine Aufgabe des Hauptthreads lief ${ms} ms am Stück (danach ging es weiter).\n\n` +
            `Zuletzt begonnen: ${open ? `„${open}“` : 'unbekannt (siehe Spur)'}.`);
        } else if (ms >= LONG_TASK_NOTE_MS) {
          note(`⚠ lange Aufgabe ${ms} ms`);
        }
      }
    }).observe({ type: 'longtask', buffered: false });
  } catch {
    // longtask gibt es nicht in jedem Browser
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

/** Bestätigungsdialog – in der Spur als „Dialog“ vermerkt, damit die Wartezeit nicht als Hänger zählt. */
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

/** Auffälligkeit melden, die kein Fehler im Code ist (z. B. Grafik). */
export function reportIssue(kind: string, title: string, details: string): void {
  direct(kind, title, details);
}

/** Einzelereignis in der Spur. */
export function note(name: string): void {
  crumb(name, 'note');
}

/** Arbeit umklammern: Beginn und Ende (mit Dauer) landen in der Spur – hängt sie, bleibt sie „offen“. */
export function track<T>(name: string, fn: () => T): T {
  crumb(name, 'begin');
  const t0 = performance.now();
  try {
    return fn();
  } finally {
    crumb(name, 'end', performance.now() - t0);
  }
}

/** Spur des Workers (kommt mit seinen Nachrichten). */
export function onWorkerCrumb(c: Crumb): void {
  workerTrail.add(c);
}

/** Ein Auftrag an den Worker ist unterwegs bzw. eine Antwort ist da. */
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
    direct('Worker hängt', `Simulation antwortet seit ${Math.round((Date.now() - pendingSince) / 1000)} s nicht`,
      `**Was passiert ist:** Der Worker (Simulation, KI) hat auf einen Auftrag lange nicht geantwortet. Die Oberfläche läuft weiter.\n\n` +
      `**Vermutlich hängt er hier:** ${open ? `„${open}“` : 'unbekannt'}.`);
  }
}

/** Speicher des JS-Heaps in MB (nur Chromium), sonst null. */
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
  const details = `**Fehler im Hauptthread:** ${e.message}\n\n\`\`\`\n${e.stack ?? '(kein Stack)'}\n\`\`\``;
  // Über den Worker, damit Spielstand und seine Spur dabei sind; der Hauptthread läuft ja noch.
  post({ type: 'diagReport', kind, title: `Fehler: ${e.message}`, details });
}

/** Bericht direkt vom Hauptthread (wenn der Worker nicht helfen kann). */
function direct(kind: string, title: string, details: string): void {
  if (throttled(kind)) return;
  const now = Date.now();
  let i: DiagInfo;
  try {
    i = info();
  } catch {
    i = FALLBACK;
  }
  const markdown = `${details}\n\n- Spielversion: ${__APP_VERSION__}\n\n### Darstellung\n\n- Kartenansicht: ${i.graphics}, Zoom ${i.zoom.toFixed(2)}, ${i.fps} Bilder/s\n- Grafik: ${i.gpu}\n` +
    `- Speicher (JS-Heap): ${i.memoryMb === null ? 'unbekannt' : `${i.memoryMb} MB`}\n- Offene Fenster: ${i.openPanels || 'keine'}\n\n` +
    `### Letzte Schritte des Hauptthreads (neueste unten)\n\n${mainTrail.markdown(now)}\n\n` +
    `### Letzte Schritte des Workers (neueste unten)\n\n${workerTrail.markdown(now, 20)}\n`;
  fetch('/__diag/report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, title, markdown }),
  }).catch(() => console.warn(`[Absturzprotokoll] ${title}\n${markdown}`));
}
