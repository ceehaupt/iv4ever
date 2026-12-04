// Map editor: paint the map, place start tiles, save as a scenario or play right away.
// Separate page (editor.html), uses the game's renderer; the simulation doesn't run here.
import '../style.css';
import './editor.css';
import { t } from '../i18n';
import { translateDom } from '../i18n/dom';
import { featureName, reliefName, resourceName, terrainName, tileName } from '../i18n/rules';
import { say } from '../i18n/say';
import { confirmAction } from '../ui/actionModal';
import { escapeUi, gameIcon } from '../ui/gameChrome';
import { loadSettings } from '../ui/settings';
import { setColorblind } from '../render/palette';
import type { UnitView } from '../protocol';
import { GameRenderer, isTyping } from '../render/renderer';
import { tileDistance, tilesAround } from '../sim/hex';
import { createMap, touchesRiver } from '../sim/map';
import { generateWorld, type MapScript } from '../sim/mapgen';
import { RESOURCES } from '../sim/rules/resources';
import { Feature, FEATURE, isWater, RELIEF, TERRAIN, Terrain } from '../sim/rules/terrain';
import { UnitTypeId } from '../sim/rules/units';
import {
  clearRivers, decodeScenario, encodeScenario, MAX_STARTS, MIN_START_DISTANCE, type Scenario, startBlocker, tidyTile,
  toggleRiverEdge, validateScenario,
} from '../sim/scenario';
import { MAP_SIZES, mapSizeName, scriptName } from '../ui/hud';
import { ScenarioError } from '../sim/scenario';
import { EDITOR_DRAFT, SCENARIO_STORAGE } from './shared';

// Static texts of editor.html in the chosen language.
translateDom();
document.title = t('editor.pageTitle');
for (const el of document.querySelectorAll<HTMLElement>('[data-icon]')) {
  el.innerHTML = gameIcon(el.dataset.icon as Parameters<typeof gameIcon>[0]);
}
const settings = loadSettings();
document.body.classList.toggle('high-contrast', settings.highContrast);
document.body.classList.toggle('large-text', settings.largeText);
setColorblind(settings.colorblind);

type Tool =
  | { kind: 'terrain'; value: number }
  | { kind: 'relief'; value: number }
  | { kind: 'feature'; value: number }
  | { kind: 'resource'; value: number }
  | { kind: 'river' }
  | { kind: 'unriver' }
  | { kind: 'start' };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const SCRIPTS: MapScript[] = ['continents', 'pangaea', 'archipelago'];
const UNDO_LIMIT = 50;

let sc: Scenario = blankScenario(MAP_SIZES[1].width, MAP_SIZES[1].height);
let tool: Tool = { kind: 'terrain', value: Terrain.Grassland };
let brush = 0;
let riverFrom = -1;
const undo: string[] = [];

function blankScenario(width: number, height: number, seed = 1): Scenario {
  const map = createMap(width, height, seed, true);
  return { name: t('editor.newScenario'), description: '', map, starts: [] };
}

function randomScenario(width: number, height: number, players: number, script: MapScript): Scenario {
  const seed = Math.floor(Math.random() * 1_000_000);
  const world = generateWorld({ width, height, seed, players, script });
  return { name: t('editor.newScenario'), description: '', map: world.map, starts: world.starts };
}

// --- Display --------------------------------------------------------------------

const renderer = new GameRenderer($('game'), {
  onHover: (tile) => showTile(tile),
  onClick: (tile) => paint(tile),
  onRightClick: () => {
    riverFrom = -1;
    renderer.setSelectedTile(-1);
    renderStatus();
  },
  onFrame: () => {},
});
renderer.setUnitStyle(settings.unitStyle);
await renderer.init();
renderer.setDetailed(settings.graphics === 'detailed');
renderer.setQuality(settings.graphicsQuality);
renderer.effects.enabled = settings.animations !== 'off';

// Measure the actual controls, including wrapped German labels and enlarged text.
const inspector = $('ed-inspector');
const toolbar = $('ed-toolbar');
const phone = () => window.matchMedia('(max-width: 700px)').matches;
const measureWorkspace = () => {
  document.body.style.setProperty('--editor-top', `${toolbar.getBoundingClientRect().bottom + 12}px`);
  document.body.style.setProperty('--editor-inspector-height', `${inspector.getBoundingClientRect().height}px`);
};
const workspaceObserver = new ResizeObserver(measureWorkspace);
workspaceObserver.observe(toolbar);
workspaceObserver.observe(inspector);
renderer.focusPoint = () => {
  const top = toolbar.getBoundingClientRect().bottom;
  const bounds = inspector.getBoundingClientRect();
  const info = $('ed-map-info');
  const bottom = info.getClientRects().length ? info.getBoundingClientRect().top : innerHeight;
  return { x: phone() ? innerWidth / 2 : (bounds.right + innerWidth) / 2, y: (top + bottom) / 2 };
};

