import { Application, BitmapText, Container, Graphics, type Texture } from 'pixi.js';
import type { CityView, UnitView } from '../protocol';
import type { GameMap } from '../sim/map';
import { CityLayer } from './cityLayer';
import { sharpBakeScale } from './figureAtlas';
import type { FigureStyle } from './unitFigureStyle';
import { createResourceAtlas, createUnitAtlas } from './icons';
import { buildMapView, changedRows, destroyMapView, type Fog, type MapView, rebuildRow } from './mapView';
import { setSurfaceQuality, urbanWeights } from './satellite';
import { QUALITY_LEVEL, QualityGovernor, type QualityLevel, qualityResolution, type QualitySetting, storeAutoLevel, storedAutoLevel } from './quality';
import { note, reportIssue, track } from '../diag/diag';
import { BACKGROUND } from './palette';
import { HeightField } from './heightfield';
import { centerX, centerY, HEX, heightField, liftOf, pickTile, setHeightField, tileOutline, worldSize } from './projection';
import { tokenPos, UnitLayer, type UnitStyle } from './unitLayer';
import { EffectsLayer } from './effects';

export interface RendererEvents {
  /** Tile under the mouse pointer (-1 = none) and screen position for hints. */
  onHover(tile: number, x: number, y: number): void;
  /** Left click (without dragging) on a tile. */
  onClick(tile: number): void;
  /** Right click on a tile (move order). */
  onRightClick(tile: number): void;
  /** Camera or image has changed (for minimap/statistics). */
  onFrame(): void;
}

export interface ViewRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 3;
/** From this zoom on the unit figures come from the sharp sheets; below SHARP_FIGURES_OFF back to the normal ones. */
const SHARP_FIGURES_ON = 1.5;
const SHARP_FIGURES_OFF = 1.3;
const GRID_MIN_ZOOM = 0.45;
const ICON_MIN_ZOOM = 0.38;
const START_ZOOM = 1;
const DRAG_THRESHOLD = 5;
const KEY_PAN_SPEED = 900; // screen pixels per second
/** Smooth scroll to the next unit/city: duration grows with the on-screen distance. */
const GLIDE_MIN_MS = 220;
const GLIDE_MAX_MS = 650;
const GLIDE_MS_PER_PX = 0.35;
/** Duration factor for animations "fast". */
const GLIDE_FAST = 0.5;

/**
 * Renders only when needed ("dirty"): without input and animation the GPU stays idle.
 * Layers (bottom → top): map, units, markers/path preview.
 */
export class GameRenderer {
  readonly app = new Application();
  readonly camera = { x: 0, y: 0, zoom: START_ZOOM };
  lastRenderMs = 0;
  /** The game pauses decorative unit motion while its main menu covers the map. */
  allowIdleAnimation: () => boolean = () => true;

  private readonly world = new Container();
  /** Ground markers render beneath units, including the selected hex's yellow border. */
  private readonly tileOutlines = new Graphics();
  private readonly overlay = new Graphics();
  private readonly pathLabels = new Container();
  private units!: UnitLayer;
  private readonly cities = new CityLayer();
  readonly effects = new EffectsLayer();
  private view: MapView | null = null;
  private map: GameMap | null = null;
  private fog: Fog = null;
  private revealAll = false;
  /** Detailed view (satellite) instead of the simple rendering. */
  private detailed = false;
  /** Removes the window listeners in destroy(). */
  private readonly abort = new AbortController();
  private destroyed = false;
  /** Frames drawn since the start (for frames per second in the crash log). */
  frames = 0;

