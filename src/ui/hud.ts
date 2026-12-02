import type { NewGameOptions } from '../protocol';
import { type GameMap, type Knows, resourceActive, tileYields, touchesRiver } from '../sim/map';
import { IMPROVEMENTS, RESOURCE_IMPROVEMENT } from '../sim/rules/improvements';
import { TECHS, TechId } from '../sim/rules/techs';
import { isWater } from '../sim/rules/terrain';
import type { Climate, Elimination, MapScript, SeaLevel } from '../sim/mapgen';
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
  { key: 'duel', name: 'Duell', width: 48, height: 30, players: 2 },
  { key: 'small', name: 'Klein', width: 64, height: 40, players: 4 },
  { key: 'standard', name: 'Standard', width: 84, height: 52, players: 6 },
  { key: 'large', name: 'Groß', width: 108, height: 68, players: 8 },
  { key: 'huge', name: 'Riesig', width: 140, height: 88, players: 10 },
];

const SCRIPTS: readonly [MapScript, string][] = [
  ['continents', 'Kontinente'],
  ['pangaea', 'Pangäa'],
  ['archipelago', 'Archipel'],
];
const SEA_LEVELS: readonly [SeaLevel, string][] = [
  ['low', 'niedrig'],
  ['normal', 'normal'],
  ['high', 'hoch'],
];
const CLIMATES: readonly [Climate, string][] = [
  ['cool', 'kühl'],
  ['temperate', 'gemäßigt'],
  ['warm', 'warm'],
];

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} fehlt in index.html`);
  return el as T;
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** Symbol auf einer Volkskarte mit Tooltip (nur Zeiger – die Karte selbst ist der Knopf, daher nicht fokussierbar). */
const cardTip = (id: string, icon: string): string => `<span class="tt-term card-tip" data-tip="${id}">${icon}</span>`;
/** Zuletzt gewählte Einstellungen (Volk, Herrscher, Namen, Farbe) – beim nächsten Spiel vorausgefüllt. */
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

/** Kopfleiste (neues Spiel) und Feldinfo. */
export class Hud {
  onNewMap: (options: NewGameOptions) => void = () => {};
  /** Dialog wurde ohne Spielstart geschlossen. */
  onDialogClosed: () => void = () => {};
  /** Wird vor einem neuen Spiel gefragt; false bricht ab. */
  confirmDiscard: () => boolean = () => true;

  private readonly size = $<HTMLSelectElement>('size');
  private readonly script = $<HTMLSelectElement>('script');
  private readonly sea = $<HTMLSelectElement>('sea');
  private readonly climate = $<HTMLSelectElement>('climate');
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
  /** Gewähltes Volk (Index in PERSONAS) bzw. -1 = zufällig. */
  private people = -1;
  /** Gewählter Herrscher (Index in PERSONAS[people].leaders) bzw. -1 = zufällig. */
  private ruler = -1;
  /** Gewählte Farbe (Palettenplatz) bzw. -1 = Farbe des Volks. */
  private color = -1;
  private readonly mode = $<HTMLSelectElement>('mode');
  private readonly seed = $<HTMLInputElement>('seed');
  private readonly stats = $('stats');
  private readonly dialog = $('newgame');
  private readonly opener = $<HTMLButtonElement>('newgamebtn');
  private readonly info = $('info');
  private pinned = -1;
  /** Technologiestand des Spielers – beeinflusst Erträge in der Feldinfo. */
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
    this.leaderPick.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ruler]');
      if (b) this.pickRuler(Number(b.dataset.ruler));
    });
    this.colorPick.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-color]');
      if (b) this.pickColor(Number(b.dataset.color));
    });
    // Pfeiltasten in den Auswahlgruppen (wie Radiobuttons).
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
    fill(this.elimination, [['cities', 'ohne Städte'], ['units', 'ohne Städte und Einheiten']], 'cities');
    fill(this.mode, [['single', 'Einzelspieler'], ['hotseat2', 'Hotseat (2)'], ['hotseat3', 'Hotseat (3)'], ['hotseat4', 'Hotseat (4)'], ['online', 'Online …']], 'single');
    $('newmap').addEventListener('click', () => this.startFromDialog(true));
    this.seed.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.startFromDialog(false);
    });
    this.opener.addEventListener('click', () => (this.dialog.hidden ? this.openDialog() : this.closeDialog()));
    // Schließen: ✕, „Schließen“ oder Klick auf den abgedunkelten Hintergrund.
    this.dialog.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === this.dialog || t.closest('[data-close]')) this.closeDialog();
    });
    // Tasten im Dialog nicht ans Spiel durchreichen; Esc schließt.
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
    this.renderPickers(); // Farbpalette kann sich inzwischen geändert haben (Farbsehschwäche in ⚙)
    this.dialog.hidden = false;
    this.opener.setAttribute('aria-expanded', 'true');
    this.peopleGrid.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }

  closeDialog(started = false): void {
    if (this.dialog.hidden) return;
    closeTooltips();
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
    const next = i >= 0 && i < PERSONAS.length ? i : -1;
    // Neues Volk: erster Herrscher vorgewählt (bei zufälligem Volk ist auch der Herrscher zufällig).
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

  /** Völkerliste, Steckbrief mit Herrscherwahl und Farbfelder neu zeichnen (Auswahl, Platzhalter der Namensfelder). */
  private renderPickers(): void {
    closeTooltips(); // Begriffe der alten Auswahl verschwinden
    // Links die Völkerliste (Wappen, Name), rechts der Steckbrief des gewählten Volks mit seinen Herrschern.
    const row = (i: number, badge: string, name: string) => {
      const on = this.people === i;
      return `<button type="button" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-people="${i}" class="people-row">
        ${badge}<span class="people-name">${esc(name)}</span></button>`;
    };
    this.peopleGrid.innerHTML = [
      row(-1, '<span class="swatch" style="background: conic-gradient(#e8453c, #f2c230, #2fbf71, #3c7be8, #9b4de0, #e8453c)" aria-hidden="true"></span>', 'Zufällig'),
      ...PERSONAS.map((p, i) => row(i, `<img class="emblem" alt="" src="${emblemUrl(i, slotColor(i))}">`, p.people)),
    ].join('');
    // Herrscherbild aus Wikimedia Commons (freie Lizenz, siehe docs/QUELLEN.md), sonst Platzhalter mit Anfangsbuchstaben.
    const face = (name: string, size: 'small' | 'big') => {
      const url = leaderImageUrl(name);
      return url
        ? `<img class="leader-face ${size}" alt="" src="${url}">`
        : `<span class="leader-face ${size} none" aria-hidden="true">${esc(name.charAt(0))}</span>`;
    };
    const sel = PERSONAS[this.people];
    this.leaderPick.hidden = !sel;
    if (!sel) {
      this.peopleHead.innerHTML = `<span class="swatch big" style="background: conic-gradient(#e8453c, #f2c230, #2fbf71, #3c7be8, #9b4de0, #e8453c)" aria-hidden="true"></span>
        <div class="people-title"><strong>Zufälliges Volk</strong><small>Volk und Herrscher werden beim Start ausgelost.</small></div>`;
      this.peopleInfo.textContent = 'Jedes Volk hat eine eigene Spezialeinheit und eigene Städte; jeder Herrscher bringt zwei Eigenschaften mit.';
    } else {
      // Steckbrief: Wappen und Spezialeinheit (3D-Figur) in der gewählten Farbe.
      const color = slotColor(this.color >= 0 ? this.color : this.people);
      const u = UNIT_TYPES[sel.unique];
      const base = UNIT_TYPES[u.replaces ?? sel.unique];
      this.peopleHead.innerHTML = `<img class="emblem big" alt="" src="${emblemUrl(this.people, color, 96)}">
        <div class="people-title"><strong>${esc(sel.people)}</strong><small>${sel.leaders.length} Herrscher zur Wahl · Hauptstadt ${esc(sel.cities[0])}</small></div>
        <figure class="people-unit"><img alt="" src="${unitPortraitUrl(sel.unique, 'lowpoly', color)}"><figcaption>${esc(u.name)}</figcaption></figure>`;
      const diff: string[] = [];
      if (u.strength !== base.strength) diff.push(`Stärke ${u.strength} statt ${base.strength}`);
      if (u.ranged !== base.ranged) diff.push(`Fernkampf ${u.ranged} statt ${base.ranged}`);
      if (u.moves !== base.moves) diff.push(`Bewegung ${u.moves} statt ${base.moves}`);
      if (u.workRate) diff.push(`arbeitet ${Math.round((u.workRate - 1) * 100)} % schneller`);
      if (u.sight !== base.sight) diff.push(`Sicht ${u.sight} statt ${base.sight}`);
      if ((u.cityDefense ?? 0) !== (base.cityDefense ?? 0)) diff.push(`+${(u.cityDefense ?? 0) - (base.cityDefense ?? 0)} % Verteidigung in Städten`);
      if ((u.cargo ?? 0) !== (base.cargo ?? 0)) diff.push(`Ladung ${u.cargo ?? 0} statt ${base.cargo ?? 0}`);
      if (u.trade && !base.trade) diff.push('kann Handelsrouten errichten');
      if (u.startRank) diff.push(`startet als ${tipTerm(`rank:${u.startRank}`, esc(RANKS[u.startRank].name))}`);
      for (const a of u.startAwards ?? []) diff.push(`startet mit ${AWARDS[a].icon} ${tipTerm(`award:${AWARDS[a].key}`, esc(AWARDS[a].name))}`);
      // Verschachtelte Tooltips: Spezialeinheit, ersetzte Einheit, Rang und Auszeichnungen.
      this.peopleInfo.innerHTML = `<b>Spezialeinheit:</b> ${u.icon} ${tipTerm(`unit:${sel.unique}`, esc(u.name))} statt ${tipTerm(`unit:${u.replaces ?? sel.unique}`, esc(base.name))}${diff.length ? ` – ${diff.join(', ')}` : ''}.
        <br><b>Städte:</b> ${sel.cities.slice(0, 5).map(esc).join(', ')} …`;
      // Herrscherwahl: kompakte Knöpfe (Bild, Name, Eigenschafts-Symbole), dazu „Zufällig“.
      const opt = (r: number, name: string, extra: string, img: string) => {
        const on = this.ruler === r;
        return `<button type="button" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-ruler="${r}" class="leader-card">
          ${img}<span class="leader-text"><strong>${name}</strong><span class="leader-traits">${extra}</span></span></button>`;
      };
      this.leaderPick.innerHTML = [
        ...sel.leaders.map((l, r) => opt(r, esc(l.name), l.traits.map((t) => cardTip(`trait:${t}`, TRAITS[t].icon)).join(''), face(l.name, 'small'))),
        opt(-1, 'Zufällig', '', '<span class="leader-face small none" aria-hidden="true">🎲</span>'),
      ].join('');
    }
    // Steckbrief des gewählten Herrschers: großes Bild, Eigenschaften mit Wirkung, Kurztext (englische Wikipedia,
    // CC BY-SA) samt Quellen- und Bildnachweis – alles in einem Block, damit klar ist, wozu der Text gehört.
    const ruler = sel?.leaders[this.ruler];
    this.leaderBioEl.hidden = !ruler;
    if (ruler) {
      const bio = leaderBio(ruler.name);
      const credit = bio
        ? `<small class="leader-credit">Text: <a href="${bio.url}" target="_blank" rel="noopener">Wikipedia – ${esc(bio.article)}</a>${bio.shortened ? ' (gekürzt)' : ''},
          <a href="${bio.textLicense.url}" target="_blank" rel="noopener">${esc(bio.textLicense.name)}</a>${bio.image
            ? ` · Bild: ${esc(bio.image.artist)}, <a href="${bio.image.source}" target="_blank" rel="noopener">${esc(bio.image.license)}</a>` : ''}</small>`
        : '';
      this.leaderBioEl.innerHTML = `${face(ruler.name, 'big')}
        <div class="leader-about">
          <strong class="leader-title">${esc(ruler.name)}</strong>
          ${ruler.traits.map((t) => `<div class="trait-line">${TRAITS[t].icon} <b>${tipTerm(`trait:${t}`, esc(TRAITS[t].name))}</b> – ${esc(TRAITS[t].description)}</div>`).join('')}
          ${bio ? `<p lang="en">${esc(bio.text)}</p>` : ''}
          ${credit}
        </div>`;
    }
    // „Farbe des Volks“ zeigt die Farbe des gewählten Volks (bei Zufall ein Farbkreis).
    const own = this.people >= 0 ? `background: ${hex(slotColor(this.people))}` : 'background: conic-gradient(#e8453c, #f2c230, #2fbf71, #3c7be8, #9b4de0, #e8453c)';
    const dot = (c: number, style: string, label: string) => {
      const on = this.color === c;
      return `<button type="button" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-color="${c}" class="color-dot${c < 0 ? ' auto' : ''}"
        style="${style}" title="${label}" aria-label="${label}"></button>`;
    };
    this.colorPick.innerHTML = [
      dot(-1, own, 'Farbe des Volks'),
      ...Array.from({ length: PLAYER_COLOR_COUNT }, (_, c) => dot(c, `background: ${hex(slotColor(c))}`, PLAYER_COLOR_NAMES[c] ?? `Farbe ${c + 1}`)),
    ].join('');
    const p = PERSONAS[this.people];
    this.leaderName.placeholder = p?.leaders[this.ruler]?.name ?? 'nach Zufall';
    this.peopleName.placeholder = p ? p.people : 'nach Zufall';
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
      // Kaputte Einträge ignorieren.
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
      // Speicher voll/gesperrt: dann eben ohne Erinnerung.
    }
  }

  /** Neues Spiel. randomSeed = true würfelt neu, sonst wird der Seed aus dem Eingabefeld genommen. */
  requestNewMap(randomSeed: boolean, ask = true): void {
    if (ask && !this.confirmDiscard()) return;
    let seed = Number.parseInt(this.seed.value, 10);
    if (randomSeed || !Number.isFinite(seed)) seed = Math.floor(Math.random() * 1_000_000);
    this.seed.value = String(seed);
    // Fokus zurück aufs Spiel, sonst landen Tastenkürzel im Eingabefeld.
    (document.activeElement as HTMLElement | null)?.blur();
    this.unpin();
    this.onNewMap(this.currentOptions(seed));
  }

  /** Aktuelle Einstellungen der Kopfleiste (Seed aus dem Feld bzw. übergeben). */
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
      ...(this.people >= 0 && this.ruler >= 0 ? { ruler: this.ruler } : {}),
      ...(this.color >= 0 ? { color: this.color } : {}),
      ...(cleanName(this.leaderName.value) ? { leaderName: cleanName(this.leaderName.value) } : {}),
      ...(cleanName(this.peopleName.value) ? { peopleName: cleanName(this.peopleName.value) } : {}),
    };
  }

  /** Einstellungen eines geladenen Spiels in die Kopfleiste übernehmen. */
  showOptions(o: NewGameOptions): void {
    const s = MAP_SIZES.find((m) => m.width === o.width && m.height === o.height);
    if (s) this.size.value = s.key;
    this.script.value = o.script;
    this.sea.value = o.seaLevel;
    this.climate.value = o.climate;
    this.difficulty.value = o.difficulty ?? 'normal';
    this.elimination.value = o.elimination ?? 'cities';
    this.people = o.leader ?? -1;
    this.ruler = o.leader !== undefined ? (o.ruler ?? -1) : -1;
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
      this.info.innerHTML = `<h2>Unerforschtes Gebiet</h2><dl><dt>Feld</dt><dd>${c}, ${r}</dd></dl>`;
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
          ? ` <small>– braucht ${TECHS[TechId.Fishing].name}</small>`
          : ` <small>– braucht ${IMPROVEMENTS[RESOURCE_IMPROVEMENT[res.key]]?.name ?? 'Verbesserung'}</small>`;
      }
      rows.push(`<dt>Ressource</dt><dd>${res.icon} ${res.name} <small>(${RESOURCE_KIND_NAME[res.kind]})</small>${hint}</dd>`);
    }
    const imp = IMPROVEMENTS[map.improvement[i]];
    if (imp || map.road[i]) {
      rows.push(`<dt>Ausbau</dt><dd>${[imp ? `${imp.icon} ${imp.name}` : '', map.road[i] ? '🛤️ Straße' : ''].filter(Boolean).join(' · ')}</dd>`);
    }
    if (map.pollution[i]) rows.push(`<dt>Umwelt</dt><dd>verschmutzt: −1 auf jeden Ertrag (Arbeiter: Säubern)</dd>`);
    if (touchesRiver(map, i)) rows.push(`<dt>Fluss</dt><dd>+1 Handel, +${RIVER_DEFENSE} % gegen Angriffe über den Fluss</dd>`);
    rows.push(`<dt>Bewegung</dt><dd>${Number.isFinite(move) ? move : 'unpassierbar'}</dd>`);
    rows.push(`<dt>Verteidigung</dt><dd>${def > 0 ? `+${def} %` : '–'}</dd>`);
    rows.push(`<dt>Feld</dt><dd>${c}, ${r}${fog && fog[i] === 1 ? ' · im Nebel' : ''}</dd>`);
    this.info.innerHTML = `
      <h2>${tileName(t, rl, f)}</h2>
      <div class="yields">
        <span title="Nahrung">🌾 ${y.food}</span>
        <span title="Produktion">⚒️ ${y.prod}</span>
        <span title="Handel">💰 ${y.trade}</span>
      </div>
      <dl>${rows.join('')}</dl>`;
  }
}
