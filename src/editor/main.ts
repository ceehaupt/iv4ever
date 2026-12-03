// Map editor: paint the map, place start tiles, save as a scenario or play right away.
// Separate page (editor.html), uses the game's renderer; the simulation doesn't run here.
import '../style.css';
import { confirmAction } from '../ui/actionModal';
import type { UnitView } from '../protocol';
import { GameRenderer, isTyping } from '../render/renderer';
import { tileDistance, tilesAround } from '../sim/hex';
import { createMap, touchesRiver } from '../sim/map';
import { generateWorld, type MapScript } from '../sim/mapgen';
import { RESOURCES } from '../sim/rules/resources';
import { Feature, FEATURE, isWater, RELIEF, TERRAIN, Terrain, tileName } from '../sim/rules/terrain';
import { UnitTypeId } from '../sim/rules/units';
import {
  clearRivers, decodeScenario, encodeScenario, MAX_STARTS, MIN_START_DISTANCE, type Scenario, startBlocker, tidyTile,
  toggleRiverEdge, validateScenario,
} from '../sim/scenario';
import { MAP_SIZES } from '../ui/hud';
import { EDITOR_DRAFT, SCENARIO_STORAGE } from './shared';

type Tool =
  | { kind: 'terrain'; value: number }
  | { kind: 'relief'; value: number }
  | { kind: 'feature'; value: number }
  | { kind: 'resource'; value: number }
  | { kind: 'river' }
  | { kind: 'unriver' }
  | { kind: 'start' };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const SCRIPTS: [MapScript, string][] = [['continents', 'Continents'], ['pangaea', 'Pangaea'], ['archipelago', 'Archipelago']];
const UNDO_LIMIT = 50;

let sc: Scenario = blankScenario(MAP_SIZES[1].width, MAP_SIZES[1].height);
let tool: Tool = { kind: 'terrain', value: Terrain.Grassland };
let brush = 0;
let riverFrom = -1;
const undo: string[] = [];

function blankScenario(width: number, height: number, seed = 1): Scenario {
  const map = createMap(width, height, seed, true);
  return { name: 'New scenario', description: '', map, starts: [] };
}

function randomScenario(width: number, height: number, players: number, script: MapScript): Scenario {
  const seed = Math.floor(Math.random() * 1_000_000);
  const world = generateWorld({ width, height, seed, players, script });
  return { name: 'New scenario', description: '', map: world.map, starts: world.starts };
}

// --- Display --------------------------------------------------------------------

const renderer = new GameRenderer($('game'), {
  onHover: (tile) => showTile(tile),
  onClick: (tile) => paint(tile),
  onRightClick: () => {
    riverFrom = -1;
    renderStatus();
  },
  onFrame: () => {},
});
await renderer.init();

function loadIntoView(): void {
  renderer.setMap(sc.map);
  renderer.setFog(new Uint8Array(sc.map.width * sc.map.height).fill(2));
  drawStarts();
  renderer.centerOnTile(sc.starts[0] ?? ((sc.map.height >> 1) * sc.map.width + (sc.map.width >> 1)));
  renderTools();
  renderStatus();
}

/** Start tiles as settlers in the civilizations' colors. */
function drawStarts(): void {
  const units: UnitView[] = sc.starts.map((tile, k) => ({
    id: k + 1, type: UnitTypeId.Settler, owner: k, tile, moves: 0, maxMoves: 0, orders: 0, path: null, job: null,
    hp: 100, xp: 0, rank: 0, awards: [], xpNext: 0, awardChoices: [], picks: 0, progress: [], carriedBy: null, auto: false,
  }));
  renderer.setUnits(units, -1, []);
}

function showTile(i: number): void {
  const el = $('stats');
  if (i < 0) {
    el.textContent = '';
    return;
  }
  const m = sc.map;
  const res = RESOURCES[m.resource[i]];
  const start = sc.starts.indexOf(i);
  el.textContent = [
    `${i % m.width}, ${(i / m.width) | 0}`,
    tileName(m.terrain[i], m.relief[i], m.feature[i]),
    res ? res.name : '',
    touchesRiver(m, i) ? 'River' : '',
    start >= 0 ? `Start ${start + 1}` : '',
  ].filter(Boolean).join(' · ');
}