const tabs = [...document.querySelectorAll<HTMLButtonElement>('.editor-tabs [role="tab"]')];
function selectTab(tab: HTMLButtonElement): void {
  for (const item of tabs) {
    const active = item === tab;
    item.setAttribute('aria-selected', String(active));
    item.tabIndex = active ? 0 : -1;
    $(item.getAttribute('aria-controls')!).hidden = !active;
  }
  $('ed-inspector-body').querySelector('.editor-inspector-content')!.scrollTop = 0;
}
for (const tab of tabs) {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', (event) => {
    const index = tabs.indexOf(tab);
    const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault();
    event.stopPropagation();
    selectTab(tabs[next]);
    tabs[next].focus();
  });
}
$('ed-toggle').addEventListener('click', () => {
  const collapsed = !$('ed-inspector-body').hidden;
  $('ed-inspector-body').hidden = collapsed;
  inspector.classList.toggle('is-collapsed', collapsed);
  $('ed-toggle').setAttribute('aria-expanded', String(!collapsed));
  $('ed-toggle').setAttribute('aria-label', t(collapsed ? 'editor.showTools' : 'editor.hideTools'));
});

function loadIntoView(): void {
  renderer.setMap(sc.map);
  renderer.setFog(new Uint8Array(sc.map.width * sc.map.height).fill(2));
  drawStarts();
  renderer.centerOnTile(sc.starts[0] ?? ((sc.map.height >> 1) * sc.map.width + (sc.map.width >> 1)));
  renderTools();
  ($('ed-name') as HTMLInputElement).value = sc.name;
  ($('ed-desc') as HTMLTextAreaElement).value = sc.description;
  ($('ed-limit') as HTMLInputElement).value = String(sc.turnLimit ?? '');
  renderStatus();
}

/** Start tiles as settlers in the civilizations' colors. */
function drawStarts(): void {
  const units: UnitView[] = sc.starts.map((tile, k) => ({
    id: k + 1, type: UnitTypeId.Settler, owner: k, tile, moves: 0, maxMoves: 0, orders: 0, path: null, job: null,
    hp: 100, xp: 0, rank: 0, awards: [], xpNext: 0, awardChoices: [], picks: 0, progress: [], carriedBy: null, auto: false, upgrade: null,
  }));
  renderer.setUnits(units, -1, []);
}

function showTile(i: number): void {
  const el = $('stats');
  if (i < 0) {
    el.textContent = t('editor.inspectHint');
    return;
  }
  const m = sc.map;
  const res = RESOURCES[m.resource[i]];
  const start = sc.starts.indexOf(i);
  el.textContent = [
    `${i % m.width}, ${(i / m.width) | 0}`,
    tileName(m.terrain[i], m.relief[i], m.feature[i]),
    res ? resourceName(m.resource[i]) : '',
    touchesRiver(m, i) ? t('tile.river') : '',
    start >= 0 ? t('editor.startN', { n: start + 1 }) : '',
  ].filter(Boolean).join(' · ');
}

// --- Tools ----------------------------------------------------------------------

function same(a: Tool, b: Tool): boolean {
  return a.kind === b.kind && ('value' in a ? a.value === (b as { value: number }).value : true);
}

