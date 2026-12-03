import { type Lang, LANGS, lang, t } from '../i18n';
import { unitName } from '../i18n/rules';
import type { SoundSettings } from '../audio/sound';
import { KEY_ACTIONS, type KeyAction, keyLabel, type Keymap, keyOf } from './keymap';
import { COLORBLIND_COLORS, PLAYER_COLORS } from '../render/palette';
import { unitPortraitUrl } from '../render/unitPortrait';
import { UnitTypeId } from '../sim/rules/units';
import './settings.css';
import type { QualitySetting } from '../render/quality';
import type { UnitStyle } from '../render/unitAppearance';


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
  /** Show the optional upper-left summary of the latest turn's events. */
  showTurnEvents: boolean;
  /** Map rendering: simple (fast) or detailed (satellite look, needs more graphics power). */
  graphics: 'simple' | 'detailed';
  /** Quality of the detailed view (render/quality.ts): auto adapts to the frame rate. */
  graphicsQuality: QualitySetting;
  /** Classic sprite figures (default), live detailed meshes, or symbol badges. */
  unitStyle: UnitStyle;
  /** Turn off the rotating globe behind the main menu (plain dark background, saves graphics power). */
  titleGlobeOff: boolean;
  /** Language of the texts – stored by i18n (LANG_STORAGE), mirrored here for the panel; a change reloads the page (main.ts). */
  language: Lang;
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
  showTurnEvents: false,
  graphics: 'simple',
  graphicsQuality: 'auto',
  unitStyle: 'lowpoly',
  titleGlobeOff: false,
  language: 'en',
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
    return { ...s, language: lang() };
  } catch {
    return { ...DEFAULT_SETTINGS, language: lang() };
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

const TAB_IDS: readonly SettingsTab[] = ['sound', 'game', 'display', 'keys'];
/** Tabs with their labels in the current language. */
const TABS = (): readonly [SettingsTab, string][] => TAB_IDS.map((id) => [id, t(`settingsUi.tab.${id}`)] as const);
const tabDetail = (id: SettingsTab): string => t(`settingsUi.tabDetail.${id}`);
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
      const target = e.target as HTMLElement;
      if (target === this.el || target.closest('[data-close]')) this.hide();
      const tab = target.closest<HTMLElement>('[data-tab]')?.dataset.tab as SettingsTab | undefined;
      if (tab) this.selectTab(tab);
      if (target.closest('[data-act="tutorial"]')) {
        this.update({ ...this.settings, tutorial: true });
        this.hide();
      }
      const bind = target.closest<HTMLElement>('[data-bind]');
      if (bind) this.startCapture(bind.dataset.bind as KeyAction);
      if (target.closest('[data-act="keys-reset"]')) {
        this.capturing = null;
        this.keymap.reset();
        this.keyNote = t('settingsUi.keysRestored');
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
        this.keyNote = lost ? t('settingsUi.keyMovedFrom', { action: label(action), key: keyLabel(key), lost: label(lost) }) : t('settingsUi.keySet', { action: label(action), key: keyLabel(key) });
      } else this.keyNote = t('settingsUi.cancelled');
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
      const at = TAB_IDS.indexOf(this.tab);
      const next =
        e.key === 'ArrowDown' || e.key === 'ArrowRight' ? (at + 1) % TAB_IDS.length
        : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? (at - 1 + TAB_IDS.length) % TAB_IDS.length
        : e.key === 'Home' ? 0
        : e.key === 'End' ? TAB_IDS.length - 1
        : -1;
      if (next < 0) return;
      e.preventDefault();
      e.stopPropagation();
      this.selectTab(TAB_IDS[next], true);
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
      btn.textContent = t('settingsUi.pressKey');
      btn.classList.add('is-capturing');
    }
    const note = this.el.querySelector('#keynote');
    if (note) note.textContent = t('settingsUi.pressNewKey');
  }

  private unitPreview(): string {
    const palette = this.settings.colorblind ? COLORBLIND_COLORS : PLAYER_COLORS;
    return `<div class="settings-preview-units">${[UnitTypeId.Settler, UnitTypeId.Scout, UnitTypeId.Warrior].map((type, i) =>
      `<div><img src="${unitPortraitUrl(type, this.settings.unitStyle, palette[i])}" alt="" /><span>${esc(unitName(type))}</span></div>`).join('')}</div>`;
  }

  private syncControls(): void {
    for (const name of ['master', 'sfx', 'music'] as const) {
      const value = Math.round(this.settings[name] * 100);
      const input = this.el.querySelector<HTMLInputElement>(`input[name="${name}"]`);
      input?.style.setProperty('--range-progress', `${value}%`);
      const output = this.el.querySelector<HTMLOutputElement>(`#settings-${name}-value`);
      if (output) output.value = t('ui.percent', { n: value });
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
      `<div class="settings-volume${name === 'master' ? ' settings-master' : ''}"><div><label for="settings-${name}">${esc(label)}</label><output id="settings-${name}-value" for="settings-${name}">${esc(t('ui.percent', { n: Math.round(s[name] * 100) }))}</output></div><p id="settings-${name}-hint">${esc(detail)}</p><input id="settings-${name}" aria-describedby="settings-${name}-hint" type="range" name="${name}" min="0" max="100" value="${Math.round(s[name] * 100)}" /></div>`;
    const check = (name: keyof Settings, label: string, detail: string) =>
      `<label class="settings-toggle-row" for="settings-${name}"><span class="settings-control-copy"><strong>${esc(label)}</strong><small id="settings-${name}-hint">${esc(detail)}</small></span><input id="settings-${name}" type="checkbox" role="switch" name="${name}" aria-describedby="settings-${name}-hint" ${s[name] ? 'checked' : ''} /><span class="settings-switch" aria-hidden="true"></span></label>`;
    const select = (name: keyof Settings, label: string, detail: string, values: readonly (readonly [string, string])[]) =>
      `<label class="settings-select-row" for="settings-${name}"><span class="settings-control-copy"><strong>${esc(label)}</strong><small id="settings-${name}-hint">${esc(detail)}</small></span><select id="settings-${name}" name="${name}" aria-describedby="settings-${name}-hint">${values.map(([value, text]) => `<option value="${value}"${s[name] === value ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;
    const tab = (id: SettingsTab, body: string) =>
      `<section id="settings-${id}" role="tabpanel" aria-labelledby="settings-tab-${id}" ${id === this.tab ? '' : 'hidden'}>${body}</section>`;
    this.el.innerHTML = `<div class="panel settings-box settings-tabs ui-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <header class="settings-header ui-header"><div class="settings-heading ui-heading"><svg aria-hidden="true" viewBox="0 0 32 32" fill="none"><path d="M4 8h24M4 16h24M4 24h24" stroke="currentColor" stroke-width="1.5"/><g fill="#101c2a" stroke="currentColor" stroke-width="1.5"><rect x="9" y="4" width="5" height="8" rx="2"/><rect x="20" y="12" width="5" height="8" rx="2"/><rect x="12" y="20" width="5" height="8" rx="2"/></g></svg><div><h2 id="settings-title">${esc(t('ui.settings'))}</h2><p>${esc(t('settingsUi.subtitle'))}</p></div></div><button type="button" class="settings-close ui-close" data-close aria-label="${esc(t('settingsUi.close'))}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></button></header>
      <div class="settings-body">
      <nav class="ui-sidebar" role="tablist" aria-label="${esc(t('settingsUi.sections'))}" aria-orientation="${window.matchMedia('(max-width: 560px)').matches ? 'horizontal' : 'vertical'}">${TABS().map(([id, label]) => `<button type="button" role="tab"
        id="settings-tab-${id}" data-tab="${id}" aria-controls="settings-${id}" aria-selected="${id === this.tab}"
        tabindex="${id === this.tab ? 0 : -1}"><span>${esc(label)}</span><small>${esc(tabDetail(id))}</small></button>`).join('')}<p class="settings-nav-note">${t('settingsUi.navNoteHtml')}</p></nav>
      <div class="settings-pages">
      ${tab('sound', `<div class="settings-page-heading"><h3>${esc(t('settingsUi.tab.sound'))}</h3><p>${esc(t('settingsUi.soundSub'))}</p></div>
        ${range('master', t('settingsUi.master'), t('settingsUi.masterDetail'))}
        <div class="settings-section-heading"><h4>${esc(t('settingsUi.tabDetail.sound'))}</h4></div>
        ${range('sfx', t('settingsUi.sfx'), t('settingsUi.sfxDetail'))}
        ${check('musicOn', t('settingsUi.music'), t('settingsUi.musicDetail'))}
        ${range('music', t('settingsUi.musicVolume'), t('settingsUi.musicVolumeDetail'))}`)}
      ${tab('game', `<div class="settings-page-heading"><h3>${esc(t('settingsUi.tab.game'))}</h3><p>${esc(t('settingsUi.gameSub'))}</p></div>
        <div class="settings-section-heading"><h4>${esc(t('settingsUi.turnFlow'))}</h4></div>
        ${check('autoEndTurn', t('settingsUi.autoEnd'), t('settingsUi.autoEndDetail'))}
        ${check('showTurnEvents', t('settingsUi.turnEvents'), t('settingsUi.turnEventsDetail'))}
        <div class="settings-callout"><strong>${esc(t('settingsUi.pauses'))}</strong><p>${esc(t('settingsUi.pausesText'))}</p></div>
        <div class="settings-section-heading"><h4>${esc(t('settingsUi.helpingHand'))}</h4></div><div class="settings-tutorial"><div><strong>${esc(t('settingsUi.footing'))}</strong><p>${esc(t('settingsUi.footingText'))}</p></div><button type="button" data-act="tutorial">${esc(t('settingsUi.showTutorial'))}</button></div>`)}
      ${tab('display', `<div class="settings-page-heading"><h3>${esc(t('settingsUi.tab.display'))}</h3><p>${esc(t('settingsUi.displaySub'))}</p></div>
        ${select('language', t('settings.language'), t('settings.languageDetail'), LANGS.map((l) => [l.id, l.name] as const))}
        <div class="settings-section-heading"><h4>${esc(t('newGame.world'))}</h4></div>
        ${select('graphics', t('settingsUi.mapDetail'), t('settingsUi.mapDetailText'), [['simple', t('settingsUi.simple')], ['detailed', t('settingsUi.detailed')]])}
        ${select('graphicsQuality', t('settingsUi.quality'), t('settingsUi.qualityText'), [['auto', t('settingsUi.auto')], ['low', t('online.low')], ['medium', t('settingsUi.medium')], ['high', t('online.high')]])}
        ${select('unitStyle', t('settingsUi.unitStyle'), t('settingsUi.unitStyleText'), [['lowpoly', t('settingsUi.figures')], ['detailed', t('settingsUi.detailedFigures')], ['badge', t('settingsUi.badges')]])}
        <div class="settings-preview" aria-label="${esc(t('settingsUi.previewAria'))}">${this.unitPreview()}</div>
        ${select('animations', t('settingsUi.animations'), t('settingsUi.animationsText'), [['fast', t('settingsUi.fast')], ['normal', t('online.normal')], ['off', t('settingsUi.off')]])}
        ${check('titleGlobeOff', t('settingsUi.simpleMenu'), t('settingsUi.simpleMenuText'))}
        <div class="settings-section-heading"><h4>${esc(t('settingsUi.readability'))}</h4></div>
        ${check('highContrast', t('settingsUi.highContrast'), t('settingsUi.highContrastText'))}
        ${check('largeText', t('settingsUi.largeText'), t('settingsUi.largeTextText'))}
        ${check('colorblind', t('settingsUi.colorblind'), t('settingsUi.colorblindText'))}`)}
      ${tab('keys', `<div class="settings-page-heading"><h3>${esc(t('settingsUi.tab.keys'))}</h3><p>${esc(t('settingsUi.keysSub'))}</p></div>
        <div class="settings-keys-help"><p>${esc(t('settingsUi.keysHelp'))}</p><button type="button" data-act="keys-reset">${esc(t('settingsUi.keysDefault'))}</button></div>
        <p id="keynote" class="settings-keynote" role="status">${esc(this.keyNote || t('settingsUi.keysNote'))}</p>
        <table class="keys">${[...new Set(KEY_ACTIONS.map((a) => a.group))].map((group) => `<tbody><tr class="settings-key-group"><th colspan="2" scope="colgroup">${esc(group)}</th></tr>${KEY_ACTIONS.filter((a) => a.group === group).map((a) => `<tr><th scope="row">${esc(a.label)}</th><td><button type="button" data-bind="${a.id}"
          aria-label="${esc(t('settingsUi.bindAria', { action: a.label, keys: this.keymap.keysOf(a.id).map(keyLabel).join(t('settingsUi.or')) || t('settingsUi.noKey') }))}">${this.keymap.keysOf(a.id).map((key) => `<kbd>${esc(keyLabel(key))}</kbd>`).join(' ') || `<span>${esc(t('settingsUi.unassigned'))}</span>`}</button></td></tr>`).join('')}</tbody>`).join('')}</table>`)}

      </div></div>
      <footer class="settings-footer ui-footer"><span><i aria-hidden="true"></i>${esc(t('settingsUi.footer'))}</span><button type="button" data-close class="primary">${esc(t('settingsUi.done'))}</button></footer></div>`;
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
