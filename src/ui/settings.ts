import type { SoundSettings } from '../audio/sound';
import { KEY_ACTIONS, type KeyAction, keyLabel, type Keymap, keyOf } from './keymap';
import { COLORBLIND_COLORS, PLAYER_COLORS } from '../render/palette';
import { unitPortraitUrl } from '../render/unitPortrait';
import { UnitTypeId } from '../sim/rules/units';
import './settings.css';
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

const TAB_DETAILS: Record<SettingsTab, string> = {
  sound: 'Music & effects', game: 'Turns & guidance', display: 'Graphics & accessibility', keys: 'Make it your own',
};
const esc = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Settings dialog (⚙): sections as tabs, navigation on the left. */
export class SettingsPanel {
  private readonly el = document.getElementById('settingspanel')!;
  /** Last selected tab – kept when reopening. */
  private tab: SettingsTab = 'sound';

  /** Action for which a new key is currently expected. */
  private capturing: KeyAction | null = null;
  private keyNote = '';
  private returnFocus: HTMLElement | null = null;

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
        this.capturing = null;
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
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); this.hide(); return; }
      if (e.key === 'Tab') {
        const items = [...this.el.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"]), input:not(:disabled), select:not(:disabled), a[href], summary')].filter((x) => x.getClientRects().length);
        if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items[items.length - 1]?.focus(); }
        else if (!e.shiftKey && document.activeElement === items[items.length - 1]) { e.preventDefault(); items[0]?.focus(); }
      }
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
    this.syncControls();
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
    this.returnFocus?.focus({ preventScroll: true });
  }

  private startCapture(a: KeyAction): void {
    this.capturing = a;
    this.onCapture(true);
    const btn = this.el.querySelector<HTMLElement>(`[data-bind="${a}"]`);
    if (btn) {
      btn.textContent = 'Press a key…';
      btn.classList.add('is-capturing');
    }
    const note = this.el.querySelector('#keynote');
    if (note) note.textContent = 'Press the new key. Escape cancels without changing the binding.';
  }

  private unitPreview(): string {
    const palette = this.settings.colorblind ? COLORBLIND_COLORS : PLAYER_COLORS;
    return `<div class="settings-preview-units">${[[UnitTypeId.Settler, 'Settler'], [UnitTypeId.Scout, 'Scout'], [UnitTypeId.Warrior, 'Warrior']].map(([type, label], i) =>
      `<div><img src="${unitPortraitUrl(Number(type), this.settings.unitStyle, palette[i])}" alt="" /><span>${label}</span></div>`).join('')}</div>`;
  }

  private syncControls(): void {
    for (const name of ['master', 'sfx', 'music'] as const) {
      const value = Math.round(this.settings[name] * 100);
      const input = this.el.querySelector<HTMLInputElement>(`input[name="${name}"]`);
      input?.style.setProperty('--range-progress', `${value}%`);
      const output = this.el.querySelector<HTMLOutputElement>(`#settings-${name}-value`);
      if (output) output.value = `${value}%`;
    }
    const music = this.el.querySelector<HTMLInputElement>('input[name="music"]');
    if (music) { music.disabled = !this.settings.musicOn; music.closest('.settings-volume')?.classList.toggle('is-muted', !this.settings.musicOn); }
    const preview = this.el.querySelector('.settings-preview');
    const previewKey = `${this.settings.unitStyle}:${this.settings.colorblind}`;
    if (preview && preview.getAttribute('data-preview') !== previewKey) {
      preview.innerHTML = this.unitPreview();
      preview.setAttribute('data-preview', previewKey);
    }
  }

  show(): void {
    const wasOpen = this.open;
    const scroll = this.el.querySelector('.settings-pages')?.scrollTop ?? 0;
    if (!wasOpen) this.returnFocus = document.activeElement as HTMLElement | null;
    const s = this.settings;
    const range = (name: 'master' | 'sfx' | 'music', label: string, detail: string) =>
      `<div class="settings-volume${name === 'master' ? ' settings-master' : ''}"><div><label for="settings-${name}">${label}</label><output id="settings-${name}-value" for="settings-${name}">${Math.round(s[name] * 100)}%</output></div><p id="settings-${name}-hint">${detail}</p><input id="settings-${name}" aria-describedby="settings-${name}-hint" type="range" name="${name}" min="0" max="100" value="${Math.round(s[name] * 100)}" /></div>`;
    const check = (name: keyof Settings, label: string, detail: string) =>
      `<label class="settings-toggle-row" for="settings-${name}"><span class="settings-control-copy"><strong>${label}</strong><small id="settings-${name}-hint">${detail}</small></span><input id="settings-${name}" type="checkbox" role="switch" name="${name}" aria-describedby="settings-${name}-hint" ${s[name] ? 'checked' : ''} /><span class="settings-switch" aria-hidden="true"></span></label>`;
    const select = (name: keyof Settings, label: string, detail: string, values: readonly (readonly [string, string])[]) =>
      `<label class="settings-select-row" for="settings-${name}"><span class="settings-control-copy"><strong>${label}</strong><small id="settings-${name}-hint">${detail}</small></span><select id="settings-${name}" name="${name}" aria-describedby="settings-${name}-hint">${values.map(([value, text]) => `<option value="${value}"${s[name] === value ? ' selected' : ''}>${text}</option>`).join('')}</select></label>`;
    const tab = (t: SettingsTab, body: string) =>
      `<section id="settings-${t}" role="tabpanel" aria-labelledby="settings-tab-${t}" ${t === this.tab ? '' : 'hidden'}>${body}</section>`;
    this.el.innerHTML = `<div class="panel settings-box settings-tabs ui-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <header class="settings-header ui-header"><div class="settings-heading ui-heading"><svg aria-hidden="true" viewBox="0 0 32 32" fill="none"><path d="M4 8h24M4 16h24M4 24h24" stroke="currentColor" stroke-width="1.5"/><g fill="#101c2a" stroke="currentColor" stroke-width="1.5"><rect x="9" y="4" width="5" height="8" rx="2"/><rect x="20" y="12" width="5" height="8" rx="2"/><rect x="12" y="20" width="5" height="8" rx="2"/></g></svg><div><h2 id="settings-title">Settings</h2><p>Make yourself at home.</p></div></div><button type="button" class="settings-close ui-close" data-close aria-label="Close settings"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></button></header>
      <div class="settings-body">
      <nav class="ui-sidebar" role="tablist" aria-label="Sections" aria-orientation="${window.matchMedia('(max-width: 560px)').matches ? 'horizontal' : 'vertical'}">${TABS.map(([t, label]) => `<button type="button" role="tab"
        id="settings-tab-${t}" data-tab="${t}" aria-controls="settings-${t}" aria-selected="${t === this.tab}"
        tabindex="${t === this.tab ? 0 : -1}"><span>${label}</span><small>${TAB_DETAILS[t]}</small></button>`).join('')}<p class="settings-nav-note">Your preferences follow you<br />on this browser.</p></nav>
      <div class="settings-pages">
      ${tab('sound', `<div class="settings-page-heading"><h3>Sound</h3><p>Set the soundtrack to your next chapter.</p></div>
        ${range('master', 'Master volume', 'The overall volume of your game.')}
        <div class="settings-section-heading"><h4>Music & effects</h4></div>
        ${range('sfx', 'Sound effects', 'Orders, discoveries, battles, and the turn of an era.')}
        ${check('musicOn', 'Background music', 'A quiet soundtrack while you explore and build.')}
        ${range('music', 'Music volume', 'Adjust the music independently of sound effects.')}`)}
      ${tab('game', `<div class="settings-page-heading"><h3>Game</h3><p>A pace that works for you.</p></div>
        <div class="settings-section-heading"><h4>Turn flow</h4></div>
        ${check('autoEndTurn', 'End turn automatically', 'Advance when your units, cities, research, and offers need no attention.')}
        <div class="settings-callout"><strong>Pauses when you need to decide.</strong><p>Automatic turns wait for automated unit moves to finish. A unit needing orders, an idle city, a missing research goal, or an unanswered offer stops the turn. Open windows postpone it.</p></div>
        <div class="settings-section-heading"><h4>A helping hand</h4></div><div class="settings-tutorial"><div><strong>Find your footing</strong><p>Bring back the tutorial for a guided start.</p></div><button type="button" data-act="tutorial">Show tutorial again</button></div>`)}
      ${tab('display', `<div class="settings-page-heading"><h3>Display</h3><p>See your world the way you like it.</p></div>
        <div class="settings-section-heading"><h4>Your world</h4></div>
        ${select('graphics', 'Map detail', 'Choose a lighter map or richer satellite-style terrain.', [['simple', 'Simple · faster'], ['detailed', 'Detailed · satellite']])}
        ${select('graphicsQuality', 'Detailed map quality', 'Automatic quality adapts to your computer. Higher quality adds light, water glint and forest shadows.', [['auto', 'Automatic'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']])}
        ${select('unitStyle', 'Unit appearance', 'Choose how armies and civilians appear on the map.', [['lowpoly', '3D figures'], ['badge', 'Symbol badges']])}
        <div class="settings-preview" aria-label="Unit appearance preview">${this.unitPreview()}</div>
        ${select('animations', 'Animations', 'Set movement speed, or reduce motion throughout the game.', [['fast', 'Fast'], ['normal', 'Normal'], ['off', 'Off · reduced motion']])}
        ${check('titleGlobeOff', 'Simple menu background', 'Turn off the animated Earth to reduce graphics use.')}
        <div class="settings-section-heading"><h4>Readability & accessibility</h4></div>
        ${check('highContrast', 'High contrast', 'Stronger contrast for text, panels, and borders.')}
        ${check('largeText', 'Larger text', 'Increase the size of text and controls.')}
        ${check('colorblind', 'Distinct player colors', 'Use a palette designed for color vision deficiency.')}`)}
      ${tab('keys', `<div class="settings-page-heading"><h3>Key bindings</h3><p>Your orders, at your fingertips.</p></div>
        <div class="settings-keys-help"><p>Select a binding, then press its new key. If that key is already assigned, it moves to the new action.</p><button type="button" data-act="keys-reset">Default bindings</button></div>
        <p id="keynote" class="settings-keynote" role="status">${esc(this.keyNote || 'Select a binding to change it. Escape cancels while choosing a key.')}</p>
        <table class="keys">${[...new Set(KEY_ACTIONS.map((a) => a.group))].map((group) => `<tbody><tr class="settings-key-group"><th colspan="2" scope="colgroup">${group}</th></tr>${KEY_ACTIONS.filter((a) => a.group === group).map((a) => `<tr><th scope="row">${a.label}</th><td><button type="button" data-bind="${a.id}"
          aria-label="${esc(`${a.label}: ${this.keymap.keysOf(a.id).map(keyLabel).join(' or ') || 'no key'} – change`)}">${this.keymap.keysOf(a.id).map((key) => `<kbd>${esc(keyLabel(key))}</kbd>`).join(' ') || '<span>Unassigned</span>'}</button></td></tr>`).join('')}</tbody>`).join('')}</table>`)}

      </div></div>
      <footer class="settings-footer ui-footer"><span><i aria-hidden="true"></i>Changes apply immediately and save in this browser.</span><button type="button" data-close class="primary">Done</button></footer></div>`;
    this.el.hidden = false;
    this.syncControls();
    if (wasOpen) this.el.querySelector('.settings-pages')!.scrollTop = scroll;
    else this.el.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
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
    this.el.querySelector('.settings-pages')!.scrollTop = 0;
  }
}
