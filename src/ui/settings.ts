import type { SoundSettings } from '../audio/sound';
import { KEY_ACTIONS, type KeyAction, keyLabel, type Keymap, keyOf } from './keymap';
import type { QualitySetting } from '../render/quality';

/**
 * Settings – stored in the browser (localStorage, with a fallback if unavailable).
 */
export interface Settings extends SoundSettings {
  animations: 'fast' | 'normal' | 'off';
  highContrast: boolean;
  colorblind: boolean;
  largeText: boolean;
  tutorial: boolean;
  /** End the turn automatically as soon as no unit is waiting for orders after a command. */
  autoEndTurn: boolean;
  /** Map rendering: simple (fast) or detailed (satellite look, needs more graphics power). */
  graphics: 'simple' | 'detailed';
  /** Quality of the detailed view (render/quality.ts): auto adapts to the frame rate. */
  graphicsQuality: QualitySetting;
  /** Units as low-poly figures (default) or as badges with a symbol. */
  unitStyle: 'badge' | 'lowpoly';
  /** Turn off the rotating globe behind the main menu (plain dark background, saves graphics power). */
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
  graphicsQuality: 'auto',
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
    // The pixel figures no longer exist – switch a stored choice to low-poly.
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
    // Saving not possible (e.g. private mode) – settings apply to this session only.
  }
}

export type SettingsTab = 'sound' | 'game' | 'display' | 'keys';

const TABS: readonly [SettingsTab, string][] = [
  ['sound', 'Sound'], ['game', 'Game'], ['display', 'Display'], ['keys', 'Key bindings'],
];

/** Settings dialog (⚙): sections as tabs, navigation on the left. */
export class SettingsPanel {
  private readonly el = document.getElementById('settingspanel')!;
  /** Last selected tab – kept when reopening. */
  private tab: SettingsTab = 'sound';

  /** Action for which a new key is currently expected. */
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
        this.keyNote = 'Default bindings restored.';
        this.onCapture(false);
        this.show();
      }
    });
    // Grab the new key before the game sees it (capture phase).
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
        this.keyNote = `${label(action)}: ${keyLabel(key)}${lost ? ` (previously ${label(lost)})` : ''}`;
      } else this.keyNote = 'Cancelled.';
      this.onCapture(false);
      this.show();
      (this.el.querySelector(`[data-bind="${action}"]`) as HTMLElement | null)?.focus();
    }, true);
    // Arrow keys in the tab bar (as usual for tabs); Home/End jump to the edge.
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
    if (btn) btn.textContent = 'Press a key … (Esc cancels)';
    const note = this.el.querySelector('#keynote');
    if (note) note.textContent = 'Press the new key …';
  }

  show(): void {
    const s = this.settings;
    const range = (name: keyof Settings, label: string) =>
      `<label>${label} <input type="range" name="${name}" min="0" max="100" value="${Math.round((s[name] as number) * 100)}" /></label>`;
    const check = (name: keyof Settings, label: string) =>
      `<label class="check"><input type="checkbox" name="${name}" ${s[name] ? 'checked' : ''} /> ${label}</label>`;
    const tab = (t: SettingsTab, body: string) =>
      `<section id="settings-${t}" role="tabpanel" aria-labelledby="settings-tab-${t}" ${t === this.tab ? '' : 'hidden'}>${body}</section>`;
    this.el.innerHTML = `<div class="panel settings-box settings-tabs" role="dialog" aria-label="Settings">
      <header><h2>Settings</h2><button type="button" class="x" data-close aria-label="Close">✕</button></header>
      <div class="settings-body">
      <nav role="tablist" aria-label="Sections" aria-orientation="vertical">${TABS.map(([t, label]) => `<button type="button" role="tab"
        id="settings-tab-${t}" data-tab="${t}" aria-controls="settings-${t}" aria-selected="${t === this.tab}"
        tabindex="${t === this.tab ? 0 : -1}">${label}</button>`).join('')}</nav>
      <div class="settings-pages">
      ${tab('sound', `<h3>Sound</h3>
        ${range('master', 'Master')} ${range('sfx', 'Effects')} ${range('music', 'Music')} ${check('musicOn', 'Music on')}`)}
      ${tab('game', `<h3>Game</h3>
        ${check('autoEndTurn', 'End turn automatically')}
        <p class="hint">When there is nothing left to do, the turn ends by itself – after the last command and also at the start of a turn, once the moves of the automated units have been shown (one after another). It stops for a waiting unit, a city with nothing to build, a missing research goal or an open offer; open windows postpone the end of the turn.</p>
        <div><button type="button" data-act="tutorial">Show tutorial again</button></div>`)}
      ${tab('display', `<h3>Display</h3>
        <label>Map <select name="graphics">
          <option value="simple" ${s.graphics === 'simple' ? 'selected' : ''}>simple (fast)</option>
          <option value="detailed" ${s.graphics === 'detailed' ? 'selected' : ''}>detailed (satellite)</option>
        </select></label>
        <label>Quality (detailed map) <select name="graphicsQuality">
          <option value="auto" ${s.graphicsQuality === 'auto' ? 'selected' : ''}>automatic (adapts to the computer)</option>
          <option value="low" ${s.graphicsQuality === 'low' ? 'selected' : ''}>low (older computers)</option>
          <option value="medium" ${s.graphicsQuality === 'medium' ? 'selected' : ''}>medium</option>
          <option value="high" ${s.graphicsQuality === 'high' ? 'selected' : ''}>high (light, water glint, forest shadows)</option>
        </select></label>
        <label>Units <select name="unitStyle">
          <option value="lowpoly" ${s.unitStyle === 'lowpoly' ? 'selected' : ''}>3D figures (low-poly)</option>
          <option value="badge" ${s.unitStyle === 'badge' ? 'selected' : ''}>Badges with symbol</option>
        </select></label>
        <label>Animations <select name="animations">
          <option value="fast" ${s.animations === 'fast' ? 'selected' : ''}>fast</option>
          <option value="normal" ${s.animations === 'normal' ? 'selected' : ''}>normal</option>
          <option value="off" ${s.animations === 'off' ? 'selected' : ''}>off (reduced motion)</option>
        </select></label>
        ${check('titleGlobeOff', 'Turn off the 3D earth in the main menu')}
        ${check('highContrast', 'High contrast')} ${check('largeText', 'Large text')} ${check('colorblind', 'Colors for color vision deficiency')}`)}
      ${tab('keys', `<h3>Key bindings</h3>
        <p class="hint">Click an action, then press the new key. A key that is already in use is taken away from the other action.</p>
        <table class="keys">${KEY_ACTIONS.map((a) => `<tr><th scope="row">${a.label}</th><td><button type="button" data-bind="${a.id}"
          aria-label="${a.label}: ${this.keymap.keysOf(a.id).map(keyLabel).join(' or ') || 'no key'} – change">${this.keymap.keysOf(a.id).map(keyLabel).join(' / ') || '–'}</button></td></tr>`).join('')}</table>
        <p id="keynote" class="hint" role="status">${this.keyNote}</p>
        <div><button type="button" data-act="keys-reset">Default bindings</button></div>`)}
      </div></div>
    </div>`;
    this.el.hidden = false;
  }

  /** Switch tabs without rebuilding (focus and input are kept). */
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