function renderTools(): void {
  const btn = (tl: Tool, label: string, title = label) =>
    `<button type="button" class="ui-button" data-tool='${JSON.stringify(tl)}' aria-pressed="${same(tl, tool)}" title="${escapeAttr(title)}">${escapeHtml(label)}</button>`;
  const res = RESOURCES.map((r, id) => (r ? `<option value="${id}" ${tool.kind === 'resource' && tool.value === id ? 'selected' : ''}>${r.icon} ${escapeHtml(resourceName(id))}</option>` : ''))
    .join('');
  const e = escapeHtml;
  $('ed-tools').innerHTML = `
    <h3>${e(t('editor.brush'))}</h3><div class="tools editor-brush" role="group" aria-label="${e(t('editor.brush'))}">
      ${[0, 1, 2].map((b) => `<button type="button" class="ui-button" data-brush="${b}" aria-pressed="${b === brush}">${e(b ? t('editor.radius', { n: b }) : t('editor.single'))}</button>`).join('')}</div>
    <h3>${e(t('editor.terrain'))}</h3><div class="tools">${TERRAIN.map((_, id) => btn({ kind: 'terrain', value: id }, terrainName(id))).join('')}</div>
    <h3>${e(t('editor.elevation'))}</h3><div class="tools">${RELIEF.map((_, id) => btn({ kind: 'relief', value: id }, reliefName(id))).join('')}</div>
    <h3>${e(t('editor.vegetation'))}</h3><div class="tools">${FEATURE.map((_, id) => btn({ kind: 'feature', value: id }, featureName(id) || t('editor.none'))).join('')}</div>
    <h3>${e(t('tile.resource'))}</h3><div class="tools">
      ${btn({ kind: 'resource', value: 0 }, t('editor.remove'))}
      <select id="ed-resource" aria-label="${e(t('editor.placeResourceAria'))}"><option value="">${e(t('editor.placeResource'))}</option>${res}</select></div>
    <h3>${e(t('editor.rivers'))}</h3><div class="tools">
      ${btn({ kind: 'river' }, t('editor.drawRiver'), t('editor.drawRiverTitle'))}
      ${btn({ kind: 'unriver' }, t('editor.removeRivers'))}</div>
    <h3>${e(t('online.civilizations'))}</h3><div class="tools">
      ${btn({ kind: 'start' }, t('editor.startTile'), t('editor.startTileTitle', { max: MAX_STARTS }))}</div>
    <p class="hint">${e(t('editor.startTileTitle', { max: MAX_STARTS }))}</p>
    <p class="hint">${e(t('editor.hint'))}</p>`;
}

function updateTools(): void {
  for (const button of $('ed-tools').querySelectorAll<HTMLButtonElement>('[data-tool]')) {
    button.setAttribute('aria-pressed', String(same(JSON.parse(button.dataset.tool!) as Tool, tool)));
  }
  const usesBrush = !['river', 'start'].includes(tool.kind);
  for (const button of $('ed-tools').querySelectorAll<HTMLButtonElement>('[data-brush]')) {
    button.setAttribute('aria-pressed', String(Number(button.dataset.brush) === brush));
    button.disabled = !usesBrush;
  }
  const resource = $('ed-resource') as HTMLSelectElement;
  resource.value = tool.kind === 'resource' && tool.value ? String(tool.value) : '';
  resource.classList.toggle('is-selected', tool.kind === 'resource' && tool.value > 0);
  const label = tool.kind === 'terrain' ? terrainName(tool.value)
    : tool.kind === 'relief' ? reliefName(tool.value)
    : tool.kind === 'feature' ? featureName(tool.value) || t('editor.none')
    : tool.kind === 'resource' ? (tool.value ? resourceName(tool.value) : t('editor.removeResource'))
    : t(tool.kind === 'river' ? 'editor.drawRiver' : tool.kind === 'unriver' ? 'editor.removeRivers' : 'editor.startTile');
  $('ed-active-tool').textContent = t('editor.activeTool', { tool: label });
  $('ed-tool-hint').textContent = tool.kind === 'river'
    ? t(riverFrom >= 0 ? 'editor.riverNext' : 'editor.riverFirst')
    : tool.kind === 'start' ? t('editor.startTileTitle', { max: MAX_STARTS })
    : t('editor.paintHint', { brush: brush ? t('editor.radius', { n: brush }) : t('editor.single') });
}

$('ed-tools').addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tool],[data-brush]');
  if (!el) return;
  if (el.dataset.brush) brush = Number(el.dataset.brush);
  else tool = JSON.parse(el.dataset.tool!) as Tool;
  riverFrom = -1;
  renderer.setSelectedTile(-1);
  renderStatus();
});
$('ed-tools').addEventListener('change', (e) => {
  const t = e.target as HTMLElement;
  if (t.id === 'ed-resource') {
    const v = Number((t as HTMLSelectElement).value);
    tool = { kind: 'resource', value: v };
    riverFrom = -1;
    renderer.setSelectedTile(-1);
    renderStatus();
  }
});
$('ed-scenario').addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === 'ed-name') sc.name = t.value;
  else if (t.id === 'ed-desc') sc.description = t.value;
  else if (t.id === 'ed-limit') sc.turnLimit = Number(t.value) > 0 ? Math.floor(Number(t.value)) : undefined;
  else return;
  saveDraft();
  renderStatus();
});

// --- Painting --------------------------------------------------------------------------

function snapshot(): void {
  undo.push(encodeScenario(sc));
  if (undo.length > UNDO_LIMIT) undo.shift();
}