  /** Graphics card, pixel density and canvas size (crash log). */
  gpuInfo(): string {
    const canvas = this.app.canvas;
    let gpu = 'unknown';
    try {
      const gl = (this.app.renderer as unknown as { gl?: WebGL2RenderingContext }).gl;
      const ext = gl?.getExtension('WEBGL_debug_renderer_info');
      if (gl && ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
    } catch {
      // not available
    }
    return `${gpu} · canvas ${canvas.width}×${canvas.height} px (pixel density ${this.app.renderer.resolution})`;
  }
  /** Cities shown last (for the settlement areas of the detailed view). */
  private lastCities: readonly CityView[] = [];
  private lastTileOwner: Int16Array | null = null;
  private lastCamps: readonly number[] = [];
  private lastVillages: readonly number[] = [];
  private dirty = true;
  private overlayDirty = true;
  private gridVisible = true;
  private iconsVisible = true;
  private icons: Texture[] = [];
  /** Unit display (can be set before init()). */
  private unitStyle: UnitStyle = 'lowpoly';
  private hover = -1;
  private selectedTile = -1;
  /** Close zoom: unit figures from the sharp sheets (see SHARP_FIGURES_ON). */
  private sharpUnits = false;
  private path: { from: number; tiles: number[]; turns: number[] } | null = null;
  /** Pressed camera keys → direction. */
  private readonly keys = new Map<string, PanDirection>();
  /** Which camera direction belongs to a key press? (The key bindings come from main.ts.) */
  panKey: (e: KeyboardEvent) => PanDirection | null = (e) =>
    ({ w: 'up', a: 'left', s: 'down', d: 'right', arrowup: 'up', arrowleft: 'left', arrowdown: 'down', arrowright: 'right' } as const)[
      e.key.toLowerCase() as 'w'
    ] ?? null;
  private lastTime = 0;
  /** Quality of the detailed view (quality.ts); the governor only exists for "auto". */
  private quality: QualityLevel = 2;
  private qualitySetting: QualitySetting = 'auto';
  private governor: QualityGovernor | null = new QualityGovernor(storedAutoLevel());
  /** Time of the last rendered frame, if the previous animation frame rendered too (-1 = no continuous rendering). */
  private lastRenderAt = -1;
  private drag: { id: number; x: number; y: number; moved: boolean; long: boolean } | null = null;
  /** Running smooth camera scroll (scrollToTile); the player's own panning or zooming cancels it. */
  private glide: { x: number; y: number; dx: number; dy: number; start: number; ms: number } | null = null;

  constructor(
    private readonly host: HTMLElement,
    private readonly events: RendererEvents,
  ) {}

  async init(): Promise<void> {
    await this.app.init({
      width: this.host.clientWidth,
      height: this.host.clientHeight,
      antialias: true,
      autoDensity: true,
      resolution: this.resolution(),
      background: BACKGROUND,
      autoStart: false,
      sharedTicker: false,
      preference: 'webgl',
      // Pixi's own event system isn't needed – input goes directly through the canvas.
      eventFeatures: { move: false, globalMove: false, click: false, wheel: false },
    });
    this.app.ticker.stop();
    this.app.stage.eventMode = 'none';
    this.world.eventMode = 'none';
    this.tileOutlines.eventMode = 'none';
    this.overlay.eventMode = 'none';
    this.pathLabels.eventMode = 'none';
    this.icons = createResourceAtlas();
    this.units = new UnitLayer(createUnitAtlas());
    this.units.sharpScale = sharpBakeScale(MAX_ZOOM, window.devicePixelRatio);
    this.units.onRedraw = () => {
      this.dirty = true;
    };
    this.units.setStyle(this.unitStyle);
    this.app.stage.addChild(this.world);
    // Order: (map) · borders/houses · hex outlines · units · city names · selected unit · city tiles · markers
    this.world.addChild(
      this.cities.ground, this.tileOutlines, this.units.root, this.cities.labels, this.units.top, this.cities.work, this.overlay, this.pathLabels, this.effects.root,
    );
    this.host.appendChild(this.app.canvas);
    this.bindInput();
    window.addEventListener('resize', () => {
      this.app.renderer.resize(this.host.clientWidth, this.host.clientHeight, this.resolution());
      this.dirty = true;
    }, { signal: this.abort.signal });
    this.applyQuality(this.governor?.level ?? this.quality);
    requestAnimationFrame(this.frame);
  }

  /** Render resolution: in the detailed view limited by the quality level, otherwise up to 2×. */
  private resolution(): number {
    return qualityResolution(this.detailed ? this.quality : 2, window.devicePixelRatio);
  }

  /** Quality of the detailed view (⚙ → Display): fixed level or "auto" (adapts to the frame rate). */
  setQuality(setting: QualitySetting): void {
    if (setting === this.qualitySetting) return;
    this.qualitySetting = setting;
    if (setting === 'auto') {
      // Choosing "auto" again starts over at the top.
      if (!this.governor) storeAutoLevel(null);
      this.governor = new QualityGovernor(storedAutoLevel());
      this.applyQuality(this.governor.level);
    } else {
      this.governor = null;
      this.applyQuality(QUALITY_LEVEL[setting]);
    }
  }

  /** Current level (for the settings display "auto: …"). */
  get qualityLevel(): QualityLevel {
    return this.quality;
  }

  private applyQuality(level: QualityLevel): void {
    this.quality = level;
    setSurfaceQuality(level);
    this.units?.setQuality(level);
    if (this.app.renderer) this.app.renderer.resize(this.host.clientWidth, this.host.clientHeight, this.resolution());
    this.dirty = true;
  }

  /** Tear down the renderer (Storybook switches stories; in the game it lives until the page closes). */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.abort.abort();
    if (this.view) destroyMapView(this.view);
    // The detailed view's heightfield is global (projection.ts) – otherwise the next renderer inherits it.
    if (this.detailed) setHeightField(null);
    this.cities.destroy();
    this.units?.destroy();
    this.app.destroy({ removeView: true }, { children: true });
  }

