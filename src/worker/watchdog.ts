import { Trail } from '../diag/trail';
import type { Crumb, DiagInfo } from '../protocol';

/**
 * Wachhund für das Absturzprotokoll. Läuft im Worker, weil ein hängender Hauptthread selbst nichts
 * mehr aufschreiben kann: Der Hauptthread schickt jede Sekunde ein Lebenszeichen und vor jeder größeren
 * Arbeit einen Schritt seiner Spur. Bleibt das Lebenszeichen aus, schreibt der Worker einen Bericht
 * (Spur, Spielstand, Darstellung) an den Dev-Server (vite.config.ts → logs/ABSTURZ.md).
 */

/** Ab so langer Stille gilt der Hauptthread als hängend. */
const HANG_MS = 8000;
/** War der Worker selbst beschäftigt, kommen die Lebenszeichen verspätet an – so lange danach nicht urteilen. */
const GRACE_MS = 3000;

export interface WatchdogContext {
  /** Kurzbeschreibung des Spiels (Runde, Karte, Einheiten …) als Markdown-Zeilen. */
  summary(): string;
  /** Aktueller Spielstand als Text (zum Nachstellen), null = kein Spiel. */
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
    send('Erholung', `Hauptthread reagiert wieder (nach etwa ${secs} s)`, `Der Hänger von eben hat sich nach etwa ${secs} s von selbst gelöst.`, false);
    hangReported = 0;
  }
  void at;
}

/** Der Worker beginnt bzw. beendet eine Arbeit (für die Kulanzzeit und seine eigene Spur). */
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

/** Bericht über einen Fehler im Worker. */
export function reportWorkerError(err: unknown): void {
  const e = err instanceof Error ? err : new Error(String(err));
  send('Fehler im Worker', `Fehler in der Simulation: ${e.message}`,
    `**Fehler:** ${e.message}\n\n\`\`\`\n${e.stack ?? '(kein Stack)'}\n\`\`\`\n\n${context()}`, true);
}

/** Bericht, den der Hauptthread anstößt (z. B. Fehler dort) – der Worker legt Spur und Spielstand dazu. */
export function reportFromMain(kind: string, title: string, details: string): void {
  send(kind, title, `${details}\n\n${context()}`, true);
}

function check(): void {
  // Tab im Hintergrund: Lebenszeichen kommen gedrosselt (etwa minütlich) – das ist kein Hänger.
  if (!lastBeat || hangReported || busy || info?.hidden) return;
  // Ein offener Bestätigungsdialog wartet auf den Spieler – das ist kein Hänger.
  if (mainTrail.openStep()?.startsWith('Dialog')) return;
  const now = Date.now();
  if (now - idleSince < GRACE_MS) return;
  const silent = now - lastBeat;
  if (silent < HANG_MS) return;
  hangReported = now;
  const open = mainTrail.openStep();
  const where = open
    ? `**Vermutlich hängt er hier:** „${open}“ (begonnen, nicht beendet).`
    : '**Kein offener Schritt** – vermutlich beim Zeichnen (Pixi), in einer Eingabe ohne Spur oder in einer Schleife zwischen zwei Schritten.';
  send('Hänger', `Hauptthread reagiert nicht (seit ${(silent / 1000).toFixed(0)} s)`,
    `**Was passiert ist:** Der Hauptthread hat seit ${(silent / 1000).toFixed(0)} s kein Lebenszeichen gesendet – der Browser meldet dann „Seite reagiert nicht“.\n\n${where}\n\n${context()}`, true);
}

function context(): string {
  const now = Date.now();
  const i = info;
  const view = i
    ? `- Kartenansicht: ${i.graphics}, Zoom ${i.zoom.toFixed(2)}, ${i.fps} Bilder/s\n- Grafik: ${i.gpu}\n- Speicher (JS-Heap): ${i.memoryMb === null ? 'unbekannt' : `${i.memoryMb} MB`}\n- Offene Fenster: ${i.openPanels || 'keine'}\n- Ausgewählte Einheit: ${i.selectedUnit >= 0 ? i.selectedUnit : 'keine'}`
    : '- (noch kein Lebenszeichen erhalten)';
  return `### Spiel\n\n- Spielversion: ${__APP_VERSION__} (Git-Stand, mit dem der Dev-Server lief)\n${ctx?.summary() ?? '- kein Spiel'}\n\n### Darstellung (letztes Lebenszeichen)\n\n${view}\n\n` +
    `### Letzte Schritte des Hauptthreads (neueste unten)\n\n${mainTrail.markdown(now)}\n\n` +
    `### Letzte Schritte des Workers (neueste unten)\n\n${workerTrail.markdown(now, 20)}\n`;
}

function send(kind: string, title: string, markdown: string, withSave: boolean): void {
  let save: string | undefined;
  if (withSave) {
    try {
      save = ctx?.save() ?? undefined;
    } catch {
      // Spielstand nicht verfügbar – Bericht trotzdem schicken
    }
  }
  fetch('/__diag/report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, title, markdown, save }),
  }).catch(() => {
    // Kein Dev-Server (z. B. veröffentlichte Fassung) – dann nur in der Konsole.
    console.warn(`[Absturzprotokoll] ${title}\n${markdown}`);
  });
}