// --- Tools ----------------------------------------------------------------------

function same(a: Tool, b: Tool): boolean {
  return a.kind === b.kind && ('value' in a ? a.value === (b as { value: number }).value : true);
}

function renderTools(): void {
  const btn = (t: Tool, label: string, title = label) =>
    `<button type="button" data-tool='${JSON.stringify(t)}' aria-pressed="${same(t, tool)}" title="${title}">${label}</button>`;
  const res = RESOURCES.map((r, id) => (r ? `<option value="${id}" ${tool.kind === 'resource' && tool.value === id ? 'selected' : ''}>${r.icon} ${r.name}</option>` : ''))
    .join('');
  $('ed-tools').innerHTML = `
    <h3>Terrain</h3><div class="tools">${TERRAIN.map((t, id) => btn({ kind: 'terrain', value: id }, t.name)).join('')}</div>
    <h3>Elevation</h3><div class="tools">${RELIEF.map((r, id) => btn({ kind: 'relief', value: id }, r.name)).join('')}</div>
    <h3>Vegetation</h3><div class="tools">${FEATURE.map((f, id) => btn({ kind: 'feature', value: id }, f.name || 'none')).join('')}</div>
    <h3>Resource</h3><div class="tools">
      ${btn({ kind: 'resource', value: 0 }, 'remove')}
      <select id="ed-resource" aria-label="Place resource"><option value="">Place resource …</option>${res}</select></div>
    <h3>Rivers</h3><div class="tools">
      ${btn({ kind: 'river' }, 'Draw river', 'Click two neighboring tiles one after the other: river on the shared edge on/off')}
      ${btn({ kind: 'unriver' }, 'Remove rivers')}</div>
    <h3>Civilizations</h3><div class="tools">
      ${btn({ kind: 'start' }, 'Start tile', `A click places or removes a start tile (player 1 = human, at most ${MAX_STARTS})`)}</div>
    <h3>Brush</h3><div class="tools">
      ${[0, 1, 2].map((b) => `<button type="button" data-brush="${b}" aria-pressed="${b === brush}">${b ? `Radius ${b}` : 'Single'}</button>`).join('')}</div>
    <h3>Scenario</h3>
    <label class="field">Name <input id="ed-name" maxlength="80" value="${escapeAttr(sc.name)}" /></label>
    <label class="field">Description <textarea id="ed-desc" rows="3" maxlength="2000">${escapeHtml(sc.description)}</textarea></label>
    <label class="field">Turn limit <input id="ed-limit" type="number" min="0" step="10" value="${sc.turnLimit ?? ''}" placeholder="Default" /></label>
    <p class="hint">Click paints · drag pans · mouse wheel zooms · Ctrl/⌘+Z undoes</p>`;
}

$('ed-tools').addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-tool],[data-brush]');
  if (!t) return;
  if (t.dataset.brush) brush = Number(t.dataset.brush);
  else tool = JSON.parse(t.dataset.tool!) as Tool;
  riverFrom = -1;
  renderTools();
  renderStatus();
});
$('ed-tools').addEventListener('change', (e) => {
  const t = e.target as HTMLElement;
  if (t.id === 'ed-resource') {
    const v = Number((t as HTMLSelectElement).value);
    if (v) tool = { kind: 'resource', value: v };
    renderTools();
  }
});
$('ed-tools').addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === 'ed-name') sc.name = t.value;
  else if (t.id === 'ed-desc') sc.description = t.value;
  else if (t.id === 'ed-limit') sc.turnLimit = Number(t.value) > 0 ? Math.floor(Number(t.value)) : undefined;
  else return;
  saveDraft();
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
      toast('The two tiles must be neighbors', 'error');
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
        else if (tiles.length === 1) toast(`${r.name} does not fit on ${tileName(m.terrain[i], m.relief[i], m.feature[i])}`, 'error');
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
  sc.starts = sc.starts.filter((t) => !startBlocker(m, t));
  if (sc.starts.length !== before) {
    toast('Start tile removed (now on water or a mountain)', 'info');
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
    if (b) return toast(`No start tile on ${b}`, 'error');
    if (sc.starts.length >= MAX_STARTS) return toast(`At most ${MAX_STARTS} start tiles`, 'error');
    if (sc.starts.some((t) => tileDistance(sc.map, t, tile) < MIN_START_DISTANCE)) {
      return toast(`Start tiles need to be at least ${MIN_START_DISTANCE} tiles apart`, 'error');
    }
    snapshot();
    sc.starts.push(tile);
  }
  drawStarts();
  changed();
}