  // --- Data ---------------------------------------------------------------

  /** New map. Drawing starts only once the fog is known via setFog. */
  setMap(map: GameMap): void {
    track('Build map', () => this.setMapImpl(map));
  }

  private setMapImpl(map: GameMap): void {
    if (this.view) destroyMapView(this.view);
    this.map = map;
    this.fog = null;
    setHeightField(this.detailed ? new HeightField(map) : null);
    this.view = buildMapView(map, this.detailed);
    this.lastCities = [];
    this.world.addChildAt(this.view.root, 0);
    this.units.setMap(map, this.view.offsets);
    this.cities.setMap(map, this.view.offsets);
    this.hover = -1;
    this.selectedTile = -1;
    this.path = null;
    this.camera.zoom = START_ZOOM;
    this.overlayDirty = true;
    this.dirty = true;
  }

  setFog(fog: Uint8Array): void {
    track('Map: update fog', () => this.setFogImpl(fog));
  }

  private setFogImpl(fog: Uint8Array): void {
    if (!this.map || !this.view) return;
    const prev = this.fog;
    this.fog = fog;
    if (this.revealAll && prev) return;
    heightField()?.setKnown(this.revealAll ? null : fog);
    const rows = changedRows(this.map, this.revealAll ? null : prev, this.revealAll ? null : fog);
    for (const r of rows) rebuildRow(this.view, this.map, r, this.revealAll ? null : fog, this.icons);
    this.dirty = true;
  }

  /** Tiles have changed (improvement, road, clearing) → redraw affected rows. */
  refreshTiles(tiles: number[]): void {
    track('Map: redraw tiles', () => this.refreshTilesImpl(tiles));
  }

  private refreshTilesImpl(tiles: number[]): void {
    if (!this.map || !this.view || !tiles.length) return;
    const fog = this.revealAll ? null : this.fog;
    // Terrain may have changed (newly explored, climate change) → re-evaluate heights.
    heightField()?.invalidate(tiles);
    const rows = new Set<number>();
    for (const t of tiles) {
      const r = (t / this.map.width) | 0;
      // The neighbors' roads point to this tile → redraw the neighbor rows too.
      for (const rr of [r - 1, r, r + 1]) if (rr >= 0 && rr < this.map.height) rows.add(rr);
    }
    for (const r of rows) rebuildRow(this.view, this.map, r, fog, this.icons);
    this.dirty = true;
  }

  /** Detailed view: settlement areas from the cities – rebuild affected rows. */
  private updateUrban(): void {
    const view = this.view;
    const map = this.map;
    if (!view?.detailed || !map) return;
    const next = urbanWeights(map, this.lastCities);
    const prev = view.urban;
    view.urban = next;
    const rows = new Set<number>();
    for (let i = 0; i < next.density.length; i++) {
      if (prev && prev.density[i] === next.density[i] && prev.era[i] === next.era[i]) continue;
      if (!prev && next.density[i] === 0) continue;
      const r = (i / map.width) | 0;
      for (const rr of [r - 1, r, r + 1]) if (rr >= 0 && rr < map.height) rows.add(rr);
    }
    // Without fog nothing has been drawn yet – then setFog builds the rows.
    if (!this.fog && !this.revealAll) return;
    const fog = this.revealAll ? null : this.fog;
    for (const r of rows) rebuildRow(view, map, r, fog, this.icons);
    if (rows.size) this.dirty = true;
  }