function paint(tile: number): void {
  if (tile < 0) return;
  const m = sc.map;
  if (tool.kind === 'start') {
    toggleStart(tile);
    return;
  }
  if (tool.kind === 'river') {
    if (riverFrom < 0 || riverFrom === tile) {
      riverFrom = tile;
      renderer.setSelectedTile(tile);
      renderStatus();
      return;
    }
    snapshot();
    if (!toggleRiverEdge(m, riverFrom, tile)) {
      undo.pop();
      toast(t('editor.notNeighbors'), 'error');
      riverFrom = tile;
      renderer.setSelectedTile(tile);
      return;
    }
    renderer.refreshTiles([riverFrom, tile]);
    // Keep dragging: the second tile is the start of the next edge.
    riverFrom = tile;
    renderer.setSelectedTile(tile);
    changed();
    return;
  }
  snapshot();
  const tiles = tilesAround(m, tile, brush);
  for (const i of tiles) {
    switch (tool.kind) {
      case 'terrain':
        m.terrain[i] = tool.value;
        break;
      case 'relief':
        if (!isWater(m.terrain[i])) m.relief[i] = tool.value;
        break;
      case 'feature':
        if (!isWater(m.terrain[i]) || tool.value === Feature.None) m.feature[i] = tool.value;
        break;
      case 'resource': {
        const r = RESOURCES[tool.value];
        if (!r) m.resource[i] = 0;
        else if (r.terrains.includes(m.terrain[i]) && r.reliefs.includes(m.relief[i]) && r.features.includes(m.feature[i])) m.resource[i] = tool.value;
        else if (tiles.length === 1) toast(t('editor.resourceMismatch', { resource: resourceName(tool.value), tile: tileName(m.terrain[i], m.relief[i], m.feature[i]) }), 'error');
        break;
      }
      case 'unriver':
        clearRivers(m, i);
        break;
    }
    tidyTile(m, i);
  }
  // Remove start tiles that are now unsuitable.
  const before = sc.starts.length;
  sc.starts = sc.starts.filter((s) => !startBlocker(m, s));
  if (sc.starts.length !== before) {
    toast(t('editor.startRemoved'), 'info');
    drawStarts();
  }
  renderer.refreshTiles(tilesAround(m, tile, brush + 1));
  changed();
}

function toggleStart(tile: number): void {
  const k = sc.starts.indexOf(tile);
  if (k >= 0) {
    snapshot();
    sc.starts.splice(k, 1);
  } else {
    const b = startBlocker(sc.map, tile);
    if (b) return toast(t('editor.noStartOn', { reason: say(b) }), 'error');
    if (sc.starts.length >= MAX_STARTS) return toast(t('editor.maxStarts', { n: MAX_STARTS }), 'error');
    if (sc.starts.some((s) => tileDistance(sc.map, s, tile) < MIN_START_DISTANCE)) {
      return toast(t('editor.startsApart', { n: MIN_START_DISTANCE }), 'error');
    }
    snapshot();
    sc.starts.push(tile);
  }
  drawStarts();
  changed();
}

function doUndo(): void {
  const prev = undo.pop();
  if (!prev) return toast(t('editor.nothingToUndo'), 'info');
  const restored = decodeLenient(prev);
  const sameSize = restored.map.width === sc.map.width && restored.map.height === sc.map.height;
  sc = restored;
  riverFrom = -1;
  renderer.setSelectedTile(-1);
  if (sameSize) {
    // Same map: just redraw, the camera stays.
    const m = sc.map;
    renderer.setMap(m);
    renderer.setFog(new Uint8Array(m.width * m.height).fill(2));
    drawStarts();
    ($('ed-name') as HTMLInputElement).value = sc.name;
    ($('ed-desc') as HTMLTextAreaElement).value = sc.description;
    ($('ed-limit') as HTMLInputElement).value = String(sc.turnLimit ?? '');
  } else loadIntoView();
  changed();
}

/** Drafts may be unfinished (e.g. still without start tiles). */
const decodeLenient = (text: string) => decodeScenario(text, false);

// --- Status, saving, playing -----------------------------------------------------

function changed(): void {
  renderStatus();
  saveDraft();
}

function saveDraft(): void {
  try {
    localStorage.setItem(EDITOR_DRAFT, encodeScenario(sc));
  } catch {
    // Storage full or unavailable – draft only in this session.
  }
}

