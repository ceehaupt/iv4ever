import { CanvasSource, Rectangle, Texture } from 'pixi.js';
import { track } from '../diag/diag';
import { UNIT_TYPES } from '../sim/rules/units';
import { BAKE_ANCHOR_X, BAKE_ANCHOR_Y, BAKE_BOX, bakeFrames, bakeSheet, cellSize } from './figureBake';
import { actionFigure, actionFrames, type FigureAction } from './figureMotion';
import { type Figure, lowPolyMesh } from './figures3d';
import { appearanceFigure, type UnitStyle } from './unitAppearance';
import { DEFAULT_FIGURE_STYLE, type FigureStyle } from './unitFigureStyle';

/** World pixels per figure unit on the map. */
export const FIGURE_WORLD_SCALE = 1.3;
/** Image pixels per figure unit when pre-rendering (enough up to about zoom 1.5). */
const BAKE_SCALE = 2;
const DETAIL_SCALE = 3;
const worldScale = (fig: Figure): number => !fig.classic && fig.shadow === 6 ? 1.55 : FIGURE_WORLD_SCALE;
/** Sharp level for close zoom: at most this many image pixels per figure unit (memory per sheet grows quadratically). */
const SHARP_SCALE_MAX = 6;
/** Dark outline around the figures in image pixels (0 = none). */
const OUTLINE_PX = 0;
export const FIGURE_ANCHOR_X = BAKE_ANCHOR_X / BAKE_BOX;
export const FIGURE_ANCHOR_Y = BAKE_ANCHOR_Y / BAKE_BOX;

export interface FigureTextures {
  key: string;
  /** Per facing (index as in FACING_DEGREES): base image or player color mask. */
  base: Texture[];
  team: Texture[];
  /** Sprite scale that maps the baked image to its size on the map. */
  scale: number;
}

/**
 * Image pixels per figure unit for the sharp level: enough for the highest zoom on this screen
 * (zoom × device pixel ratio), never below the normal level.
 */
export function sharpBakeScale(maxZoom: number, pixelRatio: number): number {
  return Math.max(BAKE_SCALE + 1, Math.min(SHARP_SCALE_MAX, Math.ceil(FIGURE_WORLD_SCALE * maxZoom * Math.min(2, pixelRatio || 1))));
}

/**
 * Figures per faction, equipment period and unit, rendered only when encountered (six facings × two layers).
 * Close up a second, sharper sheet is used – only for the types actually seen close up (`sharp`), rendered while idle.
 */
export class FigureAtlas {
  private readonly sheets = new Map<string, FigureTextures>();
  private readonly sharpSheets = new Map<string, FigureTextures>();
  private readonly actionSheets = new Map<string, FigureTextures[]>();
  private readonly poseQueue = new Map<string, { fig: Figure; action: FigureAction }>();
  /** Types waiting for their sharp sheet. */
  private readonly sharpQueue = new Map<string, Figure>();
  private sharpIdle = 0;
  private motionIdle = 0;

  /** sharpScale: image pixels per figure unit of the sharp level; onSharpReady: a sharp sheet is done (redraw). */
  constructor(private readonly sharpScale: number, private readonly onSharpReady: () => void,
    private readonly appearance: UnitStyle = 'detailed') {}

  private figure(type: number, culture: FigureStyle): Figure {
    return appearanceFigure(UNIT_TYPES[type].key, this.appearance, culture);
  }

  destroy(): void {
    if (this.sharpIdle) (window.cancelIdleCallback ?? window.clearTimeout)(this.sharpIdle);
    if (this.motionIdle) (window.cancelIdleCallback ?? window.clearTimeout)(this.motionIdle);
    this.sharpIdle = 0;
    this.motionIdle = 0;
    this.sharpQueue.clear();
    this.poseQueue.clear();
    const all = [...this.sheets.values(), ...this.sharpSheets.values(), ...[...this.actionSheets.values()].flat()];
    const sources = new Set(all.map((frame) => frame.base[0].source));
    for (const frame of all) for (const t of [...frame.base, ...frame.team]) t.destroy(false);
    for (const source of sources) source.destroy();
    this.sheets.clear();
    this.sharpSheets.clear();
    this.actionSheets.clear();
  }

  get(type: number, style: FigureStyle = DEFAULT_FIGURE_STYLE): FigureTextures {
    const fig = this.figure(type, style);
    let t = this.sheets.get(fig.key);
    if (!t) {
      t = track('bake figure', () => this.bake(fig, fig.classic ? BAKE_SCALE : DETAIL_SCALE));
      this.sheets.set(fig.key, t);
    }
    return t;
  }

  /** Sharp sheet if already rendered – otherwise it is queued (idle) and the normal one is returned. */
  sharp(type: number, style: FigureStyle = DEFAULT_FIGURE_STYLE): FigureTextures {
    const fig = this.figure(type, style);
    const t = this.sharpSheets.get(fig.key);
    if (t) return t;
    this.sharpQueue.set(fig.key, fig);
    this.scheduleSharp();
    return this.get(type, style);
  }

  /** Motion is baked once for an encountered faction/unit, independently of standing sheets. */
  motion(type: number, style: FigureStyle = DEFAULT_FIGURE_STYLE): FigureTextures[] {
    return this.sequence(this.figure(type, style), 'move');
  }

  attack(type: number, style: FigureStyle = DEFAULT_FIGURE_STYLE): FigureTextures[] {
    return this.sequence(this.figure(type, style), 'attack');
  }