  /** Show units as low-poly figures or badges. */
  setUnitStyle(style: UnitStyle): void {
    this.unitStyle = style;
    if (!this.units) return;
    this.units.setStyle(style);
    this.dirty = true;
  }

  /** Switch between the simple rendering and the detailed view (rebuilds the map layer). */
  setDetailed(on: boolean): void {
    track('Switch map view', () => this.setDetailedImpl(on));
  }

  private setDetailedImpl(on: boolean): void {
    if (this.detailed === on) return;
    this.detailed = on;
    this.cities.detailed = on;
    if (!this.map || !this.view) return;
    destroyMapView(this.view);
    setHeightField(on ? new HeightField(this.map) : null);
    heightField()?.setKnown(this.revealAll ? null : this.fog);
    // Borders and plates lie on the terrain – redraw after the heightfield changes.
    if (this.lastTileOwner) this.cities.update([...this.lastCities], this.lastTileOwner, this.lastCamps, this.lastVillages);
    this.view = buildMapView(this.map, on);
    this.app.renderer.resize(this.host.clientWidth, this.host.clientHeight, this.resolution());
    if (on) this.view.urban = urbanWeights(this.map, this.lastCities);
    this.world.addChildAt(this.view.root, 0);
    const fog = this.revealAll ? null : this.fog;
    if (fog || this.revealAll) for (let r = 0; r < this.map.height; r++) rebuildRow(this.view, this.map, r, fog, this.icons);
    this.applyCamera();
    this.dirty = true;
  }

  /** Debug: show the whole map without fog. */
  toggleRevealAll(): boolean {
    this.revealAll = !this.revealAll;
    if (this.map && this.view) {
      const fog = this.revealAll ? null : this.fog;
      heightField()?.setKnown(fog);
      for (let r = 0; r < this.map.height; r++) rebuildRow(this.view, this.map, r, fog, this.icons);
    }
    this.dirty = true;
    return this.revealAll;
  }

  /** Returns the duration of the move animations in ms. sequential = show own moves one after another (turn change). */
  setUnitCultures(cultures: ReadonlyMap<number, FigureStyle>): void {
    this.units.setCultures(cultures);
  }

  setUnits(units: UnitView[], human: number, moves: { unit: number; steps: number[] }[], sequential = false): number {
    return track('Draw units', () => this.setUnitsImpl(units, human, moves, sequential));
  }

  private setUnitsImpl(units: UnitView[], human: number, moves: { unit: number; steps: number[] }[], sequential: boolean): number {
    const ms = this.units.setUnits(units, human, moves, performance.now(), sequential);
    this.dirty = true;
    return ms;
  }

  /** Are move animations currently running? */
  get animating(): boolean {
    return this.units.animating;
  }

  setCities(cities: CityView[], tileOwner: Int16Array, camps: readonly number[] = [], villages: readonly number[] = []): void {
    track('Draw cities and borders', () => this.setCitiesImpl(cities, tileOwner, camps, villages));
  }

  private setCitiesImpl(cities: CityView[], tileOwner: Int16Array, camps: readonly number[], villages: readonly number[]): void {
    this.cities.update(cities, tileOwner, camps, villages);
    this.lastCities = cities;
    this.lastTileOwner = tileOwner;
    this.lastCamps = camps;
    this.lastVillages = villages;
    this.updateUrban();
    this.dirty = true;
  }

  /** City view: show yields and worked tiles on the map (null = off). */
  setCityFocus(city: CityView | null): void {
    this.cities.setFocus(city);
    this.dirty = true;
  }

