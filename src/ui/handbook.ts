import { INFLUENCE_ALLY, INFLUENCE_FRIEND } from '../sim/rules/cityStates';
import { emblemUrl } from '../render/emblems';
import { PLAYER_COLORS, slotColor } from '../render/palette';
import type { UnitStyle } from '../render/unitLayer';
import { unitPortraitUrl } from '../render/unitPortrait';
import type { FigureStyle } from '../render/unitFigureStyle';
import { t } from '../i18n';
import * as N from '../i18n/rules';
import { catalog, type CatalogTab, peopleWith } from '../sim/rules/catalog';
import { RESOURCE_IMPROVEMENT } from '../sim/rules/improvements';
import { PERSONAS } from '../sim/rules/leaders';
import { RESOURCES } from '../sim/rules/resources';
import { TRAITS, type TraitKey } from '../sim/rules/traits';
import { UNIT_TYPES } from '../sim/rules/units';
import { linkify, techUnlockHtml, tipTerm } from './glossary';
import { TECHS } from '../sim/rules/techs';
import { Feature, FEATURE, Relief, RELIEF, Terrain, TERRAIN } from '../sim/rules/terrain';
import type { TileSpec, TileStyle } from '../render/tilePreview';
import { leaderBio, leaderImageUrl } from './leaderBios';
import { closeTooltips, installTooltips, setTooltipUnitLook } from './tooltip';
import './handbook.css';

/**
 * Handbook (F1): all game content straight from the rule tables, with short texts of our own.
 * Loaded only when opened (separate code chunk).
 */
type Tab = CatalogTab | 'basics';

const TABS: Tab[] = ['basics', 'peoples', 'traits', 'terrain', 'resources', 'units', 'veterancy', 'buildings', 'wonders', 'techs', 'doctrines', 'tenets'];

const CHAPTERS: { title: () => string; tabs: Tab[] }[] = [
  { title: () => t('hb.chapter.start'), tabs: ['basics', 'peoples', 'traits'] },
  { title: () => t('hb.chapter.world'), tabs: ['terrain', 'resources'] },
  { title: () => t('hb.chapter.civ'), tabs: ['techs', 'buildings', 'wonders', 'doctrines', 'tenets'] },
  { title: () => t('hb.chapter.armies'), tabs: ['units', 'veterancy'] },
];

const tabName = (tab: Tab) => t(`hb.tab.${tab}`);
const description = (tab: Tab) => t(`hb.desc.${tab}`);

/** Search index (built on first use, in the current language). */
let searchIndex: { tab: Tab; chapter: string; entry: number; name: string; text: string }[] | null = null;
function searchEntries() {
  searchIndex ??= [
    ...TABS.filter((tab) => tab !== 'basics').flatMap((tab) => {
      const data = catalog(tab as CatalogTab);
      const chapter = tabName(tab);
      return data.rows.map((row, entry) => ({ tab, chapter, entry, name: row[0].split('\n')[0],
        text: [...row[0].split('\n').slice(1), ...row.slice(1).map((cell, i) => `${data.head[i + 1]}: ${cell}`)].join(' · ') }));
    }),
    { tab: 'basics' as Tab, chapter: tabName('basics'), entry: -1, name: t('hb.search.firstTurns'), text: t('hb.search.firstTurnsText') },
    { tab: 'basics' as Tab, chapter: tabName('basics'), entry: -1, name: t('hb.search.together'), text: t('hb.search.togetherText') },
    { tab: 'basics' as Tab, chapter: tabName('basics'), entry: -1, name: t('hb.search.victory'), text: t('hb.search.victoryText') },
    { tab: 'basics' as Tab, chapter: tabName('basics'), entry: -1, name: t('hb.search.cityStates'), text: t('hb.search.cityStatesText') },
    { tab: 'basics' as Tab, chapter: tabName('basics'), entry: -1, name: t('hb.search.negotiation'), text: t('hb.search.negotiationText') },
  ];
  return searchIndex;
}
const normalize = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase();

/** Table; `rowAttrs` supplies extra attributes per row (class, jump target). */
const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** Image credits for the leaders (Commons, author and license per image) – expandable below the civilizations table. */
function leaderCredits(): string {
  const items = PERSONAS.flatMap((p, slot) => p.leaders.map((l, r) => ({ l, shown: N.leaderName(slot, r) }))).flatMap(({ l, shown }) => {
    const b = leaderBio(l.name);
    return b?.image
      ? [`<li>${esc(shown)}: ${esc(b.image.artist || t('ui.unknownArtist'))}, <a href="${b.image.source}" target="_blank" rel="noopener">${esc(b.image.license)}</a></li>`]
      : [];
  });
  return items.length
    ? `<details class="credits"><summary>${esc(t('hb.leaderCredits'))}</summary><ul>${items.join('')}</ul></details>`
    : '';
}

