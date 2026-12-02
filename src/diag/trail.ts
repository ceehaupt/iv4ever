import type { Crumb } from '../protocol';

/**
 * Trail of the last steps for the crash log. Identical consecutive steps are
 * merged (count, longest duration); a step that was begun but not finished stays "open" –
 * in a hang that is almost always where it hangs.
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

  /** Last step begun but not finished (null = none open). */
  openStep(): string | null {
    for (let k = this.entries.length - 1; k >= 0; k--) if (this.entries[k].open) return this.entries[k].name;
    return null;
  }

  /** Markdown list, newest at the bottom; times relative to now. */
  markdown(now: number, max = 40): string {
    const rows = this.entries.slice(-max).map((e) => {
      const ago = ((now - e.at) / 1000).toFixed(1);
      const count = e.count > 1 ? ` ×${e.count}` : '';
      const ms = e.maxMs ? ` (longest ${Math.round(e.maxMs)} ms)` : '';
      const flag = e.open ? ' **◀ begun, not finished**' : '';
      return `- ${ago} s ago: ${e.note ? '' : '▶ '}${e.name}${count}${ms}${flag}`;
    });
    return rows.length ? rows.join('\n') : '- (no entries)';
  }
}