  /** Show combat: damage floats up above both tiles. */
  showCombat(from: number, tile: number, dmgAtt: number, dmgDef: number, attacker?: number): void {
    if (!this.map) return;
    const now = performance.now();
    this.units.noteCombat(from, tile, attacker);
    const p = tokenPos(this.map, tile);
    const q = tokenPos(this.map, from);
    this.effects.flash(p.x, p.y, 0xff5a4a, now);
    if (dmgDef) this.effects.floatText(p.x, p.y - 22, `−${dmgDef}`, 0xff6a5a, now);
    if (dmgAtt) this.effects.floatText(q.x, q.y - 22, `−${dmgAtt}`, 0xffb05a, now);
    this.dirty = true;
  }

  /** Redraw everything that uses player colors (e.g. after a color scheme change). */
  redrawColors(units: UnitView[], human: number, cities: CityView[], tileOwner: Int16Array, camps: readonly number[], villages: readonly number[] = []): void {
    this.units.setUnits(units, human, [], performance.now());
    this.cities.update(cities, tileOwner, camps, villages);
    this.dirty = true;
  }

  setSelectedUnit(unitId: number, _tile: number): void {
    this.units.setSelected(unitId);
    this.overlayDirty = true;
    this.dirty = true;
  }

  setSelectedTile(tile: number): void {
    this.selectedTile = tile;
    this.overlayDirty = true;
  }

  setPath(from: number, tiles: number[] | null, turns: number[] | null): void {
    this.path = tiles && turns ? { from, tiles, turns } : null;
    this.overlayDirty = true;
  }

  // --- Camera ----------------------------------------------------------------

  centerOnTile(i: number): void {
    if (!this.map) return;
    const c = i % this.map.width;
    const r = (i / this.map.width) | 0;
    this.centerOn(centerX(c, r), centerY(r) - liftOf(this.map, i));
  }

  centerOn(wx: number, wy: number): void {
    this.glide = null;
    const t = this.cameraTarget(wx, wy);
    this.camera.x = t.x;
    this.camera.y = t.y;
    this.dirty = true;
  }

  /** Speed of scrollToTile, from the "Animations" setting ('off' = jump). */
  scrollSpeed: 'fast' | 'normal' | 'off' = 'normal';

  /** Like centerOnTile, but scrolls the camera there smoothly (jumps with animations off). */
  scrollToTile(i: number): void {
    if (!this.map) return;
    if (this.scrollSpeed === 'off') {
      this.centerOnTile(i);
      return;
    }
    const c = i % this.map.width;
    const r = (i / this.map.width) | 0;
    const t = this.cameraTarget(centerX(c, r), centerY(r) - liftOf(this.map, i));
    let dx = t.x - this.camera.x;
    const dy = t.y - this.camera.y;
    // The world wraps east-west: take the shorter way around.
    if (this.map.wrapX) {
      const ww = worldSize(this.map).width;
      dx = ((dx % ww) + ww * 1.5) % ww - ww / 2;
    }
    const screenDist = Math.sqrt(dx * dx + dy * dy) * this.camera.zoom;
    if (screenDist < 1) {
      this.glide = null;
      return;
    }
    const ms = Math.min(GLIDE_MAX_MS, GLIDE_MIN_MS + screenDist * GLIDE_MS_PER_PX) * (this.scrollSpeed === 'fast' ? GLIDE_FAST : 1);
    this.glide = { x: this.camera.x, y: this.camera.y, dx, dy, start: performance.now(), ms };
    this.dirty = true;
  }

  /** Camera position that puts the world point at the focus point (screen center or a compact game's focus). */
  private cameraTarget(wx: number, wy: number): { x: number; y: number } {
    const focus = this.focusPoint?.();
    return {
      x: wx + (focus ? (this.app.screen.width / 2 - focus.x) / this.camera.zoom : 0),
      y: wy + (focus ? (this.app.screen.height / 2 - focus.y) / this.camera.zoom : 0),
    };
  }

  private applyGlide(now: number): void {
    const g = this.glide;
    if (!g) return;
    const p = Math.min(1, (now - g.start) / g.ms);
    const e = p < 0.5 ? 4 * p * p * p : 1 - ((2 - 2 * p) ** 3) / 2; // ease in-out cubic
    this.camera.x = g.x + g.dx * e;
    this.camera.y = g.y + g.dy * e;
    if (p >= 1) this.glide = null;
    this.dirty = true;
  }

  /** Optional screen position for camera focus, accounting for a compact game's HUD. */
  focusPoint: (() => { x: number; y: number } | null) | null = null;

