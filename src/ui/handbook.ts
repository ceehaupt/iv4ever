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
import './handbook.css';

/**
 * Handbook (F1): all game content straight from the rule tables, with short texts of our own.
 * Loaded only when opened (separate code chunk).
 */
type Tab = CatalogTab | 'basics';

const TABS: [Tab, string][] = [
  ['basics', 'Basics'], ['peoples', 'Civilizations'], ['terrain', 'Terrain'], ['resources', 'Resources'], ['units', 'Units'], ['veterancy', 'Ranks'],
  ['buildings', 'Buildings'], ['wonders', 'Wonders & project'], ['techs', 'Technologies'], ['doctrines', 'Doctrines'], ['tenets', 'Religion'],
];

const CHAPTERS: { title: string; tabs: Tab[] }[] = [
  { title: 'Getting started', tabs: ['basics', 'peoples'] },
  { title: 'The world', tabs: ['terrain', 'resources'] },
  { title: 'Your civilization', tabs: ['techs', 'buildings', 'wonders', 'doctrines', 'tenets'] },
  { title: 'Your armies', tabs: ['units', 'veterancy'] },
];

const DESCRIPTIONS: Record<Tab, string> = {
  basics: 'From your first settlement to your place in history.',
  peoples: 'Meet the leaders, discover their traits, and compare unique units.',
  terrain: 'Read the land: yields, movement, and defensive advantages.',
  resources: 'Find the resources your cities and armies need, and learn how to use them.',
  units: 'Compare costs, movement, combat strength, and special abilities.',
  veterancy: 'Turn experience and battlefield achievements into lasting advantages.',
  buildings: 'Plan the buildings that help your cities grow and prosper.',
  wonders: 'Discover world wonders and the Departure project.',
  techs: 'Follow the discoveries that unlock your civilization’s future.',
  doctrines: 'Choose the policies that shape your civilization.',
  tenets: 'Explore the beliefs and bonuses of your state religion.',
};

const tabName = (tab: Tab) => TABS.find(([key]) => key === tab)![1];
const searchEntries = [
  ...TABS.filter(([tab]) => tab !== 'basics').flatMap(([tab, chapter]) => {
    const data = catalog(tab as CatalogTab);
    return data.rows.map((row, entry) => ({ tab, chapter, entry, name: row[0].split('\n')[0],
      text: [...row[0].split('\n').slice(1), ...row.slice(1).map((cell, i) => `${data.head[i + 1]}: ${cell}`)].join(' · ') }));
  }),
  { tab: 'basics' as Tab, chapter: 'Basics', entry: -1, name: 'Your first turns', text: 'Found a city with a settler, choose research, give orders, and end your turn.' },
  { tab: 'basics' as Tab, chapter: 'Basics', entry: -1, name: 'Playing together', text: 'Online multiplayer lobby, invite friends, chat, turn timer, saved games, and private seat links. Take back End turn while others are moving.' },
  { tab: 'basics' as Tab, chapter: 'Basics', entry: -1, name: 'Victory', text: 'Win through conquest, domination, culture, Departure, or score at the turn limit.' },
];
const normalize = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase();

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
    ? `<details class="credits"><summary>Leader image credits · Wikimedia Commons</summary><ul>${items.join('')}</ul></details>`
    : '';
}

