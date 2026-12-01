import type { Crumb } from '../protocol';

/**
 * Spur der letzten Schritte für das Absturzprotokoll. Gleiche Schritte hintereinander werden
 * zusammengefasst (Anzahl, längste Dauer); ein begonnener, nicht beendeter Schritt bleibt „offen“ –
 * bei einem Hänger ist das in aller Regel die Stelle, an der es hängt.
 */
interface Entry {
  name: string;
  at: number;
  count: number;
  maxMs: number;
  open: boolean;
  note: boolean;
}

export class Trail {
  private readonly entries: Entry[] = [];

  constructor(private readonly size = 60) {}

  add(c: Crumb): void {
    const last = this.entries[this.entries.length - 1];
    if (c.phase === 'end') {
      for (let k = this.entries.length - 1; k >= 0; k--) {
        const e = this.entries[k];
        if (e.name === c.name && e.open) {
          e.open = false;
          e.maxMs = Math.max(e.maxMs, c.ms ?? 0);
          return;
        }
      }
      return;
    }
    if (c.phase === 'begin' && last && last.name === c.name && !last.note && !last.open) {
      last.open = true;
      last.count++;
      last.at = c.at;
      return;
    }
    if (c.phase === 'note' && last && last.name === c.name && last.note) {
      last.count++;
      last.at = c.at;
      return;
    }
    this.entries.push({ name: c.name, at: c.at, count: 1, maxMs: 0, open: c.phase === 'begin', note: c.phase === 'note' });
    if (this.entries.length > this.size) this.entries.shift();
  }

  /** Zuletzt begonnener, nicht beendeter Schritt (null = keiner offen). */
  openStep(): string | null {
    for (let k = this.entries.length - 1; k >= 0; k--) if (this.entries[k].open) return this.entries[k].name;
    return null;
  }

  /** Markdown-Liste, neueste unten; Zeiten relativ zu now. */
  markdown(now: number, max = 40): string {
    const rows = this.entries.slice(-max).map((e) => {
      const ago = ((now - e.at) / 1000).toFixed(1);
      const count = e.count > 1 ? ` ×${e.count}` : '';
      const ms = e.maxMs ? ` (längstens ${Math.round(e.maxMs)} ms)` : '';
      const flag = e.open ? ' **◀ begonnen, nicht beendet**' : '';
      return `- vor ${ago} s: ${e.note ? '' : '▶ '}${e.name}${count}${ms}${flag}`;
    });
    return rows.length ? rows.join('\n') : '- (keine Einträge)';
  }
}