  toggleGrid(): void {
    this.gridVisible = !this.gridVisible;
    this.dirty = true;
  }

  toggleResources(): void {
    this.iconsVisible = !this.iconsVisible;
    this.dirty = true;
  }

  viewRect(): ViewRect {
    const { width, height } = this.app.screen;
    const z = this.camera.zoom;
    return {
      x: this.camera.x - width / 2 / z,
      y: this.camera.y - height / 2 / z,
      width: width / z,
      height: height / z,
    };
  }

  // --- Frame loop ------------------------------------------------------

  private frame = (time: number): void => {
    if (this.destroyed) return;
    const dt = Math.min(0.05, (time - this.lastTime) / 1000 || 0);
    this.lastTime = time;
    this.applyKeyboard(dt);
    this.applyGlide(performance.now());
    if (this.units.needsTick && (this.units.animating || (!document.hidden && this.allowIdleAnimation()))) {
      const changed = track('Unit animation', () => this.units.tick(performance.now()));
      if (changed) this.dirty = true;
    }
    if (this.effects.active) {
      track('Effects', () => this.effects.tick(performance.now()));
      this.dirty = true;
    }
    if (this.dirty || this.overlayDirty) {
      this.dirty = false;
      track('Draw frame', () => {
        this.applyCamera();
        if (this.overlayDirty) this.drawOverlay();
        const t0 = performance.now();
        this.app.renderer.render(this.app.stage);
        this.lastRenderMs = performance.now() - t0;
        this.frames++;
      });
      // Auto quality: measure only continuous rendering (scrolling, animations) in the detailed view.
      if (this.governor && this.detailed) {
        const lower = this.lastRenderAt >= 0 ? this.governor.sample(time - this.lastRenderAt) : null;
        if (lower !== null) {
          storeAutoLevel(lower);
          this.applyQuality(lower);
        }
      }
      this.lastRenderAt = time;
      track('After frame (minimap, display)', () => this.events.onFrame());
    } else this.lastRenderAt = -1;
    requestAnimationFrame(this.frame);
  };

  private applyCamera(): void {
    const { width, height } = this.app.screen;
    if (this.map) {
      const size = worldSize(this.map);
      if (this.map.wrapX) {
        // With three instances the visible area may span at most two world widths.
        this.camera.zoom = Math.max(this.camera.zoom, width / (2 * size.width));
        this.camera.x = ((this.camera.x % size.width) + size.width) % size.width;
      } else {
        this.camera.x = Math.max(0, Math.min(size.width, this.camera.x));
      }
      this.camera.y = Math.max(0, Math.min(size.height, this.camera.y));
    }
    const z = this.camera.zoom;
    this.world.scale.set(z);
    this.world.position.set(width / 2 - this.camera.x * z, height / 2 - this.camera.y * z);
    // Close up: sharp unit figures (with hysteresis, so they don't switch back and forth at the threshold).
    this.sharpUnits = this.sharpUnits ? z >= SHARP_FIGURES_OFF : z >= SHARP_FIGURES_ON;
    this.units?.setSharp(this.sharpUnits);
    this.units?.setZoom(z);

    if (!this.view) return;
    const top = this.camera.y - height / 2 / z;
    const bottom = this.camera.y + height / 2 / z;
    const left = this.camera.x - width / 2 / z;
    const right = this.camera.x + width / 2 / z;
    this.units.cull(left, top, right, bottom);
    const ww = this.view.worldWidth;
    const showGrid = this.gridVisible && z >= GRID_MIN_ZOOM;
    const showIcons = this.iconsVisible && z >= ICON_MIN_ZOOM;
    const copyVisible = this.view.offsets.map((off) => off + ww + HEX >= left && off - HEX <= right);
    for (const row of this.view.rows) {
      const rowVisible = row.maxY >= top && row.minY <= bottom;
      for (let k = 0; k < copyVisible.length; k++) {
        const v = rowVisible && copyVisible[k];
        row.terrain[k].visible = v;
        if (row.surface[k]) row.surface[k].visible = v;
        row.rivers[k].visible = v;
        row.grid[k].visible = v && showGrid;
        row.icons[k].visible = v && showIcons;
      }
    }
    // Line widths of the markers stay constant on screen.
    this.overlayDirty = true;
  }

