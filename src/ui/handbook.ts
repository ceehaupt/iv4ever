import { emblemUrl } from '../render/emblems';
import { PLAYER_COLORS, slotColor } from '../render/palette';
import type { UnitStyle } from '../render/unitLayer';
import { unitPortraitUrl } from '../render/unitPortrait';
import { catalog, type CatalogTab, peopleWith } from '../sim/rules/catalog';
import { PERSONAS } from '../sim/rules/leaders';
import { TRAITS } from '../sim/rules/traits';
import { UNIT_TYPES } from '../sim/rules/units';
import { linkify, tipTerm } from './glossary';
import { leaderBio, leaderImageUrl } from './leaderBios';
import { closeTooltips, installTooltips, setTooltipUnitLook } from './tooltip';

/**
 * Handbook (F1): all game content straight from the rule tables, with short texts of our own.
 * Loaded only when opened (separate code chunk).
 */
type Tab = CatalogTab | 'basics';

const TABS: [Tab, string][] = [
  ['basics', 'Basics'], ['peoples', 'Civilizations'], ['terrain', 'Terrain'], ['resources', 'Resources'], ['units', 'Units'], ['veterancy', 'Ranks'],
  ['buildings', 'Buildings'], ['wonders', 'Wonders & project'], ['techs', 'Technologies'], ['doctrines', 'Doctrines'], ['tenets', 'Religion'],
];

/** Table; `rowAttrs` supplies extra attributes per row (class, jump target). */
const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** Image credits for the leaders (Commons, author and license per image) – expandable below the civilizations table. */
function leaderCredits(): string {
  const items = PERSONAS.flatMap((p) => p.leaders).flatMap((l) => {
    const b = leaderBio(l.name);
    return b?.image
      ? [`<li>${esc(l.name)}: ${esc(b.image.artist)}, <a href="${b.image.source}" target="_blank" rel="noopener">${esc(b.image.license)}</a></li>`]
      : [];
  });
  return items.length
    ? `<details class="credits"><summary>Bildnachweise (Wikimedia Commons)</summary><ul>${items.join('')}</ul></details>`
    : '';
}

