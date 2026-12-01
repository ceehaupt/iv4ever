import type { SaveMeta } from '../sim/save';

export interface TitleHandlers {
  onNew: () => void;
  onLoad: (slot: string) => void;
  onImport: (text: string) => void;
  onHandbook: () => void;
  onSettings: () => void;
}

export interface TitleBackdrop {
  start(): void;
  stop(): void;
}

const esc =(t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** Startbildschirm beim Öffnen der App: Weiterspielen, neues Spiel, laden, Editor. */
export class TitleScreen {
  private readonly el = document.getElementById('title')!;
  private readonly continueBtn = this.el.querySelector<HTMLButtonElement>('[data-act="continue"]')!;
  private readonly savesEl = this.el.querySelector<HTMLElement>('.title-saves')!;
  private saves: SaveMeta[] = [];
  private backdrop: TitleBackdrop | null = null;

  constructor(h: TitleHandlers) {
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const slot = t.closest<HTMLElement>('[data-slot]')?.dataset.slot;
      if (slot) {
        h.onLoad(slot);
        return;
      }
      switch (t.closest<HTMLElement>('[data-act]')?.dataset.act) {
        case 'continue':
          if (this.saves[0]) h.onLoad(this.saves[0].slot);
          break;
        case 'new':
          h.onNew();
          break;
        case 'load':
          this.savesEl.hidden = !this.savesEl.hidden;
          break;
        case 'handbook':
          h.onHandbook();
          break;
        case 'settings':
          h.onSettings();
          break;
      }
    });
    this.el.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (!file) return;
      void file.text().then(h.onImport);
      input.value = '';
    });
  }

  get visible(): boolean {
    return !this.el.hidden;
  }

  show(): void {
    this.el.hidden = false;
    this.backdrop?.start();
    this.render();
    this.el.querySelector<HTMLElement>(this.continueBtn.hidden ? '[data-act="new"]' : '[data-act="continue"]')?.focus();
  }

  hide(): void {
    this.el.hidden = true;
    this.backdrop?.stop();
  }

  /** Kulisse hinter dem Menü (Planet); läuft nur, solange der Startbildschirm sichtbar ist. */
  setBackdrop(b: TitleBackdrop | null): void {
    if (this.backdrop !== b) this.backdrop?.stop();
    this.backdrop = b;
    if (b && this.visible) b.start();
  }

  /** Spielstände aus dem Worker: neuester zuerst; „Weiterspielen“ lädt ihn. */
  setSaves(saves: SaveMeta[]): void {
    this.saves = saves.slice().sort((a, b) => b.savedAt - a.savedAt);
    this.render();
  }

  private render(): void {
    const latest = this.saves[0];
    this.continueBtn.hidden = !latest;
    if (latest) this.continueBtn.querySelector('small')!.textContent = `${latest.label} · Runde ${latest.turn}`;
    const fmt = new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' });
    this.savesEl.innerHTML = `${this.saves.length
      ? this.saves.map((s) => `<button type="button" data-slot="${esc(s.slot)}"><strong>${esc(s.label)}</strong> · Runde ${s.turn}
          <small>${fmt.format(s.savedAt)} · ${esc(s.mapLabel)}</small></button>`).join('')
      : '<p>Keine Speicherstände vorhanden.</p>'}
      <label class="filebtn">📂 Spielstand oder Szenario aus Datei laden <input type="file" accept=".json,application/json" /></label>`;
  }
}