  private drawOverlay(): void {
    this.overlayDirty = false;
    const g = this.overlay;
    g.clear();
    this.tileOutlines.clear();
    for (const c of this.pathLabels.removeChildren()) c.destroy();
    const map = this.map;
    if (!map || !this.view) return;
    const w = 1 / this.camera.zoom;
    for (const off of this.view.offsets) {
      if (this.hover >= 0 && this.hover !== this.selectedTile) {
        this.tileOutlines.poly(this.tileTop(this.hover, off)).stroke({ width: 2 * w, color: 0xffffff, alpha: 0.7 });
      }
      if (this.selectedTile >= 0) {
        this.tileOutlines.poly(this.tileTop(this.selectedTile, off)).stroke({ width: 3 * w, color: 0xffd54a, alpha: 1 });
      }
      if (this.path) this.drawPath(g, off, w);
    }
  }

  private drawPath(g: Graphics, off: number, w: number): void {
    const map = this.map!;
    const { from, tiles, turns } = this.path!;
    // Keep world coordinates continuous along the seam (no jump across the whole map).
    const ww = this.view!.worldWidth;
    const pts: { x: number; y: number }[] = [];
    let last = tokenPos(map, from);
    pts.push(last);
    for (const t of tiles) {
      const p = { ...tokenPos(map, t) };
      p.y += TOKEN_RAISE_PATH;
      while (p.x - last.x > ww / 2) p.x -= ww;
      while (last.x - p.x > ww / 2) p.x += ww;
      pts.push(p);
      last = p;
    }
    pts[0] = { x: pts[0].x, y: pts[0].y + TOKEN_RAISE_PATH };
    g.moveTo(pts[0].x + off, pts[0].y);
    for (let k = 1; k < pts.length; k++) g.lineTo(pts[k].x + off, pts[k].y);
    g.stroke({ width: 3 * w, color: 0xffffff, alpha: 0.85, cap: 'round', join: 'round' });

    for (let k = 0; k < tiles.length; k++) {
      const p = pts[k + 1];
      const endOfTurn = k === tiles.length - 1 || turns[k + 1] !== turns[k];
      if (!endOfTurn) {
        g.circle(p.x + off, p.y, 3 * w).fill(0xffffff);
        continue;
      }
      g.circle(p.x + off, p.y, 9 * w).fill({ color: 0x10151f, alpha: 0.9 }).stroke({ width: 2 * w, color: 0xffffff });
      const label = new BitmapText({
        text: String(turns[k] + 1),
        style: { fontFamily: 'Arial', fontSize: 12, fill: 0xffffff, fontWeight: 'bold' },
      });
      label.anchor.set(0.5);
      label.scale.set(w);
      label.position.set(p.x + off, p.y);
      this.pathLabels.addChild(label);
    }
  }

  private tileTop(i: number, offset: number): number[] {
    const map = this.map!;
    const c = i % map.width;
    const r = (i / map.width) | 0;
    return tileOutline(centerX(c, r) + offset, centerY(r));
  }

  // --- Input -------------------------------------------------------------

  private screenToWorld(sx: number, sy: number): { x: number; y: number } {
    const { width, height } = this.app.screen;
    const z = this.camera.zoom;
    return { x: (sx - width / 2) / z + this.camera.x, y: (sy - height / 2) / z + this.camera.y };
  }

  private pick(sx: number, sy: number): number {
    if (!this.map) return -1;
    const p = this.screenToWorld(sx, sy);
    return pickTile(this.map, p.x, p.y);
  }