function table(head: string[], rows: string[][], rowAttrs: (i: number) => string = (i) => `data-entry="${i}"`): string {
  return `<table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r, i) => `<tr ${rowAttrs(i)}>${r.map((c) => `<td>${c.replace(/\n/g, '<br>')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

/** Every line of a cell with known terms linked (nested tooltips). */
const linkLines = (c: string) => c.split('\n').map((l) => linkify(l)).join('\n');

/** Required resources (keys) as terms with their own tooltip. */
function resourceTerms(keys: readonly string[]): string {
  return keys.map((k) => {
    const r = RESOURCES.findIndex((x) => x?.key === k);
    return r >= 0 ? tipTerm(`resource:${r}`, esc(N.resourceName(r))) : esc(k);
  }).join(', ') || '–';
}

/** Unit image in the configured style (low-poly figure or badge). */
function portrait(type: number): string {
  return `<img class="unit-portrait${options.unitStyle !== 'badge' ? ' lowpoly' : ''}" alt="" src="${unitPortraitUrl(type, options.unitStyle, options.color, options.figureStyle)}">`;
}

/**
 * Units with an image in the selected style. Unique units of the civilizations are indented directly below the
 * unit they replace; values that differ from it are highlighted.
 */
function unitTable(): string {
  const data = catalog('units');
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
    const tag = base ? `<span class="unit-tag" title="${esc(t('hb.uniqueOnly'))}">${crest}${esc(t('hb.unitTag', { people: peopleWith(u), base: N.unitName(u.replaces!) }))}</span>` : '';
    const name = `<span class="unit-name">${img}<span>${esc(N.unitName(i))}${tag}</span></span>`;
    // Known terms (technology, ranks, awards …) as nested tooltips; resources with their own tooltip.
    const resCol = data.cols.indexOf('resources') - 1;
    const fmt = (cells: string[], type: number) => cells.map((c, k) => (k === resCol ? resourceTerms(UNIT_TYPES[type].resources) : linkLines(c)));
    const rawBase = u.replaces !== undefined ? data.rows[u.replaces].slice(1) : null;
    const stats = fmt(data.rows[i].slice(1), i);
    const baseStats = rawBase && fmt(rawBase, u.replaces!);
    // Highlight differences – in multi-line cells (Special) only the new lines.
    const diff = (c: string, k: number): string => {
      if (!baseStats || !rawBase || baseStats[k] === c) return c;
      const was = baseStats[k].split('\n');
      const title = `${esc(N.unitName(u.replaces!))}: ${rawBase[k].replace(/\n/g, ', ').replace(/"/g, '&quot;')}`;
      return c.split('\n').map((line) => (was.includes(line) ? line : `<b class="unit-diff" title="${title}">${line}</b>`)).join('\n');
    };
    return [name, ...stats.map(diff)];
  });
  return table(data.head, rows, (k) => `data-entry="${order[k]}" data-unit="${order[k]}"${UNIT_TYPES[order[k]].replaces !== undefined ? ' class="unique"' : ''}`);
}

/** Resources: kind and required improvement as terms with their own tooltip. */
function resourceTable(): string {
  const data = catalog('resources');
  const kindCol = data.cols.indexOf('kind');
  const reqCol = data.cols.indexOf('requires');
  const rows = RESOURCES.flatMap((r, i) => (r ? [i] : [])).map((i, k) => data.rows[k].map((c, col) => {
    const key = RESOURCES[i]!.key;
    if (col === kindCol) return tipTerm(`resourcekind:${RESOURCES[i]!.kind}`, esc(c));
    if (col === reqCol && RESOURCE_IMPROVEMENT[key]) return tipTerm(`improvement:${RESOURCE_IMPROVEMENT[key]}`, esc(c));
    return esc(c);
  }));
  return table(data.head, rows);
}

/**
 * Preview tile per row of the terrain table (same order as the catalog: terrains, reliefs, features) –
 * reliefs and features on a typical ground.
 */
function terrainSpecs(): TileSpec[] {
  const onFeature: Record<number, TileSpec> = {
    [Feature.Forest]: [Terrain.Grassland, Relief.Flat, Feature.Forest], [Feature.Jungle]: [Terrain.Grassland, Relief.Flat, Feature.Jungle],
    [Feature.Ice]: [Terrain.Ocean, Relief.Flat, Feature.Ice], [Feature.Floodplain]: [Terrain.Desert, Relief.Flat, Feature.Floodplain],
  };
  return [
    ...TERRAIN.map((_, i): TileSpec => [i, Relief.Flat, Feature.None]),
    ...RELIEF.slice(1).map((_, i): TileSpec => [i + 1 === Relief.Mountain ? Terrain.Plains : Terrain.Grassland, i + 1, Feature.None]),
    ...FEATURE.slice(1).map((_, i): TileSpec => onFeature[i + 1] ?? [Terrain.Grassland, Relief.Flat, i + 1]),
  ];
}

/** Terrain: hex tile preview before the name (images rendered after the table appears, see fillTilePreviews). */
function terrainTable(): string {
  const data = catalog('terrain');
  return table(data.head, data.rows.map((r, k) => r.map((c, col) => (col === 0
    ? `<span class="unit-name"><img class="tile-preview" alt="" data-tile="${k}"><span>${esc(c)}</span></span>` : linkLines(c)))));
}

/** Render the terrain previews (Pixi, loaded on demand) and put them into the table. */
function fillTilePreviews(root: HTMLElement): void {
  const imgs = root.querySelectorAll<HTMLImageElement>('img.tile-preview');
  if (!imgs.length) return;
  void import('../render/tilePreview').then(({ tilePreviewUrls }) => tilePreviewUrls(terrainSpecs(), options.tileStyle)).then((urls) => {
    imgs.forEach((img) => {
      const url = urls[Number(img.dataset.tile)];
      if (url) img.src = url;
    });
  }).catch(() => undefined);
}

/** Leader traits: every leader with their own tooltip (portrait, traits, short text). */
function traitTable(): string {
  const data = catalog('traits');
  const keys = Object.keys(TRAITS) as TraitKey[];
  const leaderCol = data.cols.indexOf('leaders');
  return table(data.head, data.rows.map((row, k) => row.map((c, col) => {
    if (col === 0) return esc(c);
    if (col !== leaderCol) return linkLines(c);
    return PERSONAS.flatMap((p, slot) => p.leaders.flatMap((l, r) => (l.traits.includes(keys[k])
      ? [`${tipTerm(`leader:${slot}.${r}`, esc(N.leaderName(slot, r)))} (${esc(N.peopleName(slot))})`] : []))).join('\n') || '–';
  })));
}

/** Technologies: prerequisites and everything unlocked as terms with their own tooltip. */
function techTable(): string {
  const data = catalog('techs');
  const pre = data.cols.indexOf('prereqs');
  const unl = data.cols.indexOf('unlocks');
  const name = data.cols.indexOf('name');
  const rows = data.rows.map((r, id) => r.map((c, col) => {
    if (col === name) return tipTerm(`tech:${id}`, esc(c));
    if (col === pre) return TECHS[id].prereqs.map((p) => tipTerm(`tech:${p}`, esc(N.techName(p)))).join(', ') || '–';
    if (col === unl) return techUnlockHtml(id).join('\n') || '–';
    return esc(c);
  }));
  return table(data.head, rows);
}

function content(tab: Tab): string {
  switch (tab) {
    case 'basics':
      return `<div class="hb-basics">
        <section class="hb-first-turns"><h4>${t('hb.basics.title')}</h4><p>${linkify(t('hb.basics.intro'))}</p>
          <ol class="hb-steps"><li><strong>${t('hb.basics.found')}</strong><p>${linkify(t('hb.basics.foundText'))}</p></li>
          <li><strong>${t('hb.basics.research')}</strong><p>${linkify(t('hb.basics.researchText'))}</p><button type="button" data-tab="techs">${t('hb.basics.researchLink')}</button></li>
          <li><strong>${t('hb.basics.orders')}</strong><p>${linkify(t('hb.basics.ordersText'))}</p><button type="button" data-tab="units">${t('hb.basics.ordersLink')}</button></li>
          <li><strong>${t('hb.basics.endTurn')}</strong><p>${linkify(t('hb.basics.endTurnText'))}</p></li></ol></section>
        <aside class="hb-field-notes"><h4>${t('hb.basics.notes')}</h4>
          <div><h5>${t('hb.basics.growth')}</h5><p>${linkify(t('hb.basics.growthText'))}</p><button type="button" data-tab="buildings">${t('hb.basics.growthLink')}</button></div>
          <div><h5>${t('hb.basics.land')}</h5><p>${linkify(t('hb.basics.landText'))}</p><button type="button" data-tab="resources">${t('hb.basics.landLink')}</button></div>
          <div><h5>${t('hb.basics.battles')}</h5><p>${linkify(t('hb.basics.battlesText'))}</p><button type="button" data-tab="terrain">${t('hb.basics.battlesLink')}</button></div>
        </aside>
        <section class="hb-victory"><h4>${t('hb.basics.victory')}</h4><p>${linkify(t('hb.basics.victoryText'))}</p><button type="button" data-tab="wonders">${t('hb.basics.victoryLink')}</button></section>
        <section class="hb-online"><h4>${t('hb.basics.online')}</h4><p>${linkify(t('hb.basics.onlineText'))}</p></section>
        <section class="hb-online hb-city-states"><h4>${t('hb.basics.cityStates')}</h4><p>${linkify(t('hb.basics.cityStatesText', { friend: INFLUENCE_FRIEND, ally: INFLUENCE_ALLY }))}</p></section>
        <section class="hb-online hb-negotiation"><h4>${t('hb.basics.negotiation')}</h4><p>${linkify(t('hb.basics.negotiationText'))}</p></section>
      </div>`;
    case 'units':
      return unitTable();
    case 'peoples': {
      // Emblem before the civilization's name; unique unit with image and jump to the unit list
      const data = catalog(tab);
      const col = data.cols.indexOf('unique');
      const leaderCol = data.cols.indexOf('leaders');
      const rows = data.rows.map((r, i) => {
        const out = [`<span class="unit-name"><img class="emblem" alt="" src="${emblemUrl(i, slotColor(i))}"><span>${r[0]}</span></span>`, ...r.slice(1)];
        // Per leader: portrait (Commons, credit in the title and below the table), name and traits – only with their
        // titles; the (nested) tooltip shows the full effect.
        out[leaderCol] = PERSONAS[i].leaders.map((l, r) => {
          const url = leaderImageUrl(l.name);
          const img = leaderBio(l.name)?.image;
          const face = url && img ? `<img class="leader-face hb" alt="" src="${url}" title="${esc(t('hb.imageCredit', { artist: img.artist, license: img.license }))}">` : '';
          return `<div class="leader-row">${face}<b>${tipTerm(`leader:${i}.${r}`, esc(N.leaderName(i, r)))}</b><span class="trait-list">${l.traits.map((k) => tipTerm(`trait:${k}`, `${TRAITS[k].icon} ${esc(N.traitName(k))}`)).join('')}</span></div>`;
        }).join('');
        const u = PERSONAS[i].unique;
        const base = UNIT_TYPES[u].replaces ?? u;
        out[col] = `<button type="button" class="unit-link" data-goto-unit="${u}" title="${esc(t('hb.showInUnits'))}">
          ${portrait(u)}<span><b>${esc(N.unitName(u))}</b><small>${esc(t('hb.replaces', { base: N.unitName(base) }))}</small></span></button>`;
        return out;
      });
      return table(data.head, rows) + leaderCredits();
    }
    case 'resources':
      return resourceTable();
    case 'techs':
      return techTable();
    case 'traits':
      return traitTable();
    case 'terrain':
      return terrainTable();
    default: {
      const data = catalog(tab);
      return table(data.head, data.rows.map((r) => r.map((c, k) => (k === 0 ? esc(c) : linkLines(c)))));
    }
  }
}

export interface HandbookOptions {
  figureStyle?: FigureStyle;
  /** Unit images as on the map (setting "Units"). */
  unitStyle: UnitStyle;
  /** Player color for the unit images. */
  color: number;
  /** Terrain previews as on the map: simple view or detailed view at the current quality level. */
  tileStyle: TileStyle;
}

let current: Tab = 'basics';
let options: HandbookOptions = { unitStyle: 'lowpoly', color: PLAYER_COLORS[0], tileStyle: 2 };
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
  const matches = words.length ? searchEntries().filter((entry) => words.every((word) => normalize(`${entry.chapter} ${entry.name} ${entry.text}`).includes(word)))
    .sort((a, b) => Number(normalize(b.name).includes(phrase)) - Number(normalize(a.name).includes(phrase))) : [];
  const searching = words.length > 0;
  const count = current === 'basics' ? null : catalog(current).rows.length;
  const heading = el.querySelector('.hb-chapter-heading')!;
  heading.innerHTML = `<div><h3 id="hb-chapter-title" tabindex="-1">${searching ? esc(t('hb.searchTitle')) : esc(tabName(current))}</h3>
    <p>${searching ? esc(t('hb.resultsFor', { query: query.trim() })) : esc(description(current))}</p></div><span class="hb-entry-count" role="status">${esc(searching ? t('hb.results', { n: matches.length }) : count === null ? t('hb.startHere') : t('hb.entries', { n: count }))}</span>`;
  const reading = el.querySelector<HTMLElement>('.handbook-content')!;
  reading.dataset.chapter = current;
  if (searching) {
    reading.innerHTML = matches.length
      ? `<ol class="hb-search-results">${matches.map((entry) => `<li><button type="button" data-result-tab="${entry.tab}" data-result-entry="${entry.entry}"><span class="hb-result-chapter">${esc(entry.chapter)}</span><strong>${esc(entry.name)}</strong><span>${esc(entry.text.replace(/\n/g, ' ').slice(0, 240))}${entry.text.length > 240 ? '…' : ''}</span></button></li>`).join('')}</ol>`
      : `<div class="hb-no-results"><h4>${esc(t('hb.noResults'))}</h4><p>${esc(t('hb.noResultsText'))}</p><button type="button" data-clear-search>${esc(t('hb.clearSearch'))}</button></div>`;
  } else {
    reading.innerHTML = content(current);
    fillTilePreviews(reading);
  }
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
    <header class="hb-header ui-header"><div class="hb-heading ui-heading"><svg class="hb-book" aria-hidden="true" viewBox="0 0 32 32" fill="none"><path d="M16 8C12 5 7 5 3 6v20c4-1 9-1 13 2 4-3 9-3 13-2V6c-4-1-9-1-13 2Zm0 0v20M7 11c2-.2 4 .2 6 1m-6 4c2-.2 4 .2 6 1m6-5c2-1 4-1.2 6-1m-6 6c2-1 4-1.2 6-1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg><div><h2 id="hb-title">${esc(t('hb.title'))}</h2><p>${esc(t('hb.subtitle'))}</p></div></div>
      <div class="hb-search"><label class="visually-hidden" for="hb-search">${esc(t('hb.searchLabel'))}</label><input id="hb-search" type="search" placeholder="${esc(t('hb.searchPlaceholder'))}" autocomplete="off" value="${esc(query)}" /><button type="button" data-clear-search aria-label="${esc(t('hb.clearSearch'))}"${query ? '' : ' hidden'}>×</button></div>
      <button type="button" class="hb-close ui-close" data-close aria-label="${esc(t('hb.close'))}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></button></header>
    <div class="hb-layout"><nav class="hb-sidebar ui-sidebar" aria-label="${esc(t('hb.chapters'))}">${CHAPTERS.map((group) => `<div class="hb-nav-group"><h3>${esc(group.title())}</h3>${group.tabs.map((tab) => `<button type="button" data-tab="${tab}"><span>${esc(tabName(tab))}</span>${tab === 'basics' ? '' : `<small>${catalog(tab).rows.length}</small>`}</button>`).join('')}</div>`).join('')}</nav>
      <div class="hb-reading"><label class="hb-mobile-chapter" for="hb-chapter-select">${esc(t('hb.chapter'))}<select id="hb-chapter-select">${CHAPTERS.map((group) => `<optgroup label="${esc(group.title())}">${group.tabs.map((tab) => `<option value="${tab}"${tab === current ? ' selected' : ''}>${esc(tabName(tab))}</option>`).join('')}</optgroup>`).join('')}</select></label>
      <div class="hb-chapter-heading"></div><div class="handbook-content" role="region" aria-labelledby="hb-chapter-title" tabindex="0"></div></div></div>
    <footer class="hb-footer ui-footer"><span>${esc(t('hb.footer'))}</span><div class="ui-footer-actions"><span class="ui-key-hint"><kbd>Esc</kbd> ${esc(t('hb.closeKey'))}</span><button type="button" class="primary" data-close>${esc(t('hb.done'))}</button></div></footer></div>`;
  renderReading(el);
}

export function openHandbook(el: HTMLElement, opts: Partial<HandbookOptions> = {}): void {
  options = { ...options, ...opts };
  installTooltips();
  setTooltipUnitLook(options.unitStyle, options.color, options.figureStyle);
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
