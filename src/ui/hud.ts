import type { NewGameOptions } from '../protocol';
import { type GameMap, type Knows, resourceActive, tileYields, touchesRiver } from '../sim/map';
import { IMPROVEMENTS, RESOURCE_IMPROVEMENT } from '../sim/rules/improvements';
import { TECHS, TechId } from '../sim/rules/techs';
import { isWater } from '../sim/rules/terrain';
import type { Climate, Elimination, MapScript, SeaLevel } from '../sim/mapgen';
import { cleanName, type Difficulty, DIFFICULTY_NAMES, PERSONAS, PLAYER_COLOR_COUNT } from '../sim/rules/leaders';
import { emblemUrl } from '../render/emblems';
import { PLAYER_COLOR_NAMES, slotColor } from '../render/palette';
import { TRAITS } from '../sim/rules/traits';
import { UNIT_TYPES } from '../sim/rules/units';
import { AWARDS, RANKS } from '../sim/rules/veterancy';
import { RESOURCE_KIND_NAME, RESOURCES } from '../sim/rules/resources';
import { RIVER_DEFENSE, tileDefense, tileMoveCost, tileName } from '../sim/rules/terrain';

export interface MapSize {
  key: string;
  name: string;
  width: number;
  height: number;
  players: number;
}

export const MAP_SIZES: readonly MapSize[] = [
  { key: 'duel', name: 'Duel', width: 48, height: 30, players: 2 },
  { key: 'small', name: 'Small', width: 64, height: 40, players: 4 },
  { key: 'standard', name: 'Standard', width: 84, height: 52, players: 6 },
  { key: 'large', name: 'Large', width: 108, height: 68, players: 8 },
  { key: 'huge', name: 'Huge', width: 140, height: 88, players: 10 },
];