  private zoomAt(sx: number, sy: number, factor: number): void {
    this.glide = null;
    const before = this.screenToWorld(sx, sy);
    this.camera.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.camera.zoom * factor));
    const { width, height } = this.app.screen;
    this.camera.x = before.x - (sx - width / 2) / this.camera.zoom;
    this.camera.y = before.y - (sy - height / 2) / this.camera.zoom;
    this.dirty = true;
  }

  private setHover(tile: number, x = 0, y = 0): void {
    if (tile === this.hover) {
      this.events.onHover(tile, x, y);
      return;
    }
    this.hover = tile;
    this.overlayDirty = true;
    this.events.onHover(tile, x, y);
  }

  private bindInput(): void {
    const canvas = this.app.canvas;
    canvas.style.touchAction = 'none';
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    // The graphics card lost the context (driver restart, overload): into the crash log.
    canvas.addEventListener('webglcontextlost', () => reportIssue('Graphics', 'WebGL context lost',
      '**What happened:** The browser lost the WebGL context (graphics driver restarted or overloaded). The map then stays empty or the game hangs.'));
    canvas.addEventListener('webglcontextrestored', () => note('WebGL context restored'));

    canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 2) {
        const t = this.pick(e.offsetX, e.offsetY);
        if (t >= 0) this.events.onRightClick(t);
        return;
      }
      if (e.button !== 0 || this.drag) return;
      canvas.setPointerCapture(e.pointerId);
      const drag = { id: e.pointerId, x: e.offsetX, y: e.offsetY, moved: false, long: false };
      this.drag = drag;
      // Touch/pen: a long press acts like a right click (move or attack a unit).
      if (e.pointerType !== 'mouse') {
        const x = e.offsetX;
        const y = e.offsetY;
        setTimeout(() => {
          if (this.drag !== drag || drag.moved) return;
          drag.long = true;
          navigator.vibrate?.(15);
          const t = this.pick(x, y);
          if (t >= 0) this.events.onRightClick(t);
        }, LONG_PRESS_MS);
      }
    });

    canvas.addEventListener('pointermove', (e) => track('Mouse move', () => {
      const d = this.drag;
      if (d && d.id === e.pointerId) {
        const dx = e.offsetX - d.x;
        const dy = e.offsetY - d.y;
        if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        d.moved = true;
        this.glide = null;
        d.x = e.offsetX;
        d.y = e.offsetY;
        this.camera.x -= dx / this.camera.zoom;
        this.camera.y -= dy / this.camera.zoom;
        this.dirty = true;
        return;
      }
      this.setHover(this.pick(e.offsetX, e.offsetY), e.clientX, e.clientY);
    }));

    const endDrag = (e: PointerEvent) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      this.drag = null;
      if (!d.moved && !d.long && e.type === 'pointerup') this.events.onClick(this.pick(e.offsetX, e.offsetY));
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('pointerleave', () => {
      if (!this.drag) this.setHover(-1);
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        // Trackpad pinch arrives as a wheel event with ctrlKey.
        const speed = e.ctrlKey ? 0.01 : 0.0015;
        const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        track('Zoom', () => this.zoomAt(e.offsetX, e.offsetY, Math.exp(-delta * speed)));
      },
      { passive: false },
    );

    window.addEventListener('keydown', (e) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey) return;
      const k = e.key.toLowerCase();
      const dir = this.panKey(e);
      if (dir) {
        this.keys.set(k, dir);
        e.preventDefault();
      } else if (k === '+' || k === '=') {
        this.zoomAt(this.app.screen.width / 2, this.app.screen.height / 2, 1.2);
      } else if (k === '-') {
        this.zoomAt(this.app.screen.width / 2, this.app.screen.height / 2, 1 / 1.2);
      }
    }, { signal: this.abort.signal });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()), { signal: this.abort.signal });
    window.addEventListener('blur', () => this.keys.clear(), { signal: this.abort.signal });
  }

  private applyKeyboard(dt: number): void {
    if (this.keys.size === 0 || dt === 0) return;
    let dx = 0;
    let dy = 0;
    const dirs = new Set(this.keys.values());
    if (dirs.has('left')) dx -= 1;
    if (dirs.has('right')) dx += 1;
    if (dirs.has('up')) dy -= 1;
    if (dirs.has('down')) dy += 1;
    if (dx === 0 && dy === 0) return;
    this.glide = null;
    const step = (KEY_PAN_SPEED * dt) / this.camera.zoom;
    this.camera.x += dx * step;
    this.camera.y += dy * step;
    this.dirty = true;
  }
}

/** Waypoints lie slightly below the badge, at the height of the tile surface. */
const TOKEN_RAISE_PATH = 10;


/** From this duration on a touch counts as a "long press" (= right click). */
const LONG_PRESS_MS = 500;

export type PanDirection = 'up' | 'down' | 'left' | 'right';

export function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');
}
