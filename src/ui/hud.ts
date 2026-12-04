import { CITY_STATE_COUNTS, defaultCityStates } from '../sim/rules/cityStates';
import { t } from '../i18n';
import { difficultyName, improvementName, leaderName, peopleName, resourceKindName, resourceName, tileName } from '../i18n/rules';
import { civilizationPicker } from './civilizationPicker';
import type { NewGameOptions } from '../protocol';
import { type GameMap, type Knows, resourceActive, tileYields, touchesRiver } from '../sim/map';
import { IMPROVEMENTS, RESOURCE_IMPROVEMENT } from '../sim/rules/improvements';
import type { Climate, Elimination, MapScript, ResourceAmount, SeaLevel } from '../sim/mapgen';
import { cleanName, type Difficulty, DIFFICULTY_NAMES, PERSONAS, PLAYER_COLOR_COUNT } from '../sim/rules/leaders';

import { RESOURCES } from '../sim/rules/resources';
import { RIVER_DEFENSE, tileDefense, tileMoveCost } from '../sim/rules/terrain';

import { closeTooltips, installTooltips } from './tooltip';
import './newGame.css';

export { MAP_SIZES, type MapSize } from '../sim/mapSizes';
import { MAP_SIZES } from '../sim/mapSizes';

/** Name of a map size ("Standard") in the current language. */
export const mapSizeName = (key: string): string => t(`mapSize.${key as 'duel' | 'small' | 'standard' | 'large' | 'huge'}`);

/** Name of a map script ("Continents") in the current language. */
export const scriptName = (s: MapScript): string => t(`mapScript.${s}`);