function table(head: string[], rows: string[][], rowAttrs: (i: number) => string = (i) => `data-entry="${i}"`): string {
  return `<table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead>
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
  return table(t.head, rows, (k) => `data-entry="${order[k]}" data-unit="${order[k]}"${UNIT_TYPES[order[k]].replaces !== undefined ? ' class="unique"' : ''}`);
}

function content(tab: Tab): string {
  switch (tab) {
    case 'basics':
      return `<div class="hb-basics">
        <section class="hb-first-turns"><h4>A civilization begins with a settlement.</h4><p>Lead your people from their first city to spaceflight. Explore, build, research, and decide what kind of history you want to make.</p>
          <ol class="hb-steps"><li><strong>Found your first city</strong><p>Use your settler to establish a home for your civilization. Cities turn food, production, and trade into growth and progress.</p></li>
          <li><strong>Choose your next discovery</strong><p>Set a research goal. New technologies unlock units, buildings, improvements, and policies.</p><button type="button" data-tab="techs">Explore technologies</button></li>
          <li><strong>Give your people their orders</strong><p>Explore with your units, improve the land with workers, and choose what your cities build.</p><button type="button" data-tab="units">Meet your units</button></li>
          <li><strong>End your turn</strong><p>When your orders are set, end the turn. Online, the world advances when every human player finishes or the turn timer runs out.</p></li></ol></section>
        <aside class="hb-field-notes"><h4>Keep these in mind</h4>
          <div><h5>Growth has its limits</h5><p>Mood and supply limit city growth. Luxury goods, buildings, and doctrines can help.</p><button type="button" data-tab="buildings">City buildings</button></div>
          <div><h5>Work the land</h5><p>Resources take effect once improved. A filled resource badge with a check mark shows it is active. Roads and rivers form your trade network.</p><button type="button" data-tab="resources">Resource guide</button></div>
          <div><h5>Choose your battles</h5><p>Health, terrain, rivers, and fortification affect combat. Check the combat preview before attacking. Civilizations start at peace; declare war first.</p><button type="button" data-tab="terrain">Read the terrain</button></div>
        </aside>
        <section class="hb-victory"><h4>More than one way to make history.</h4><p>Win through conquest, domination, culture, the grand project “Departure,” or the highest score at the turn limit.</p><button type="button" data-tab="wonders">Wonders & the Departure project</button></section>
        <section class="hb-online"><h4>Playing together</h4><p>Meet in the online lobby, choose your civilization, and let the host start the game. You can take back “End turn” while others are still moving. Games save on the server; return through “My games,” or use your private seat link on another device.</p></section>
      </div>`;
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
let query = '';
let returnFocus: HTMLElement | null = null;

function close(el: HTMLElement): void {
  el.hidden = true;
  closeTooltips();
  returnFocus?.focus({ preventScroll: true });
}

function renderReading(el: HTMLElement): void {
  closeTooltips();
  const words = normalize(query.trim()).split(/\s+/).filter(Boolean);
  const phrase = normalize(query.trim());
  const matches = words.length ? searchEntries.filter((entry) => words.every((word) => normalize(`${entry.chapter} ${entry.name} ${entry.text}`).includes(word)))
    .sort((a, b) => Number(normalize(b.name).includes(phrase)) - Number(normalize(a.name).includes(phrase))) : [];
  const searching = words.length > 0;
  const count = current === 'basics' ? null : catalog(current).rows.length;
  const heading = el.querySelector('.hb-chapter-heading')!;
  heading.innerHTML = `<div><h3 id="hb-chapter-title" tabindex="-1">${searching ? 'Search the handbook' : esc(tabName(current))}</h3>
    <p>${searching ? `Results for “${esc(query.trim())}”` : DESCRIPTIONS[current]}</p></div><span class="hb-entry-count" role="status">${searching ? `${matches.length} ${matches.length === 1 ? 'result' : 'results'}` : count === null ? 'Start here' : `${count} entries`}</span>`;
  const reading = el.querySelector<HTMLElement>('.handbook-content')!;
  reading.dataset.chapter = current;
  if (searching) {
    reading.innerHTML = matches.length
      ? `<ol class="hb-search-results">${matches.map((entry) => `<li><button type="button" data-result-tab="${entry.tab}" data-result-entry="${entry.entry}"><span class="hb-result-chapter">${esc(entry.chapter)}</span><strong>${esc(entry.name)}</strong><span>${esc(entry.text.replace(/\n/g, ' ').slice(0, 240))}${entry.text.length > 240 ? '…' : ''}</span></button></li>`).join('')}</ol>`
      : `<div class="hb-no-results"><h4>No matching entries</h4><p>Try a unit, technology, resource, or game concept, such as “Settler” or “growth.”</p><button type="button" data-clear-search>Clear search</button></div>`;
  } else reading.innerHTML = content(current);
  reading.scrollTop = 0;
  reading.scrollLeft = 0;
  el.querySelectorAll<HTMLElement>('.hb-sidebar [data-tab]').forEach((button) => {
    const active = !searching && button.dataset.tab === current;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  el.querySelector<HTMLElement>('[data-clear-search]')?.toggleAttribute('hidden', !query);
}

function navigate(el: HTMLElement, tab: Tab, entry?: number): void {
  current = tab;
  query = '';
  const input = el.querySelector<HTMLInputElement>('#hb-search')!;
  input.value = '';
  (el.querySelector('#hb-chapter-select') as HTMLSelectElement).value = current;
  renderReading(el);
  const row = entry === undefined ? null : el.querySelector<HTMLElement>(`tr[data-entry="${entry}"]`);
  const target = row ?? el.querySelector<HTMLElement>('#hb-chapter-title')!;
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
  if (row) {
    row.scrollIntoView({ block: 'center', inline: 'nearest' });
    row.classList.add('flash');
    setTimeout(() => row.classList.remove('flash'), 1600);
  }
}

function render(el: HTMLElement): void {
  closeTooltips(); // the old tab's terms disappear
  el.innerHTML = `<div class="handbook-box ui-dialog" role="dialog" aria-modal="true" aria-labelledby="hb-title">
    <header class="hb-header ui-header"><div class="hb-heading ui-heading"><svg class="hb-book" aria-hidden="true" viewBox="0 0 32 32" fill="none"><path d="M16 8C12 5 7 5 3 6v20c4-1 9-1 13 2 4-3 9-3 13-2V6c-4-1-9-1-13 2Zm0 0v20M7 11c2-.2 4 .2 6 1m-6 4c2-.2 4 .2 6 1m6-5c2-1 4-1.2 6-1m-6 6c2-1 4-1.2 6-1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg><div><h2 id="hb-title">Handbook</h2><p>A field guide to your civilization.</p></div></div>
      <div class="hb-search"><label class="visually-hidden" for="hb-search">Search handbook</label><input id="hb-search" type="search" placeholder="Search the handbook…" autocomplete="off" value="${esc(query)}" /><button type="button" data-clear-search aria-label="Clear search"${query ? '' : ' hidden'}>×</button></div>
      <button type="button" class="hb-close ui-close" data-close aria-label="Close handbook"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></button></header>
    <div class="hb-layout"><nav class="hb-sidebar ui-sidebar" aria-label="Handbook chapters">${CHAPTERS.map((group) => `<div class="hb-nav-group"><h3>${group.title}</h3>${group.tabs.map((tab) => `<button type="button" data-tab="${tab}"><span>${esc(tabName(tab))}</span>${tab === 'basics' ? '' : `<small>${catalog(tab).rows.length}</small>`}</button>`).join('')}</div>`).join('')}</nav>
      <div class="hb-reading"><label class="hb-mobile-chapter" for="hb-chapter-select">Chapter<select id="hb-chapter-select">${CHAPTERS.map((group) => `<optgroup label="${group.title}">${group.tabs.map((tab) => `<option value="${tab}"${tab === current ? ' selected' : ''}>${esc(tabName(tab))}</option>`).join('')}</optgroup>`).join('')}</select></label>
      <div class="hb-chapter-heading"></div><div class="handbook-content" role="region" aria-labelledby="hb-chapter-title" tabindex="0"></div></div></div>
    <footer class="hb-footer ui-footer"><span>Hover or focus highlighted terms for details.</span><div class="ui-footer-actions"><span class="ui-key-hint"><kbd>Esc</kbd> Close</span><button type="button" class="primary" data-close>Done</button></div></footer></div>`;
  renderReading(el);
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
        close(el);
        return;
      }
      if (t.closest('[data-clear-search]')) {
        query = '';
        (el.querySelector('#hb-search') as HTMLInputElement).value = '';
        renderReading(el);
        el.querySelector<HTMLInputElement>('#hb-search')!.focus();
        return;
      }
      const tab = t.closest<HTMLElement>('[data-tab]')?.dataset.tab as Tab | undefined;
      if (tab) {
        navigate(el, tab);
        return;
      }
      const result = t.closest<HTMLElement>('[data-result-tab]');
      if (result) {
        const entry = Number(result.dataset.resultEntry);
        navigate(el, result.dataset.resultTab as Tab, entry < 0 ? undefined : entry);
        return;
      }
      // Jump from "Civilizations" to the unique unit in the unit list: switch tab, scroll there, highlight briefly
      const unit = t.closest<HTMLElement>('[data-goto-unit]')?.dataset.gotoUnit;
      if (unit !== undefined) {
        navigate(el, 'units', Number(unit));
      }
    });
    el.addEventListener('input', (e) => {
      if ((e.target as HTMLElement).id !== 'hb-search') return;
      query = (e.target as HTMLInputElement).value;
      renderReading(el);
    });
    el.addEventListener('change', (e) => {
      if ((e.target as HTMLElement).id === 'hb-chapter-select') navigate(el, (e.target as HTMLSelectElement).value as Tab);
    });
    el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' || e.key === 'F1') { e.preventDefault(); close(el); return; }
      if (e.key !== 'Tab') return;
      const focusable = [...el.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, a[href], summary, [tabindex="0"]')].filter((x) => x.getClientRects().length);
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    });
  }
  returnFocus = document.activeElement as HTMLElement | null;
  query = '';
  render(el);
  el.hidden = false;
  el.querySelector<HTMLElement>('[data-close]')!.focus();
}