function doUndo(): void {
  const prev = undo.pop();
  if (!prev) return toast('Nothing to undo', 'info');
  const restored = decodeLenient(prev);
  const sameSize = restored.map.width === sc.map.width && restored.map.height === sc.map.height;
  sc = restored;
  if (sameSize) {
    // Same map: just redraw, the camera stays.
    const m = sc.map;
    renderer.setMap(m);
    renderer.setFog(new Uint8Array(m.width * m.height).fill(2));
    drawStarts();
    renderTools();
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
  const problems = validateScenario(sc);
  let land = 0;
  for (let i = 0; i < sc.map.terrain.length; i++) if (!isWater(sc.map.terrain[i])) land++;
  const hint = tool.kind === 'river' ? (riverFrom >= 0 ? 'River: now click a neighboring tile (right-click cancels)' : 'River: click the first tile') : '';
  $('ed-status').innerHTML = `
    <div><b>${escapeHtml(sc.name || 'Untitled')}</b> · ${sc.map.width}×${sc.map.height} · land ${Math.round((100 * land) / sc.map.terrain.length)}% ·
      ${sc.starts.length} ${sc.starts.length === 1 ? 'start tile' : 'start tiles'}</div>
    ${hint ? `<div class="hint">${hint}</div>` : ''}
    ${problems.length ? `<ul class="warn">${problems.slice(0, 4).map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul>` : '<div class="ok">✓ Playable</div>'}`;
  ($('ed-play') as HTMLButtonElement).disabled = problems.length > 0;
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
    snapshot();
    sc = decodeLenient(text);
    loadIntoView();
    changed();
    toast(`„${sc.name}“ geladen`, 'info');
  } catch (err) {
    undo.pop();
    toast(err instanceof Error ? `Opening failed: ${err.message}` : 'Opening failed', 'error');
  }
});

$('ed-play').addEventListener('click', () => {
  const problems = validateScenario(sc);
  if (problems.length) return toast(problems[0], 'error');
  sessionStorage.setItem(SCENARIO_STORAGE, encodeScenario(sc));
  location.href = './?scenario';
});

async function newMap(random: boolean): Promise<void> {
  if (!await confirmAction({ title: 'Replace the current map?', message: 'Your map will be replaced. You can restore it with Undo (Ctrl/⌘+Z).', confirmLabel: 'Replace map', cancelLabel: 'Keep map' })) return;
  const size = MAP_SIZES.find((s) => s.key === ($('ed-size') as HTMLSelectElement).value) ?? MAP_SIZES[1];
  snapshot();
  sc = random
    ? randomScenario(size.width, size.height, size.players, ($('ed-script') as HTMLSelectElement).value as MapScript)
    : blankScenario(size.width, size.height);
  if (!random) sc.map.terrain.fill(Terrain.Ocean);
  loadIntoView();
  changed();
}
$('ed-random').addEventListener('click', () => newMap(true));
$('ed-blank').addEventListener('click', () => newMap(false));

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

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
const escapeAttr = escapeHtml;

// --- Start --------------------------------------------------------------------------

const sizeSel = $('ed-size') as HTMLSelectElement;
sizeSel.innerHTML = MAP_SIZES.map((s) => `<option value="${s.key}">${s.name} (${s.width}×${s.height})</option>`).join('');
sizeSel.value = 'small';
($('ed-script') as HTMLSelectElement).innerHTML = SCRIPTS.map(([k, n]) => `<option value="${k}">${n}</option>`).join('');

const draft = localStorage.getItem(EDITOR_DRAFT);
if (draft) {
  try {
    sc = decodeLenient(draft);
  } catch {
    sc = randomScenario(MAP_SIZES[1].width, MAP_SIZES[1].height, MAP_SIZES[1].players, 'continents');
  }
} else sc = randomScenario(MAP_SIZES[1].width, MAP_SIZES[1].height, MAP_SIZES[1].players, 'continents');
loadIntoView();
