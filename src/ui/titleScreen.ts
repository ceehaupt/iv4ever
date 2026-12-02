import type { SaveMeta } from '../sim/save';
import { saveButton } from './saveEntry';

export interface TitleHandlers {
  onNew: () => void;
  /** Online games (game server): my games, new game, joining. */
  onOnline: () => void;
  onLoad: (slot: string) => void;
  onImport: (text: string) => void;
  onHandbook: () => void;
  onSettings: () => void;
}

export interface TitleBackdrop {
  start(): void;
  stop(): void;
}

/** Title screen when the app opens: continue, new game, load, editor. */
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
        case 'online':
          h.onOnline();
          break;
        case 'load':
          this.savesEl.hidden = !this.savesEl.hidden;
          this.el.querySelector('[data-act="load"]')?.setAttribute('aria-expanded', String(!this.savesEl.hidden));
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
    document.body.classList.remove('in-game', 'hud-tools-open');
    this.el.hidden = false;
    this.backdrop?.start();
    this.render();
    if (document.getElementById('onlinepanel')?.hidden ?? true) {
      this.el.querySelector<HTMLElement>(this.continueBtn.hidden ? '[data-act="online"]' : '[data-act="continue"]')?.focus();
    }
  }

  hide(): void {
    document.body.classList.add('in-game');
    this.el.hidden = true;
    this.backdrop?.stop();
  }

  /** Invite links still land on the main menu, with a clear action to enter online play. */
  setOnlineEntry(label: string, detail = ''): void {
    this.el.querySelector<HTMLElement>('.title-online-label')!.textContent = label;
    this.el.querySelector<HTMLElement>('.title-online-detail')!.textContent = detail || 'Gather your players. Build a world together.';
  }

  /** Backdrop behind the menu (planet); runs only while the title screen is visible. */
  setBackdrop(b: TitleBackdrop | null): void {
    if (this.backdrop !== b) this.backdrop?.stop();
    this.backdrop = b;
    if (b && this.visible) b.start();
  }

  /** Save games from the worker: newest first; "Continue" loads it. */
  setSaves(saves: SaveMeta[]): void {
    this.saves = saves.slice().sort((a, b) => b.savedAt - a.savedAt);
    this.render();
  }

  private render(): void {
    const latest = this.saves[0];
    this.continueBtn.hidden = !latest;
    if (latest) this.continueBtn.querySelector('small')!.textContent = `${latest.label} · Turn ${latest.turn}`;
    this.savesEl.innerHTML = `${this.saves.length
      ? this.saves.map(saveButton).join('')
      : '<p>No save games yet.</p>'}
      <label class="filebtn">Load a save or scenario from file <input type="file" accept=".json,application/json" /></label>`;
  }
}
