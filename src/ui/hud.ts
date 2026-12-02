import type { NewGameOptions } from '../protocol';
import { type GameMap, type Knows, resourceActive, tileYields, touchesRiver } from '../sim/map';
import { IMPROVEMENTS, RESOURCE_IMPROVEMENT } from '../sim/rules/improvements';
import { TECHS, TechId } from '../sim/rules/techs';
import { isWater } from '../sim/rules/terrain';
import type { Climate, Elimination, MapScript, ResourceAmount, SeaLevel } from '../sim/mapgen';
import { cleanName, type Difficulty, DIFFICULTY_NAMES, PERSONAS, PLAYER_COLOR_COUNT } from '../sim/rules/leaders';
import { emblemUrl } from '../render/emblems';
import { unitPortraitUrl } from '../render/unitPortrait';
import { PLAYER_COLOR_NAMES, slotColor } from '../render/palette';
import { TRAITS } from '../sim/rules/traits';
import { UNIT_TYPES } from '../sim/rules/units';
import { AWARDS, RANKS } from '../sim/rules/veterancy';
import { RESOURCE_KIND_NAME, RESOURCES } from '../sim/rules/resources';
import { RIVER_DEFENSE, tileDefense, tileMoveCost, tileName } from '../sim/rules/terrain';
import { tipTerm } from './glossary';
import { leaderBio, leaderImageUrl } from './leaderBios';
import { closeTooltips, installTooltips } from './tooltip';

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
const RESOURCE_AMOUNTS: readonly [ResourceAmount, string][] = [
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

/** Symbol on a civilization card with a tooltip (pointer only – the card itself is the button, hence not focusable). */
const cardTip = (id: string, icon: string): string => tipTerm(id, icon, false).replace('class="tt-term"', 'class="tt-term card-tip"');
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
  confirmDiscard: () => boolean = () => true;

  private readonly size = $<HTMLSelectElement>('size');
  private readonly script = $<HTMLSelectElement>('script');
  private readonly sea = $<HTMLSelectElement>('sea');
  private readonly climate = $<HTMLSelectElement>('climate');
  private readonly resources = $<HTMLSelectElement>('resources');
  /** Map number of the running game (shown as a hint in the empty field). */
  private lastSeed: number | null = null;
  private readonly difficulty = $<HTMLSelectElement>('difficulty');
  private readonly elimination = $<HTMLSelectElement>('elimination');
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
  /** The player's technologies – affect the yields in the tile info. */
  knows: Knows = () => false;

  constructor() {
    fill(
      this.size,
      MAP_SIZES.map((s) => [s.key, `${s.name} (${s.width}×${s.height}, ${s.players} players)`] as const),
      'standard',
    );
    fill(this.script, SCRIPTS, 'continents');
    fill(this.sea, SEA_LEVELS, 'normal');
    fill(this.climate, CLIMATES, 'temperate');
    fill(this.resources, RESOURCE_AMOUNTS, 'normal');
    fill(this.difficulty, Object.entries(DIFFICULTY_NAMES) as [Difficulty, string][], 'normal');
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
    fill(this.elimination, [['cities', 'without cities'], ['units', 'without cities and units']], 'cities');
    fill(this.mode, [['single', 'Single player'], ['hotseat2', 'Hotseat (2)'], ['hotseat3', 'Hotseat (3)'], ['hotseat4', 'Hotseat (4)'], ['online', 'Online …']], 'single');
    $('newmap').addEventListener('click', () => this.startFromDialog());
    $('seeddice').addEventListener('click', () => {
      this.seed.value = String(Math.floor(Math.random() * 1_000_000));
    });
    this.seed.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.startFromDialog();
    });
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
    installTooltips();
    this.renderPickers(); // the color palette may have changed in the meantime (color vision setting in ⚙)
    // Map number: empty = new random map; the running game's number is shown as a hint (to replay or share it).
    this.seed.value = '';
    this.seed.placeholder = this.lastSeed !== null ? `random (current: ${this.lastSeed})` : 'random';
    this.dialog.hidden = false;
    this.peopleGrid.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }

  closeDialog(started = false): void {
    if (this.dialog.hidden) return;
    closeTooltips();
    this.dialog.hidden = true;
    // Focus back on the game, otherwise shortcuts end up in the dialog.
    (document.activeElement as HTMLElement | null)?.blur();
    if (!started) this.onDialogClosed();
  }

  /** Start from the dialog: with the typed map number, or a random one if the field is empty. */
  private startFromDialog(): void {
    if (!this.confirmDiscard()) return;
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
    closeTooltips(); // terms of the old selection disappear
    // Civilization list on the left (emblem, name), on the right the profile of the chosen civilization with its leaders.
    const row = (i: number, badge: string, name: string) => {
      const on = this.people === i;
      return `<button type="button" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-people="${i}" class="people-row">
        ${badge}<span class="people-name">${esc(name)}</span></button>`;
    };
    this.peopleGrid.innerHTML = [
      row(-1, '<span class="swatch" style="background: conic-gradient(#e8453c, #f2c230, #2fbf71, #4482ee, #9b4de0, #e8453c)" aria-hidden="true"></span>', 'Random'),
      ...PERSONAS.map((p, i) => row(i, `<img class="emblem" alt="" src="${emblemUrl(i, slotColor(i))}">`, p.people)),
    ].join('');
    // Leader portrait from Wikimedia Commons (free license, see docs/SOURCES.md), otherwise a placeholder with the initial.
    const face = (name: string, size: 'small' | 'big') => {
      const url = leaderImageUrl(name);
      return url
        ? `<img class="leader-face ${size}" alt="" src="${url}">`
        : `<span class="leader-face ${size} none" aria-hidden="true">${esc(name.charAt(0))}</span>`;
    };
    const sel = PERSONAS[this.people];
    this.leaderPick.hidden = !sel;
    if (!sel) {
      this.peopleHead.innerHTML = `<span class="swatch big" style="background: conic-gradient(#e8453c, #f2c230, #2fbf71, #4482ee, #9b4de0, #e8453c)" aria-hidden="true"></span>
        <div class="people-title"><strong>Random civilization</strong><small>Civilization and leader are drawn at the start.</small></div>`;
      this.peopleInfo.textContent = 'Every civilization has its own unique unit and its own cities; every leader brings two traits.';
    } else {
      // Profile: emblem and unique unit (3D figure) in the chosen color.
      const color = slotColor(this.color >= 0 ? this.color : this.people);
      const u = UNIT_TYPES[sel.unique];
      const base = UNIT_TYPES[u.replaces ?? sel.unique];
      this.peopleHead.innerHTML = `<img class="emblem big" alt="" src="${emblemUrl(this.people, color, 96)}">
        <div class="people-title"><strong>${esc(sel.people)}</strong><small>${sel.leaders.length === 1 ? '1 leader' : `${sel.leaders.length} leaders to choose from`} · capital ${esc(sel.cities[0])}</small></div>
        <figure class="people-unit"><img alt="" src="${unitPortraitUrl(sel.unique, 'lowpoly', color)}"><figcaption>${esc(u.name)}</figcaption></figure>`;
      const diff: string[] = [];
      if (u.strength !== base.strength) diff.push(`strength ${u.strength} instead of ${base.strength}`);
      if (u.ranged !== base.ranged) diff.push(`ranged ${u.ranged} instead of ${base.ranged}`);
      if (u.moves !== base.moves) diff.push(`movement ${u.moves} instead of ${base.moves}`);
      if (u.workRate) diff.push(`works ${Math.round((u.workRate - 1) * 100)}% faster`);
      if (u.sight !== base.sight) diff.push(`sight ${u.sight} instead of ${base.sight}`);
      if ((u.cityDefense ?? 0) !== (base.cityDefense ?? 0)) diff.push(`+${(u.cityDefense ?? 0) - (base.cityDefense ?? 0)}% defense in cities`);
      if ((u.cargo ?? 0) !== (base.cargo ?? 0)) diff.push(`cargo ${u.cargo ?? 0} instead of ${base.cargo ?? 0}`);
      if (u.trade && !base.trade) diff.push('can establish trade routes');
      if (u.startRank) diff.push(`starts as ${tipTerm(`rank:${u.startRank}`, esc(RANKS[u.startRank].name))}`);
      for (const a of u.startAwards ?? []) diff.push(`starts with ${AWARDS[a].icon} ${tipTerm(`award:${AWARDS[a].key}`, esc(AWARDS[a].name))}`);
      // Nested tooltips: unique unit, replaced unit, rank and awards.
      this.peopleInfo.innerHTML = `<b>Unique unit:</b> ${u.icon} ${tipTerm(`unit:${sel.unique}`, esc(u.name))} replaces ${tipTerm(`unit:${u.replaces ?? sel.unique}`, esc(base.name))}${diff.length ? ` – ${diff.join(', ')}` : ''}.
        <br><b>Cities:</b> ${sel.cities.slice(0, 5).map(esc).join(', ')} …`;
      // Leader choice: compact buttons (portrait, name, trait symbols), plus "Random".
      const opt = (r: number, name: string, extra: string, img: string) => {
        const on = this.ruler === r;
        return `<button type="button" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-ruler="${r}" class="leader-card">
          ${img}<span class="leader-text"><strong>${name}</strong><span class="leader-traits">${extra}</span></span></button>`;
      };
      this.leaderPick.innerHTML = [
        ...sel.leaders.map((l, r) => opt(r, esc(l.name), l.traits.map((t) => cardTip(`trait:${t}`, TRAITS[t].icon)).join(''), face(l.name, 'small'))),
        opt(-1, 'Random', '', '<span class="leader-face small none" aria-hidden="true">🎲</span>'),
      ].join('');
    }
    // Profile of the chosen leader: large portrait, traits with effect, short text (English Wikipedia,
    // CC BY-SA) with source and image credit – all in one block so it is clear what the text belongs to.
    const ruler = sel?.leaders[this.ruler];
    this.leaderBioEl.hidden = !ruler;
    if (ruler) {
      const bio = leaderBio(ruler.name);
      const credit = bio
        ? `<small class="leader-credit">Text: <a href="${bio.url}" target="_blank" rel="noopener">Wikipedia – ${esc(bio.article)}</a>${bio.shortened ? ' (shortened)' : ''},
          <a href="${bio.textLicense.url}" target="_blank" rel="noopener">${esc(bio.textLicense.name)}</a>${bio.image
            ? ` · Image: ${esc(bio.image.artist)}, <a href="${bio.image.source}" target="_blank" rel="noopener">${esc(bio.image.license)}</a>` : ''}</small>`
        : '';
      this.leaderBioEl.innerHTML = `${face(ruler.name, 'big')}
        <div class="leader-about">
          <strong class="leader-title">${esc(ruler.name)}</strong>
          ${ruler.traits.map((t) => `<div class="trait-line">${TRAITS[t].icon} <b>${tipTerm(`trait:${t}`, esc(TRAITS[t].name))}</b> – ${esc(TRAITS[t].description)}</div>`).join('')}
          ${bio ? `<p>${esc(bio.text)}</p>` : ''}
          ${credit}
        </div>`;
    }
    // "Civilization color" shows the color of the chosen civilization (a color wheel for random).
    const own = this.people >= 0 ? `background: ${hex(slotColor(this.people))}` : 'background: conic-gradient(#e8453c, #f2c230, #2fbf71, #4482ee, #9b4de0, #e8453c)';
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
    this.leaderName.placeholder = p?.leaders[this.ruler]?.name ?? 'random';
    this.peopleName.placeholder = p ? p.people : 'random';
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
  requestNewMap(randomSeed: boolean, ask = true): void {
    if (ask && !this.confirmDiscard()) return;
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