const SCRIPTS = (): readonly [MapScript, string][] => (['continents', 'pangaea', 'archipelago'] as const).map((s) => [s, scriptName(s)]);
const LEVELS = (): readonly ['low' | 'normal' | 'high', string][] => [['low', t('newGame.low')], ['normal', t('newGame.normal')], ['high', t('newGame.high')]];
const SEA_LEVELS = (): readonly [SeaLevel, string][] => LEVELS();
const RESOURCE_AMOUNTS = (): readonly [ResourceAmount, string][] => LEVELS();
const CLIMATES = (): readonly [Climate, string][] => [['cool', t('newGame.cool')], ['temperate', t('newGame.temperate')], ['warm', t('newGame.warm')]];

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing in index.html`);
  return el as T;
}

/** Last chosen settings (civilization, leader, names, color) – prefilled for the next game. */
const SETUP_KEY = 'iv4ever-setup';
interface SetupMemory {
  leader?: number;
  ruler?: number;
  leaderName?: string;
  peopleName?: string;
  color?: number;
}

function fill(select: HTMLSelectElement, entries: readonly (readonly [string, string])[], selected: string): void {
  for (const [value, label] of entries) {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = label;
    o.selected = value === selected;
    select.append(o);
  }
}

/** Header bar (new game) and tile info. */
export class Hud {
  onNewMap: (options: NewGameOptions) => void = () => {};
  /** Dialog was closed without starting a game. */
  onDialogClosed: () => void = () => {};
  /** Asked before a new game; false cancels. */
  confirmDiscard: () => boolean | Promise<boolean> = () => true;

  private readonly size = $<HTMLSelectElement>('size');
  private readonly script = $<HTMLSelectElement>('script');
  private readonly sea = $<HTMLSelectElement>('sea');
  private readonly climate = $<HTMLSelectElement>('climate');
  private readonly resources = $<HTMLSelectElement>('resources');
  /** Map number of the running game (shown as a hint in the empty field). */
  private lastSeed: number | null = null;
  private readonly difficulty = $<HTMLSelectElement>('difficulty');
  private readonly elimination = $<HTMLSelectElement>('elimination');
  private readonly cityStates = $<HTMLInputElement>('citystates');
  private readonly cityStateCount = $<HTMLSelectElement>('citystatecount');
  private readonly peopleGrid = $('peoplegrid');
  private readonly peopleInfo = $('peopleinfo');
  private readonly leaderPick = $('leaderpick');
  private readonly peopleHead = $('peoplehead');
  private readonly leaderBioEl = $('leaderbio');
  private readonly colorPick = $('colorpick');
  private readonly leaderName = $<HTMLInputElement>('leadername');
  private readonly peopleName = $<HTMLInputElement>('peoplename');
  /** Chosen civilization (index in PERSONAS) or -1 = random. */
  private people = -1;
  /** Chosen leader (index in PERSONAS[people].leaders) or -1 = random. */
  private ruler = -1;
  /** Chosen color (palette slot) or -1 = the civilization's color. */
  private color = -1;
  private readonly mode = $<HTMLSelectElement>('mode');
  private readonly seed = $<HTMLInputElement>('seed');
  private readonly stats = $('stats');
  private readonly dialog = $('newgame');
  private readonly info = $('info');
  private pinned = -1;
  private returnFocus: HTMLElement | null = null;
  /** The player's technologies – affect the yields in the tile info. */
  knows: Knows = () => false;

  constructor() {
    fill(
      this.size,
      MAP_SIZES.map((s) => [s.key, t('newGame.sizeOption', { name: mapSizeName(s.key), n: s.players })] as const),
      'standard',
    );
    fill(this.script, SCRIPTS(), 'continents');
    fill(this.sea, SEA_LEVELS(), 'normal');
    fill(this.climate, CLIMATES(), 'temperate');
    fill(this.resources, RESOURCE_AMOUNTS(), 'normal');
    fill(this.difficulty, (Object.keys(DIFFICULTY_NAMES) as Difficulty[]).map((d) => [d, difficultyName(d)] as const), 'normal');
    this.restoreSetup();
    this.peopleGrid.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-people]');
      if (b) this.pickPeople(Number(b.dataset.people));
    });
    this.leaderPick.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ruler]');
      if (b) this.pickRuler(Number(b.dataset.ruler));
    });
    this.colorPick.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-color]');
      if (b) this.pickColor(Number(b.dataset.color));
    });
    // Arrow keys in the selection groups (like radio buttons).
    for (const [group, attr, pick] of [
      [this.peopleGrid, 'people', (v: number) => this.pickPeople(v)],
      [this.leaderPick, 'ruler', (v: number) => this.pickRuler(v)],
      [this.colorPick, 'color', (v: number) => this.pickColor(v)],
    ] as const) {
      group.addEventListener('keydown', (e) => {
        const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const items = [...group.querySelectorAll<HTMLElement>(`[data-${attr}]`)];
        const at = items.findIndex((el) => el.getAttribute('aria-checked') === 'true');
        const next = items[(at + step + items.length) % items.length];
        pick(Number(next.getAttribute(`data-${attr}`)));
        group.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
      });
    }
    this.renderPickers();
    fill(this.elimination, [['cities', t('newGame.elimCities')], ['units', t('newGame.elimUnits')]], 'cities');
    fill(this.cityStateCount, CITY_STATE_COUNTS.map((n) => [String(n), String(n)] as const), '6');
    this.cityStates.addEventListener('change', () => {
      this.cityStateCount.disabled = !this.cityStates.checked;
    });
    // The suggested number follows the world size.
    this.size.addEventListener('change', () => {
      const s = MAP_SIZES.find((m) => m.key === this.size.value);
      if (s) this.cityStateCount.value = String(defaultCityStates(s.players));
    });
    fill(this.mode, [['single', t('newGame.single')], ['hotseat2', t('newGame.hotseatN', { n: 2 })], ['hotseat3', t('newGame.hotseatN', { n: 3 })], ['hotseat4', t('newGame.hotseatN', { n: 4 })], ['online', t('newGame.onlineOption')]], 'single');
    $('newmap').addEventListener('click', () => this.startFromDialog());

    this.seed.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.startFromDialog();
    });
    // Close: ✕, "Close" or a click on the dimmed background.
    this.dialog.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === this.dialog || t.closest('[data-close]')) this.closeDialog();
      if (t.closest('[data-roll-seed]')) {
        this.seed.value = String(Math.floor(Math.random() * 1_000_000));
        this.updateSetupSummary();
      }
    });
    this.dialog.addEventListener('input', () => this.updateSetupSummary());
    this.dialog.addEventListener('change', () => this.updateSetupSummary());
    // Don't pass keys in the dialog on to the game; Esc closes.
    this.dialog.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); this.closeDialog(); }
      if (e.key === 'Tab') {
        const items = [...this.dialog.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"]), input, select, a[href], summary')].filter((el) => el.getClientRects().length);
        if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items[items.length - 1]?.focus(); }
        else if (!e.shiftKey && document.activeElement === items[items.length - 1]) { e.preventDefault(); items[0]?.focus(); }
      }
    });
  }

  get dialogOpen(): boolean {
    return !this.dialog.hidden;
  }

  openDialog(): void {
    this.returnFocus = document.activeElement as HTMLElement | null;
    installTooltips();
    this.renderPickers(); // the color palette may have changed in the meantime (color vision setting in ⚙)
    // Map number: empty = new random map; the running game's number is shown as a hint (to replay or share it).
    this.seed.value = '';
    this.seed.placeholder = this.lastSeed !== null ? t('newGame.randomCurrent', { seed: this.lastSeed }) : t('newGame.random');
    this.dialog.hidden = false;
    this.peopleGrid.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }

  closeDialog(started = false): void {
    if (this.dialog.hidden) return;
    closeTooltips();
    this.dialog.hidden = true;
    // Focus back on the game, otherwise shortcuts end up in the dialog.
    (document.activeElement as HTMLElement | null)?.blur();
    if (!started) this.returnFocus?.focus({ preventScroll: true });
    if (!started) this.onDialogClosed();
  }

  /** Start with the map number entered, or draw a new map when left empty. */
  private async startFromDialog(): Promise<void> {
    if (!await this.confirmDiscard()) return;

    this.saveSetup();
    this.closeDialog(true);
    this.requestNewMap(false, false);
  }

  private pickPeople(i: number): void {
    const next = i >= 0 && i < PERSONAS.length ? i : -1;
    // New civilization: first leader preselected (with a random civilization the leader is random too).
    if (next !== this.people) this.ruler = next >= 0 ? 0 : -1;
    this.people = next;
    this.renderPickers();
  }

  private pickRuler(r: number): void {
    const n = PERSONAS[this.people]?.leaders.length ?? 0;
    this.ruler = r >= 0 && r < n ? r : -1;
    this.renderPickers();
  }

  private pickColor(c: number): void {
    this.color = c >= 0 && c < PLAYER_COLOR_COUNT ? c : -1;
    this.renderPickers();
  }

  /** Redraw the civilization list, profile with leader choice and color swatches (selection, placeholders of the name fields). */
  private renderPickers(): void {
    const active = document.activeElement;
    const focusGroup = this.peopleGrid.contains(active) ? this.peopleGrid : this.leaderPick.contains(active) ? this.leaderPick : this.colorPick.contains(active) ? this.colorPick : null;
    const listScroll = this.peopleGrid.scrollTop;
    closeTooltips(); // terms of the old selection disappear
    const view = civilizationPicker(this.people, this.ruler, this.color);
    this.peopleGrid.innerHTML = view.list;
    this.peopleHead.innerHTML = view.head;
    this.peopleInfo.innerHTML = view.info;
    this.leaderPick.hidden = this.people < 0;
    this.leaderPick.innerHTML = view.leaders;
    this.leaderBioEl.hidden = !view.bio;
    this.leaderBioEl.innerHTML = view.bio;
    this.colorPick.innerHTML = view.colors;

    const p = PERSONAS[this.people];
    this.leaderName.placeholder = p?.leaders[this.ruler] ? leaderName(this.people, this.ruler) : t('newGame.random');
    this.peopleName.placeholder = p ? peopleName(this.people) : t('newGame.random');
    this.updateSetupSummary();
    this.peopleGrid.scrollTop = listScroll;
    focusGroup?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
  }

  private updateSetupSummary(): void {
    const mode = this.mode.value;
    const hotseat = mode.startsWith('hotseat') ? Number(mode.slice(7)) : 0;
    for (const option of this.size.options) option.disabled = (MAP_SIZES.find((size) => size.key === option.value)?.players ?? 0) < hotseat;
    let size = MAP_SIZES.find((s) => s.key === this.size.value) ?? MAP_SIZES[2];
    if (size.players < hotseat) {
      size = MAP_SIZES.find((s) => s.players >= hotseat)!;
      this.size.value = size.key;
    }
    const script = (this.script.value || 'continents') as MapScript;
    const person = cleanName(this.peopleName.value) ?? (PERSONAS[this.people] ? peopleName(this.people) : t('newGame.randomCiv'));
    $('newgame-world-summary').textContent = t('newGame.worldSummary', { w: size.width, h: size.height, n: size.players });
    const modeText = hotseat ? t('newGame.hotseatFor', { n: hotseat }) : mode === 'online' ? t('newGame.online') : t('newGame.single');
    $('newgame-summary').textContent = t('newGame.summary', { person, size: mapSizeName(size.key), script: scriptName(script), mode: modeText });
    $('newmap').textContent = mode === 'online' ? t('newGame.toLobby') : t('newGame.start');
    $('newgame-mode-hint').textContent = mode === 'online'
      ? t('newGame.hintOnline')
      : hotseat ? t('newGame.hintHotseat', { n: hotseat })
        : t('newGame.hintSingle');
  }

  private restoreSetup(): void {
    try {
      const m = JSON.parse(localStorage.getItem(SETUP_KEY) ?? '{}') as SetupMemory;
      this.people = typeof m.leader === 'number' && m.leader >= 0 && m.leader < PERSONAS.length ? m.leader : -1;
      const n = PERSONAS[this.people]?.leaders.length ?? 0;
      this.ruler = typeof m.ruler === 'number' && m.ruler >= 0 && m.ruler < n ? m.ruler : this.people >= 0 && m.ruler === undefined ? 0 : -1;
      this.color = typeof m.color === 'number' && m.color >= 0 && m.color < PLAYER_COLOR_COUNT ? m.color : -1;
      this.leaderName.value = cleanName(m.leaderName) ?? '';
      this.peopleName.value = cleanName(m.peopleName) ?? '';
    } catch {
      // Ignore broken entries.
    }
  }

  private saveSetup(): void {
    const m: SetupMemory = {
      ...(this.people >= 0 ? { leader: this.people } : {}),
      ...(this.people >= 0 ? { ruler: this.ruler } : {}),
      ...(this.color >= 0 ? { color: this.color } : {}),
      ...(cleanName(this.leaderName.value) ? { leaderName: cleanName(this.leaderName.value) } : {}),
      ...(cleanName(this.peopleName.value) ? { peopleName: cleanName(this.peopleName.value) } : {}),
    };
    try {
      localStorage.setItem(SETUP_KEY, JSON.stringify(m));
    } catch {
      // Storage full/locked: then without remembering.
    }
  }

  /** New game. randomSeed = true rolls a new seed, otherwise the seed is taken from the input field. */
  async requestNewMap(randomSeed: boolean, ask = true): Promise<void> {
    if (ask && !await this.confirmDiscard()) return;
    let seed = Number.parseInt(this.seed.value, 10);
    if (randomSeed || !Number.isFinite(seed)) seed = Math.floor(Math.random() * 1_000_000);
    this.seed.value = String(seed);
    this.lastSeed = seed;
    // Focus back to the game, otherwise shortcuts land in the input field.
    (document.activeElement as HTMLElement | null)?.blur();
    this.unpin();
    this.onNewMap(this.currentOptions(seed));
  }

  /** Current settings of the header bar (seed from the field or passed in). */
  currentOptions(seedArg?: number): NewGameOptions {
    const seed = seedArg ?? (Number.parseInt(this.seed.value, 10) || Math.floor(Math.random() * 1_000_000));
    const s = MAP_SIZES.find((m) => m.key === this.size.value) ?? MAP_SIZES[2];
    const m = this.mode.value;
    const mode = m.startsWith('hotseat') ? 'hotseat' : m === 'online' ? 'online' : 'single';
    return {
      mode,
      humans: mode === 'hotseat' ? Number(m.slice(7)) : 1,
      width: s.width,
      height: s.height,
      players: s.players,
      seed,
      script: this.script.value as MapScript,
      seaLevel: this.sea.value as SeaLevel,
      climate: this.climate.value as Climate,
      resources: this.resources.value as ResourceAmount,
      difficulty: this.difficulty.value as Difficulty,
      elimination: this.elimination.value as Elimination,
      ...(this.cityStates.checked ? { cityStates: Number(this.cityStateCount.value) } : {}),
      ...(this.people >= 0 ? { leader: this.people } : {}),
      ...(this.people >= 0 && this.ruler >= 0 ? { ruler: this.ruler } : {}),
      ...(this.color >= 0 ? { color: this.color } : {}),
      ...(cleanName(this.leaderName.value) ? { leaderName: cleanName(this.leaderName.value) } : {}),
      ...(cleanName(this.peopleName.value) ? { peopleName: cleanName(this.peopleName.value) } : {}),
    };
  }

  /** Apply the settings of a loaded game to the header bar. */
  showOptions(o: NewGameOptions): void {
    const s = MAP_SIZES.find((m) => m.width === o.width && m.height === o.height);
    if (s) this.size.value = s.key;
    this.script.value = o.script;
    this.sea.value = o.seaLevel;
    this.climate.value = o.climate;
    this.resources.value = o.resources ?? 'normal';
    this.difficulty.value = o.difficulty ?? 'normal';
    this.elimination.value = o.elimination ?? 'cities';
    this.cityStates.checked = (o.cityStates ?? 0) > 0;
    this.cityStateCount.disabled = !this.cityStates.checked;
    this.cityStateCount.value = String(o.cityStates || defaultCityStates(o.players));
    this.people = o.leader ?? -1;
    this.ruler = o.leader !== undefined ? (o.ruler ?? -1) : -1;
    this.color = o.color ?? -1;
    this.leaderName.value = o.leaderName ?? '';
    this.peopleName.value = o.peopleName ?? '';
    this.renderPickers();
    this.seed.value = String(o.seed);
    this.lastSeed = o.seed;
  }

  setStats(text: string): void {
    this.stats.textContent = text;
  }

  hoverTile(map: GameMap | null, fog: Uint8Array | null, i: number): void {
    if (this.pinned < 0) this.showTile(map, fog, i);
  }

  selectTile(map: GameMap | null, fog: Uint8Array | null, i: number): void {
    this.pinned = i;
    this.showTile(map, fog, i);
  }

  unpin(): void {
    this.pinned = -1;
    this.info.hidden = true;
  }

  private showTile(map: GameMap | null, fog: Uint8Array | null, i: number): void {
    if (!map || i < 0) {
      this.info.hidden = true;
      return;
    }
    const c = i % map.width;
    const r = (i / map.width) | 0;
    this.info.hidden = false;
    if (fog && fog[i] === 0) {
      this.info.innerHTML = `<h2>${esc(t('tile.unexplored'))}</h2><dl><dt>${esc(t('tile.tile'))}</dt><dd>${c}, ${r}</dd></dl>`;
      return;
    }
    const ter = map.terrain[i];
    const rl = map.relief[i];
    const f = map.feature[i];
    const y = tileYields(map, i, this.knows);
    const move = tileMoveCost(ter, rl, f);
    const def = tileDefense(rl, f);
    const res = RESOURCES[map.resource[i]];
    const rows: string[] = [];
    const row = (term: string, value: string) => `<dt>${esc(term)}</dt><dd>${value}</dd>`;
    if (res) {
      let hint = '';
      if (!resourceActive(map, i, this.knows)) {
        const imp = IMPROVEMENTS[RESOURCE_IMPROVEMENT[res.key]];
        const need = imp ? improvementName(IMPROVEMENTS.indexOf(imp)) : t('tile.anImprovement');
        hint = ` <small>${esc(t('tile.needs', { what: need }))}</small>`;
      }
      rows.push(row(t('tile.resource'), `${res.icon} ${esc(resourceName(map.resource[i]))} <small>(${esc(resourceKindName(res.kind))})</small>${hint}`));
    }
    const imp = IMPROVEMENTS[map.improvement[i]];
    if (imp || map.road[i]) {
      rows.push(row(t('tile.development'), [imp ? `${imp.icon} ${esc(improvementName(map.improvement[i]))}` : '', map.road[i] ? `🛤️ ${esc(t('tile.road'))}` : ''].filter(Boolean).join(' · ')));
    }
    if (map.pollution[i]) rows.push(row(t('tile.environment'), esc(t('tile.polluted'))));
    if (touchesRiver(map, i)) rows.push(row(t('tile.river'), esc(t('tile.riverText', { n: RIVER_DEFENSE }))));
    rows.push(row(t('tile.movement'), Number.isFinite(move) ? String(move) : esc(t('tile.impassable'))));
    rows.push(row(t('tile.defense'), def > 0 ? esc(t('tile.defenseBonus', { n: def })) : '–'));
    rows.push(row(t('tile.tile'), `${c}, ${r}${fog && fog[i] === 1 ? esc(t('tile.inFog')) : ''}`));
    this.info.innerHTML = `
      <h2>${esc(tileName(ter, rl, f))}</h2>
      <div class="yields">
        <span title="${esc(t('city.food'))}">🍞 ${y.food}</span>
        <span title="${esc(t('city.production'))}">⚒️ ${y.prod}</span>
        <span title="${esc(t('city.trade'))}">💰 ${y.trade}</span>
      </div>
      <dl>${rows.join('')}</dl>`;
  }
}
