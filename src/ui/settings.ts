import type { SoundSettings } from '../audio/sound';
import { KEY_ACTIONS, type KeyAction, keyLabel, type Keymap, keyOf } from './keymap';

/**
 * Einstellungen – im Browser gespeichert (localStorage, mit Fallback, falls nicht verfügbar).
 */
export interface Settings extends SoundSettings {
  animations: 'fast' | 'normal' | 'off';
  highContrast: boolean;
  colorblind: boolean;
  largeText: boolean;
  tutorial: boolean;
  /** Runde automatisch beenden, sobald nach einem Befehl keine Einheit mehr auf Befehle wartet. */
  autoEndTurn: boolean;
  /** Kartendarstellung: einfach (schnell) oder detailliert (Satellitenbild-Anmutung, braucht mehr Grafikleistung). */
  graphics: 'simple' | 'detailed';
  /** Einheiten als Low-Poly-Figuren (Standard) oder als Plaketten mit Symbol. */
  unitStyle: 'badge' | 'lowpoly';
  /** Sich drehende Erde hinter dem Hauptmenü abschalten (schlichter dunkler Hintergrund, spart Grafikleistung). */
  titleGlobeOff: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  master: 0.7,
  sfx: 0.8,
  music: 0.35,
  musicOn: true,
  animations: 'normal',
  highContrast: false,
  colorblind: false,
  largeText: false,
  tutorial: true,
  autoEndTurn: false,
  graphics: 'simple',
  unitStyle: 'lowpoly',
  titleGlobeOff: false,
};

const KEY = 'iv4ever.settings';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const base = { ...DEFAULT_SETTINGS, animations: reduced ? 'off' : DEFAULT_SETTINGS.animations } as Settings;
    const s = raw ? { ...base, ...(JSON.parse(raw) as Partial<Settings>) } : base;
    // Die Pixelfiguren gibt es nicht mehr – gespeicherte Wahl auf Low-Poly umstellen.
    if ((s.unitStyle as string) === 'pixel') s.unitStyle = 'lowpoly';
    return s;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Speichern nicht möglich (z. B. privater Modus) – Einstellungen gelten nur für diese Sitzung.
  }
}

export type SettingsTab = 'sound' | 'game' | 'display' | 'keys';

const TABS: readonly [SettingsTab, string][] = [
  ['sound', 'Klang'], ['game', 'Spiel'], ['display', 'Darstellung'], ['keys', 'Tastenbelegung'],
];

/** Einstellungsdialog (⚙): Bereiche als Reiter, links die Navigation. */
export class SettingsPanel {
  private readonly el = document.getElementById('settingspanel')!;
  /** Zuletzt gewählter Reiter – bleibt beim erneuten Öffnen erhalten. */
  private tab: SettingsTab = 'sound';

  /** Aktion, für die gerade eine neue Taste erwartet wird. */
  private capturing: KeyAction | null = null;
  private keyNote = '';