function table(head: string[], rows: string[][], rowAttrs: (i: number) => string = () => ''): string {
  return `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r, i) => `<tr ${rowAttrs(i)}>${r.map((c) => `<td>${c.replace(/\n/g, '<br>')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

/** Unit image in the configured style (low-poly figure or badge). */
function portrait(type: number): string {
  return `<img class="unit-portrait${options.unitStyle === 'lowpoly' ? ' lowpoly' : ''}" alt="" src="${unitPortraitUrl(type, options.unitStyle, options.color)}">`;
}

/**
 * Units with an image in the selected style. Unique units of the civilizations are indented directly below the
 * unit they replace; values that differ from it are highlighted.
 */
function unitTable(): string {
  const t = catalog('units');
  const order: number[] = [];
  UNIT_TYPES.forEach((u, i) => {
    if (u.replaces !== undefined) return;
    order.push(i);
    UNIT_TYPES.forEach((s, j) => {
      if (s.replaces === i) order.push(j);
    });
  });
  const rows = order.map((i) => {
    const u = UNIT_TYPES[i];
    const img = portrait(i);
    const base = u.replaces !== undefined ? UNIT_TYPES[u.replaces] : null;
    const owner = PERSONAS.findIndex((p) => p.unique === i);
    const crest = owner >= 0 ? `<img class="emblem tiny" alt="" src="${emblemUrl(owner, slotColor(owner))}">` : '';
    const tag = base ? `<span class="unit-tag" title="Buildable only by this civilization">${crest}${peopleWith(u)} · replaces ${base.name}</span>` : '';
    const name = `<span class="unit-name">${img}<span>${u.name}${tag}</span></span>`;
    // Special: known terms (ranks, awards …) as nested tooltips
    const traitCol = t.head.indexOf('Special') - 1;
    const fmt = (cells: string[]) => cells.map((c, k) => (k === traitCol ? c.split('\n').map((l) => linkify(l)).join('\n') : c));
    const rawBase = u.replaces !== undefined ? t.rows[u.replaces].slice(1) : null;
    const stats = fmt(t.rows[i].slice(1));
    const baseStats = rawBase && fmt(rawBase);
    // Highlight differences – in multi-line cells (Special) only the new lines.
    const diff = (c: string, k: number): string => {
      if (!baseStats || !rawBase || baseStats[k] === c) return c;
      const was = baseStats[k].split('\n');
      const title = `${UNIT_TYPES[u.replaces!].name}: ${rawBase[k].replace(/\n/g, ', ').replace(/"/g, '&quot;')}`;
      return c.split('\n').map((line) => (was.includes(line) ? line : `<b class="unit-diff" title="${title}">${line}</b>`)).join('\n');
    };
    return [name, ...stats.map(diff)];
  });
  return table(t.head, rows, (k) => `data-unit="${order[k]}"${UNIT_TYPES[order[k]].replaces !== undefined ? ' class="unique"' : ''}`);
}

function content(tab: Tab): string {
  switch (tab) {
    case 'basics':
      return `<p>The goal is to lead a civilization from its first settlement to spaceflight. You can win by conquest,
        domination, culture, the grand project "Departure" or the highest score at the turn limit.</p>
        <ul>
          <li><b>Cities</b> grow through food, build with production and generate trade (research/gold).</li>
          <li><b>Mood</b> and <b>supply</b> limit growth: luxury goods, buildings and doctrines help.</li>
          <li><b>Workers</b> improve tiles; resources only take effect once improved – on the map a filled badge with ✓ shows this. Roads and rivers form the trade network.</li>
          <li><b>Combat</b>: hit points, terrain, rivers and fortification count; the preview shows the chance of victory.</li>
          <li><b>Diplomacy</b>: the default state is peace; war must be declared. Trade with gold and technologies.</li>
        </ul>
        <p>You can find all numbers in the other tabs as well as in <code>docs/RULES.md</code> and <code>docs/RULES-DATA.md</code>.</p>`;
    case 'units':
      return unitTable();
    case 'peoples': {
      // Emblem before the civilization's name; unique unit with image and jump to the unit list
      const t = catalog(tab);
      const col = t.head.indexOf('Unique unit');
      const leaderCol = t.head.indexOf('Leaders and traits');
      const rows = t.rows.map((r, i) => {
        const out = [`<span class="unit-name"><img class="emblem" alt="" src="${emblemUrl(i, slotColor(i))}"><span>${r[0]}</span></span>`, ...r.slice(1)];
        // Per leader: portrait (Commons, credit in the title and below the table), name and traits – only with their
        // titles; the (nested) tooltip shows the full effect.
        out[leaderCol] = PERSONAS[i].leaders.map((l) => {
          const url = leaderImageUrl(l.name);
          const img = leaderBio(l.name)?.image;
          const face = url && img ? `<img class="leader-face hb" alt="" src="${url}" title="Image: ${esc(img.artist)}, ${esc(img.license)}">` : '';
          return `<div class="leader-row">${face}<b>${l.name}</b><span class="trait-list">${l.traits.map((k) => tipTerm(`trait:${k}`, `${TRAITS[k].icon} ${TRAITS[k].name}`)).join('')}</span></div>`;
        }).join('');
        const u = PERSONAS[i].unique;
        const base = UNIT_TYPES[UNIT_TYPES[u].replaces ?? u];
        out[col] = `<button type="button" class="unit-link" data-goto-unit="${u}" title="Show in the unit list">
          ${portrait(u)}<span><b>${UNIT_TYPES[u].name}</b><small>replaces ${base.name}</small></span></button>`;
        return out;
      });
      return table(t.head, rows) + leaderCredits();
    }
    default: {
      const t = catalog(tab);
      return table(t.head, t.rows);
    }
  }
}

export interface HandbookOptions {
  /** Unit images as on the map (setting "Units"). */
  unitStyle: UnitStyle;
  /** Player color for the unit images. */
  color: number;
}

let current: Tab = 'basics';
let options: HandbookOptions = { unitStyle: 'lowpoly', color: PLAYER_COLORS[0] };

function render(el: HTMLElement): void {
  closeTooltips(); // the old tab's terms disappear
  el.innerHTML = `<div class="panel handbook-box" role="dialog" aria-label="Handbook">
    <header><h2>Handbook</h2><button type="button" class="x" data-close aria-label="Close">✕</button></header>
    <nav>${TABS.map(([k, n]) => `<button type="button" data-tab="${k}" class="${k === current ? 'active' : ''}">${n}</button>`).join('')}</nav>
    <div class="handbook-content">${content(current)}</div></div>`;
}

export function openHandbook(el: HTMLElement, opts: Partial<HandbookOptions> = {}): void {
  options = { ...options, ...opts };
  installTooltips();
  setTooltipUnitLook(options.unitStyle, options.color);
  if (!el.dataset.bound) {
    el.dataset.bound = '1';
    el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === el || t.closest('[data-close]')) {
        el.hidden = true;
        closeTooltips();
        return;
      }
      const tab = t.closest<HTMLElement>('[data-tab]')?.dataset.tab as Tab | undefined;
      if (tab) {
        current = tab;
        render(el);
        return;
      }
      // Jump from "Civilizations" to the unique unit in the unit list: switch tab, scroll there, highlight briefly
      const unit = t.closest<HTMLElement>('[data-goto-unit]')?.dataset.gotoUnit;
      if (unit !== undefined) {
        current = 'units';
        render(el);
        const row = el.querySelector<HTMLElement>(`tr[data-unit="${unit}"]`);
        if (!row) return;
        row.scrollIntoView({ block: 'center' });
        row.classList.add('flash');
        row.tabIndex = -1;
        row.focus({ preventScroll: true });
        setTimeout(() => row.classList.remove('flash'), 1600);
      }
    });
  }
  render(el);
  el.hidden = false;
}