const SCRIPTS: readonly [MapScript, string][] = [
  ['continents', 'Continents'],
  ['pangaea', 'Pangaea'],
  ['archipelago', 'Archipelago'],
];
const SEA_LEVELS: readonly [SeaLevel, string][] = [
  ['low', 'low'],
  ['normal', 'normal'],
  ['high', 'high'],
];
const CLIMATES: readonly [Climate, string][] = [
  ['cool', 'cool'],
  ['temperate', 'temperate'],
  ['warm', 'warm'],
];

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing in index.html`);
  return el as T;
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
/** Last chosen leader settings (civilization, names, color) – prefilled for the next game. */
const SETUP_KEY = 'iv4ever-setup';
interface SetupMemory {
  leader?: number;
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
  confirmDiscard: () => boolean = () => true;

  private readonly size = $<HTMLSelectElement>('size');
  private readonly script = $<HTMLSelectElement>('script');
  private readonly sea = $<HTMLSelectElement>('sea');
  private readonly climate = $<HTMLSelectElement>('climate');
  private readonly difficulty = $<HTMLSelectElement>('difficulty');
  private readonly elimination = $<HTMLSelectElement>('elimination');
  private readonly peopleGrid = $('peoplegrid');
  private readonly peopleInfo = $('peopleinfo');
  private readonly colorPick = $('colorpick');
  private readonly leaderName = $<HTMLInputElement>('leadername');
  private readonly peopleName = $<HTMLInputElement>('peoplename');
  /** Chosen civilization (index in PERSONAS) or -1 = random. */
  private people = -1;
  /** Chosen color (palette slot) or -1 = the civilization's color. */
  private color = -1;
  private readonly mode = $<HTMLSelectElement>('mode');
  private readonly seed = $<HTMLInputElement>('seed');
  private readonly stats = $('stats');
  private readonly dialog = $('newgame');
  private readonly opener = $<HTMLButtonElement>('newgamebtn');
  private readonly info = $('info');
  private pinned = -1;
  /** The player's technologies – affect the yields in the tile info. */
  knows: Knows = () => false;

  constructor() {
    fill(
      this.size,
      MAP_SIZES.map((s) => [s.key, `${s.name} (${s.width}×${s.height}, ${s.players} Spieler)`] as const),
      'standard',
    );
    fill(this.script, SCRIPTS, 'continents');
    fill(this.sea, SEA_LEVELS, 'normal');
    fill(this.climate, CLIMATES, 'temperate');
    fill(this.difficulty, Object.entries(DIFFICULTY_NAMES) as [Difficulty, string][], 'normal');
    this.restoreSetup();
    this.peopleGrid.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-people]');
      if (b) this.pickPeople(Number(b.dataset.people));
    });
    this.colorPick.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-color]');
      if (b) this.pickColor(Number(b.dataset.color));
    });
    // Arrow keys in the selection groups (like radio buttons).
    for (const [group, attr, pick] of [
      [this.peopleGrid, 'people', (v: number) => this.pickPeople(v)],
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
    fill(this.elimination, [['cities', 'without cities'], ['units', 'without cities and units']], 'cities');
    fill(this.mode, [['single', 'Single player'], ['hotseat2', 'Hotseat (2)'], ['hotseat3', 'Hotseat (3)'], ['hotseat4', 'Hotseat (4)'], ['online', 'Online …']], 'single');
    $('newmap').addEventListener('click', () => this.startFromDialog(true));
    this.seed.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.startFromDialog(false);
    });
    this.opener.addEventListener('click', () => (this.dialog.hidden ? this.openDialog() : this.closeDialog()));
    // Close: ✕, "Close" or a click on the dimmed background.
    this.dialog.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === this.dialog || t.closest('[data-close]')) this.closeDialog();
    });
    // Don't pass keys in the dialog on to the game; Esc closes.
    this.dialog.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') this.closeDialog();
    });
  }

  get dialogOpen(): boolean {
    return !this.dialog.hidden;
  }

  openDialog(): void {
    this.renderPickers(); // the color palette may have changed in the meantime (color vision setting in ⚙)
    this.dialog.hidden = false;
    this.opener.setAttribute('aria-expanded', 'true');
    this.peopleGrid.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }

  closeDialog(started = false): void {
    if (this.dialog.hidden) return;
    this.dialog.hidden = true;
    this.opener.setAttribute('aria-expanded', 'false');
    this.opener.focus();
    this.opener.blur();
    if (!started) this.onDialogClosed();
  }

  private startFromDialog(randomSeed: boolean): void {
    if (!this.confirmDiscard()) return;
    this.saveSetup();
    this.closeDialog(true);
    this.requestNewMap(randomSeed, false);
  }

  private pickPeople(i: number): void {
    this.people = i >= 0 && i < PERSONAS.length ? i : -1;
    this.renderPickers();
  }

  private pickColor(c: number): void {
    this.color = c >= 0 && c < PLAYER_COLOR_COUNT ? c : -1;
    this.renderPickers();
  }

  /** Redraw civilization cards and color swatches (selection, placeholders of the name fields). */
  private renderPickers(): void {
    const card = (i: number, badge: string, title: string, sub: string, extra: string) => {
      const on = this.people === i;
      return `<button type="button" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-people="${i}" class="people-card">
        ${badge}<strong>${esc(title)}</strong><small>${esc(sub)}</small>
        <span class="traits">${extra}</span></button>`;
    };
    // The civilization's emblem in its color; "Random" shows a color wheel.
    this.peopleGrid.innerHTML = [
      card(-1, '<span class="swatch" style="background: conic-gradient(#e8453c, #f2c230, #2fbf71, #3c7be8, #9b4de0, #e8453c)" aria-hidden="true"></span>',
        'Random', 'Surprise me', '🎲'),
      // The chosen civilization shows its emblem in the chosen player color.
      ...PERSONAS.map((p, i) => card(i, `<img class="emblem" alt="" src="${emblemUrl(i, slotColor(this.people === i && this.color >= 0 ? this.color : i))}">`, p.people, p.leader,
        `${p.traits.map((t) => TRAITS[t].icon).join('')} ${UNIT_TYPES[p.unique].icon}`)),
    ].join('');
    const sel = PERSONAS[this.people];
    if (sel) {
      const u = UNIT_TYPES[sel.unique];
      const base = UNIT_TYPES[u.replaces ?? sel.unique];
      const diff: string[] = [];
      if (u.strength !== base.strength) diff.push(`strength ${u.strength} instead of ${base.strength}`);
      if (u.ranged !== base.ranged) diff.push(`ranged ${u.ranged} instead of ${base.ranged}`);
      if (u.moves !== base.moves) diff.push(`movement ${u.moves} instead of ${base.moves}`);
      if (u.workRate) diff.push(`works ${Math.round((u.workRate - 1) * 100)}% faster`);
      if (u.sight !== base.sight) diff.push(`sight ${u.sight} instead of ${base.sight}`);
      if ((u.cityDefense ?? 0) !== (base.cityDefense ?? 0)) diff.push(`+${(u.cityDefense ?? 0) - (base.cityDefense ?? 0)}% defense in cities`);
      if ((u.cargo ?? 0) !== (base.cargo ?? 0)) diff.push(`cargo ${u.cargo ?? 0} instead of ${base.cargo ?? 0}`);
      if (u.trade && !base.trade) diff.push('can establish trade routes');
      if (u.startRank) diff.push(`starts as ${RANKS[u.startRank].name}`);
      for (const a of u.startAwards ?? []) diff.push(`starts with ${AWARDS[a].icon} ${AWARDS[a].name}`);
      this.peopleInfo.innerHTML = `<strong>${esc(sel.people)}</strong> – ${sel.traits.map((t) => `${TRAITS[t].icon} <b>${TRAITS[t].name}</b>: ${TRAITS[t].description}`).join(' ')}
        <br>${u.icon} <b>${esc(u.name)}</b> replaces ${esc(base.name)} (${diff.join(', ')}). Capital: ${esc(sel.cities[0])}.`;
    } else this.peopleInfo.textContent = 'A random civilization with its traits and its unique unit.';
    // "Civilization color" shows the color of the chosen civilization (a color wheel for random).
    const own = this.people >= 0 ? `background: ${hex(slotColor(this.people))}` : 'background: conic-gradient(#e8453c, #f2c230, #2fbf71, #3c7be8, #9b4de0, #e8453c)';
    const dot = (c: number, style: string, label: string) => {
      const on = this.color === c;
      return `<button type="button" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-color="${c}" class="color-dot${c < 0 ? ' auto' : ''}"
        style="${style}" title="${label}" aria-label="${label}"></button>`;
    };
    this.colorPick.innerHTML = [
      dot(-1, own, 'Civilization color'),
      ...Array.from({ length: PLAYER_COLOR_COUNT }, (_, c) => dot(c, `background: ${hex(slotColor(c))}`, PLAYER_COLOR_NAMES[c] ?? `Color ${c + 1}`)),
    ].join('');
    const p = PERSONAS[this.people];
    this.leaderName.placeholder = p ? p.leader : 'random';
    this.peopleName.placeholder = p ? p.people : 'random';
  }

  private restoreSetup(): void {
    try {
      const m = JSON.parse(localStorage.getItem(SETUP_KEY) ?? '{}') as SetupMemory;
      this.people = typeof m.leader === 'number' && m.leader >= 0 && m.leader < PERSONAS.length ? m.leader : -1;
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
  requestNewMap(randomSeed: boolean, ask = true): void {
    if (ask && !this.confirmDiscard()) return;
    let seed = Number.parseInt(this.seed.value, 10);
    if (randomSeed || !Number.isFinite(seed)) seed = Math.floor(Math.random() * 1_000_000);
    this.seed.value = String(seed);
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
      difficulty: this.difficulty.value as Difficulty,
      elimination: this.elimination.value as Elimination,
      ...(this.people >= 0 ? { leader: this.people } : {}),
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
    this.difficulty.value = o.difficulty ?? 'normal';
    this.elimination.value = o.elimination ?? 'cities';
    this.people = o.leader ?? -1;
    this.color = o.color ?? -1;
    this.leaderName.value = o.leaderName ?? '';
    this.peopleName.value = o.peopleName ?? '';
    this.renderPickers();
    this.seed.value = String(o.seed);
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
      this.info.innerHTML = `<h2>Unexplored territory</h2><dl><dt>Tile</dt><dd>${c}, ${r}</dd></dl>`;
      return;
    }
    const t = map.terrain[i];
    const rl = map.relief[i];
    const f = map.feature[i];
    const y = tileYields(map, i, this.knows);
    const move = tileMoveCost(t, rl, f);
    const def = tileDefense(rl, f);
    const res = RESOURCES[map.resource[i]];
    const rows: string[] = [];
    if (res) {
      let hint = '';
      if (!resourceActive(map, i, this.knows)) {
        hint = isWater(t)
          ? ` <small>– needs ${TECHS[TechId.Fishing].name}</small>`
          : ` <small>– needs ${IMPROVEMENTS[RESOURCE_IMPROVEMENT[res.key]]?.name ?? 'an improvement'}</small>`;
      }
      rows.push(`<dt>Resource</dt><dd>${res.icon} ${res.name} <small>(${RESOURCE_KIND_NAME[res.kind]})</small>${hint}</dd>`);
    }
    const imp = IMPROVEMENTS[map.improvement[i]];
    if (imp || map.road[i]) {
      rows.push(`<dt>Development</dt><dd>${[imp ? `${imp.icon} ${imp.name}` : '', map.road[i] ? '🛤️ Road' : ''].filter(Boolean).join(' · ')}</dd>`);
    }
    if (map.pollution[i]) rows.push(`<dt>Environment</dt><dd>polluted: −1 on every yield (workers: Clean Up)</dd>`);
    if (touchesRiver(map, i)) rows.push(`<dt>River</dt><dd>+1 trade, +${RIVER_DEFENSE}% against attacks across the river</dd>`);
    rows.push(`<dt>Movement</dt><dd>${Number.isFinite(move) ? move : 'impassable'}</dd>`);
    rows.push(`<dt>Defense</dt><dd>${def > 0 ? `+${def}%` : '–'}</dd>`);
    rows.push(`<dt>Tile</dt><dd>${c}, ${r}${fog && fog[i] === 1 ? ' · in the fog' : ''}</dd>`);
    this.info.innerHTML = `
      <h2>${tileName(t, rl, f)}</h2>
      <div class="yields">
        <span title="Food">🌾 ${y.food}</span>
        <span title="Production">⚒️ ${y.prod}</span>
        <span title="Trade">💰 ${y.trade}</span>
      </div>
      <dl>${rows.join('')}</dl>`;
  }
}