  /** Breathing is prepared during idle time; keep the standing pose until it is ready. */
  idle(type: number, style: FigureStyle = DEFAULT_FIGURE_STYLE): FigureTextures[] | undefined {
    const fig = this.figure(type, style);
    const hit = this.actionSheets.get(`${fig.key}:idle`);
    if (!hit) this.queuePose(fig, 'idle');
    return hit;
  }

  private sequence(fig: Figure, action: FigureAction): FigureTextures[] {
    const key = `${fig.key}:${action}`;
    let frames = this.actionSheets.get(key);
    if (!frames) {
      frames = track(`bake ${action} figures`, () => {
        const count = actionFrames(action);
        const scale = fig.classic ? BAKE_SCALE : DETAIL_SCALE;
        const meshes = Array.from({ length: count }, (_, i) => lowPolyMesh(actionFigure(fig, i, action)));
        const canvas = bakeFrames(meshes, scale);
        const source = new CanvasSource({ resource: canvas, autoGenerateMipmaps: true });
        const size = cellSize(scale);
        const across = canvas.width / (size * 6), rows = Math.ceil(count / across);
        return meshes.map((_, frame) => {
          const texture = (i: number, row: number) => new Texture({ source, frame: new Rectangle(i * size, row * size, size, size) });
          const column = frame % across * 6, row = Math.floor(frame / across);
          return { key, base: [0, 1, 2, 3, 4, 5].map((i) => texture(column + i, row)),
            team: [0, 1, 2, 3, 4, 5].map((i) => texture(column + i, row + rows)), scale: worldScale(fig) / scale };
        });
      });
      this.actionSheets.set(key, frames);
    }
    return frames;
  }

  /** Prepare the selected unit during idle time, before the player issues a move. */
  prepareMotion(type: number, style: FigureStyle): void {
    this.queuePose(this.figure(type, style), 'move');
  }

  private queuePose(fig: Figure, action: FigureAction): void {
    const key = `${fig.key}:${action}`;
    if (this.actionSheets.has(key)) return;
    this.poseQueue.set(key, { fig, action });
    if (this.motionIdle) return;
    const next = (): void => {
      const request = this.poseQueue.entries().next().value;
      if (!request) { this.motionIdle = 0; return; }
      this.poseQueue.delete(request[0]);
      this.sequence(request[1].fig, request[1].action);
      this.onSharpReady();
      this.motionIdle = whenIdle(next);
    };
    this.motionIdle = whenIdle(next);
  }

  /** Bake only encountered variants. Retire unused sheets above the cache budget, never live sprites.
   * This avoids eagerly baking 18 civilizations × six periods × every unit and both resolutions. */
  retain(active: ReadonlySet<string>): void {
    const variants = new Set([...active].map((key) => key.replace(/:(move|idle|attack)$/, '')));
    for (const [key] of this.poseQueue) if (!variants.has(key.replace(/:(move|idle|attack)$/, ''))) this.poseQueue.delete(key);
    for (const [key] of this.sharpQueue) if (!variants.has(key)) this.sharpQueue.delete(key);
    for (const [sheets, limit] of [[this.sheets, 96], [this.sharpSheets, 24]] as const) {
      for (const [key, sheet] of sheets) {
        if (sheets.size <= limit) break;
        if (active.has(key)) continue;
        const source = sheet.base[0].source;
        for (const t of [...sheet.base, ...sheet.team]) t.destroy(false);
        source.destroy();
        sheets.delete(key);
      }
    }
    for (const [action, budget] of [['move', 3], ['idle', 2], ['attack', 3]] as const) {
      let count = [...this.actionSheets.keys()].filter((key) => key.endsWith(`:${action}`)).length;
      for (const [key, frames] of this.actionSheets) {
        if (count <= budget) break;
        if (!key.endsWith(`:${action}`) || active.has(key)) continue;
        const source = frames[0].base[0].source;
        for (const frame of frames) for (const t of [...frame.base, ...frame.team]) t.destroy(false);
        source.destroy();
        this.actionSheets.delete(key);
        count--;
      }
    }
  }

  private scheduleSharp(): void {
    if (this.sharpIdle) return;
    const next = (): void => {
      const fig = this.sharpQueue.values().next().value;
      if (fig === undefined) {
        this.sharpIdle = 0;
        return;
      }
      this.sharpQueue.delete(fig.key);
      if (!this.sharpSheets.has(fig.key)) {
        this.sharpSheets.set(fig.key, track('bake sharp figure', () => this.bake(fig, this.sharpScale)));
        this.onSharpReady();
      }
      this.sharpIdle = whenIdle(next);
    };
    this.sharpIdle = whenIdle(next);
  }

  private bake(fig: Figure, scale: number): FigureTextures {
    // Outline width in screen terms stays the same at both levels.
    const outline = Math.max(1, Math.round((OUTLINE_PX * scale) / BAKE_SCALE));
    const canvas = bakeSheet(lowPolyMesh(fig), scale, fig.classic ? Math.max(1, Math.round(scale / 2)) : OUTLINE_PX > 0 ? outline : 0);
    // Mipmaps: figures zoomed far out flicker less.
    const source = new CanvasSource({ resource: canvas, autoGenerateMipmaps: true });
    const size = cellSize(scale);
    const tex = (i: number, row: number) => new Texture({ source, frame: new Rectangle(i * size, row * size, size, size) });
    return {
      key: fig.key,
      base: [0, 1, 2, 3, 4, 5].map((i) => tex(i, 0)),
      team: [0, 1, 2, 3, 4, 5].map((i) => tex(i, 1)),
      scale: worldScale(fig) / scale,
    };
  }
}

function whenIdle(cb: () => void): number {
  return (window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 50)))(cb) as number;
}