  constructor(
    private settings: Settings,
    private readonly onChange: (s: Settings) => void,
    private readonly keymap: Keymap,
    private readonly onCapture: (capturing: boolean) => void,
  ) {
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === this.el || t.closest('[data-close]')) this.hide();
      const tab = t.closest<HTMLElement>('[data-tab]')?.dataset.tab as SettingsTab | undefined;
      if (tab) this.selectTab(tab);
      if (t.closest('[data-act="tutorial"]')) {
        this.update({ ...this.settings, tutorial: true });
        this.hide();
      }
      const bind = t.closest<HTMLElement>('[data-bind]');
      if (bind) this.startCapture(bind.dataset.bind as KeyAction);
      if (t.closest('[data-act="keys-reset"]')) {
        this.keymap.reset();
        this.keyNote = 'Standardbelegung wiederhergestellt.';
        this.onCapture(false);
        this.show();
      }
    });
    // Neue Taste abgreifen, bevor das Spiel sie sieht (Capture-Phase).
    window.addEventListener('keydown', (e) => {
      if (!this.capturing) return;
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const action = this.capturing;
      this.capturing = null;
      if (e.key !== 'Escape') {
        const key = keyOf(e);
        const lost = this.keymap.assign(action, key);
        const label = (a: KeyAction) => KEY_ACTIONS.find((x) => x.id === a)!.label;
        this.keyNote = `${label(action)}: ${keyLabel(key)}${lost ? ` (vorher ${label(lost)})` : ''}`;
      } else this.keyNote = 'Abgebrochen.';
      this.onCapture(false);
      this.show();
      (this.el.querySelector(`[data-bind="${action}"]`) as HTMLElement | null)?.focus();
    }, true);
    // Pfeiltasten in der Reiterleiste (wie bei Tabs üblich); Pos1/Ende springen an den Rand.
    this.el.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).getAttribute('role') !== 'tab') return;
      const at = TABS.findIndex(([t]) => t === this.tab);
      const next =
        e.key === 'ArrowDown' || e.key === 'ArrowRight' ? (at + 1) % TABS.length
        : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? (at - 1 + TABS.length) % TABS.length
        : e.key === 'Home' ? 0
        : e.key === 'End' ? TABS.length - 1
        : -1;
      if (next < 0) return;
      e.preventDefault();
      e.stopPropagation();
      this.selectTab(TABS[next][0], true);
    });
    this.el.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement | HTMLSelectElement;
      const k = t.name as keyof Settings;
      if (!k) return;
      const v = t instanceof HTMLInputElement && t.type === 'checkbox' ? t.checked : t instanceof HTMLInputElement && t.type === 'range' ? Number(t.value) / 100 : t.value;
      this.update({ ...this.settings, [k]: v } as Settings);
    });
  }

  private update(s: Settings): void {
    this.settings = s;
    saveSettings(s);
    this.onChange(s);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  toggle(): void {
    if (this.open) this.hide();
    else this.show();
  }

  hide(): void {
    this.el.hidden = true;
    if (this.capturing) {
      this.capturing = null;
      this.onCapture(false);
    }
  }

  private startCapture(a: KeyAction): void {
    this.capturing = a;
    this.onCapture(true);
    const btn = this.el.querySelector<HTMLElement>(`[data-bind="${a}"]`);
    if (btn) btn.textContent = 'Taste drücken … (Esc bricht ab)';
    const note = this.el.querySelector('#keynote');
    if (note) note.textContent = 'Neue Taste drücken …';
  }

  show(): void {
    const s = this.settings;
    const range = (name: keyof Settings, label: string) =>
      `<label>${label} <input type="range" name="${name}" min="0" max="100" value="${Math.round((s[name] as number) * 100)}" /></label>`;
    const check = (name: keyof Settings, label: string) =>
      `<label class="check"><input type="checkbox" name="${name}" ${s[name] ? 'checked' : ''} /> ${label}</label>`;
    const tab = (t: SettingsTab, body: string) =>
      `<section id="settings-${t}" role="tabpanel" aria-labelledby="settings-tab-${t}" ${t === this.tab ? '' : 'hidden'}>${body}</section>`;
    this.el.innerHTML = `<div class="panel settings-box settings-tabs" role="dialog" aria-label="Einstellungen">
      <header><h2>Einstellungen</h2><button type="button" class="x" data-close aria-label="Schließen">✕</button></header>
      <div class="settings-body">
      <nav role="tablist" aria-label="Bereiche" aria-orientation="vertical">${TABS.map(([t, label]) => `<button type="button" role="tab"
        id="settings-tab-${t}" data-tab="${t}" aria-controls="settings-${t}" aria-selected="${t === this.tab}"
        tabindex="${t === this.tab ? 0 : -1}">${label}</button>`).join('')}</nav>
      <div class="settings-pages">
      ${tab('sound', `<h3>Klang</h3>
        ${range('master', 'Gesamt')} ${range('sfx', 'Effekte')} ${range('music', 'Musik')} ${check('musicOn', 'Musik an')}`)}
      ${tab('game', `<h3>Spiel</h3>
        ${check('autoEndTurn', 'Runde automatisch beenden')}
        <p class="hint">Ist nichts mehr zu tun, endet die Runde von selbst – nach dem letzten Befehl und auch zu Rundenbeginn, sobald die Züge der automatischen Einheiten (nacheinander) zu sehen waren. Angehalten wird bei wartender Einheit, Stadt ohne Bauauftrag, fehlendem Forschungsziel oder offenem Angebot; offene Fenster schieben das Rundenende auf.</p>
        <div><button type="button" data-act="tutorial">Tutorial erneut zeigen</button></div>`)}
      ${tab('display', `<h3>Darstellung</h3>
        <label>Karte <select name="graphics">
          <option value="simple" ${s.graphics === 'simple' ? 'selected' : ''}>einfach (schnell)</option>
          <option value="detailed" ${s.graphics === 'detailed' ? 'selected' : ''}>detailliert (Satellit)</option>
        </select></label>
        <label>Einheiten <select name="unitStyle">
          <option value="lowpoly" ${s.unitStyle === 'lowpoly' ? 'selected' : ''}>3D-Figuren (Low-Poly)</option>
          <option value="badge" ${s.unitStyle === 'badge' ? 'selected' : ''}>Plaketten mit Symbol</option>
        </select></label>
        <label>Animationen <select name="animations">
          <option value="fast" ${s.animations === 'fast' ? 'selected' : ''}>schnell</option>
          <option value="normal" ${s.animations === 'normal' ? 'selected' : ''}>normal</option>
          <option value="off" ${s.animations === 'off' ? 'selected' : ''}>aus (reduzierte Bewegung)</option>
        </select></label>
        ${check('titleGlobeOff', '3D-Erde im Hauptmenü ausschalten')}
        ${check('highContrast', 'Hoher Kontrast')} ${check('largeText', 'Große Schrift')} ${check('colorblind', 'Farben für Farbsehschwäche')}`)}
      ${tab('keys', `<h3>Tastenbelegung</h3>
        <p class="hint">Aktion anklicken, dann die neue Taste drücken. Eine schon belegte Taste wird der anderen Aktion entzogen.</p>
        <table class="keys">${KEY_ACTIONS.map((a) => `<tr><th scope="row">${a.label}</th><td><button type="button" data-bind="${a.id}"
          aria-label="${a.label}: ${this.keymap.keysOf(a.id).map(keyLabel).join(' oder ') || 'keine Taste'} – ändern">${this.keymap.keysOf(a.id).map(keyLabel).join(' / ') || '–'}</button></td></tr>`).join('')}</table>
        <p id="keynote" class="hint" role="status">${this.keyNote}</p>
        <div><button type="button" data-act="keys-reset">Standardbelegung</button></div>`)}
      </div></div>
    </div>`;
    this.el.hidden = false;
  }

  /** Reiter wechseln, ohne neu aufzubauen (Fokus und Eingaben bleiben erhalten). */
  selectTab(t: SettingsTab, focus = false): void {
    this.tab = t;
    for (const b of this.el.querySelectorAll<HTMLElement>('[role="tab"]')) {
      const on = b.dataset.tab === t;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    }
    for (const p of this.el.querySelectorAll<HTMLElement>('[role="tabpanel"]')) p.hidden = p.id !== `settings-${t}`;
  }
}