function renderStatus(): void {
  updateTools();
  const problems = validateScenario(sc);
  let land = 0;
  for (let i = 0; i < sc.map.terrain.length; i++) if (!isWater(sc.map.terrain[i])) land++;
  $('ed-status').innerHTML = `
    <strong>${escapeHtml(sc.name || t('editor.untitled'))}</strong><div class="editor-map-stats">${escapeHtml(t('editor.statusLine', { w: sc.map.width, h: sc.map.height, land: Math.round((100 * land) / sc.map.terrain.length), starts: sc.starts.length }))}</div>
    ${problems.length ? `<ul class="warn">${problems.slice(0, 4).map((p) => `<li>${escapeHtml(say(p))}</li>`).join('')}</ul>` : `<div class="ok">${escapeHtml(t('editor.playable'))}</div>`}`;
  ($('ed-play') as HTMLButtonElement).disabled = problems.length > 0;
  ($('ed-undo') as HTMLButtonElement).disabled = undo.length === 0;
}

$('ed-save').addEventListener('click', () => {
  const blob = new Blob([encodeScenario(sc)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${(sc.name || 'scenario').replace(/[^\w\-äöüÄÖÜß ]+/g, '').trim().replace(/\s+/g, '-') || 'scenario'}.iv4ever-scenario.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$('ed-open').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    const imported = decodeLenient(text);
    if (!await confirmAction({ title: t('editor.replace'), message: t('editor.replaceText'), confirmLabel: t('editor.replaceOk'), cancelLabel: t('editor.replaceCancel') })) return;
    snapshot();
    sc = imported;
    riverFrom = -1;
    renderer.setSelectedTile(-1);
    loadIntoView();
    changed();
    toast(t('editor.loaded', { name: sc.name }), 'info');
  } catch (err) {
    const reason = err instanceof ScenarioError ? say(err.msg) : err instanceof Error ? err.message : '';
    toast(reason ? t('editor.openFailedReason', { reason }) : t('editor.openFailed'), 'error');
  }
});

$('ed-play').addEventListener('click', () => {
  const problems = validateScenario(sc);
  if (problems.length) return toast(say(problems[0]), 'error');
  sessionStorage.setItem(SCENARIO_STORAGE, encodeScenario(sc));
  location.href = './?scenario';
});

async function newMap(random: boolean): Promise<void> {
  if (!await confirmAction({ title: t('editor.replace'), message: t('editor.replaceText'), confirmLabel: t('editor.replaceOk'), cancelLabel: t('editor.replaceCancel') })) return;
  const size = MAP_SIZES.find((s) => s.key === ($('ed-size') as HTMLSelectElement).value) ?? MAP_SIZES[1];
  snapshot();
  sc = random
    ? randomScenario(size.width, size.height, size.players, ($('ed-script') as HTMLSelectElement).value as MapScript)
    : blankScenario(size.width, size.height);
  if (!random) sc.map.terrain.fill(Terrain.Ocean);
  riverFrom = -1;
  renderer.setSelectedTile(-1);
  loadIntoView();
  changed();
}
$('ed-random').addEventListener('click', () => newMap(true));
$('ed-blank').addEventListener('click', () => newMap(false));
$('ed-undo').addEventListener('click', doUndo);

window.addEventListener('keydown', (e) => {
  if (isTyping(e)) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    doUndo();
  }
});

// --- Helpers -------------------------------------------------------------------------

let toastTimer = 0;
function toast(text: string, level: 'info' | 'error'): void {
  const el = $('toast');
  el.textContent = text;
  el.className = `panel ${level}`;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el.hidden = true), level === 'error' ? 4000 : 2500);
}

const escapeHtml = escapeUi;
const escapeAttr = escapeHtml;

// --- Start --------------------------------------------------------------------------

const sizeSel = $('ed-size') as HTMLSelectElement;
sizeSel.innerHTML = MAP_SIZES.map((s) => `<option value="${s.key}">${escapeHtml(t('editor.sizeOption', { name: mapSizeName(s.key), w: s.width, h: s.height }))}</option>`).join('');
sizeSel.value = 'small';
($('ed-script') as HTMLSelectElement).innerHTML = SCRIPTS.map((k) => `<option value="${k}">${escapeHtml(scriptName(k))}</option>`).join('');

const draft = localStorage.getItem(EDITOR_DRAFT);
if (draft) {
  try {
    sc = decodeLenient(draft);
  } catch {
    sc = randomScenario(MAP_SIZES[1].width, MAP_SIZES[1].height, MAP_SIZES[1].players, 'continents');
  }
} else sc = randomScenario(MAP_SIZES[1].width, MAP_SIZES[1].height, MAP_SIZES[1].players, 'continents');
loadIntoView();
