import { CanvasSource, Rectangle, Texture } from 'pixi.js';
import { track } from '../diag/diag';
import { UNIT_TYPES } from '../sim/rules/units';
import { BAKE_ANCHOR_X, BAKE_ANCHOR_Y, BAKE_BOX, bakeSheet, cellSize } from './figureBake';
import { lowPolyMesh } from './figures3d';
import { unitFigure } from './unitFigures';

/** World pixels per figure unit on the map. */
export const FIGURE_WORLD_SCALE = 1.3;
/** Image pixels per figure unit when pre-rendering (enough up to about zoom 1.5). */
const BAKE_SCALE = 2;
/** Sharp level for close zoom: at most this many image pixels per figure unit (memory per sheet grows quadratically). */
const SHARP_SCALE_MAX = 6;
/** Dark outline around the figures in image pixels (0 = none). */
const OUTLINE_PX = 1;
export const FIGURE_ANCHOR_X = BAKE_ANCHOR_X / BAKE_BOX;
export const FIGURE_ANCHOR_Y = BAKE_ANCHOR_Y / BAKE_BOX;

export interface FigureTextures {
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
 * Low-poly figures per unit type, rendered only when needed (one sheet with 6 directions × 2 layers per type).
 * `prefetch` renders the remaining types bit by bit while idle, so nothing stutters when they first appear.
 * Close up a second, sharper sheet is used – only for the types actually seen close up (`sharp`), rendered while idle.
 */
export class FigureAtlas {
  private readonly sheets = new Map<number, FigureTextures>();
  private readonly sharpSheets = new Map<number, FigureTextures>();
  /** Types waiting for their sharp sheet. */
  private readonly sharpQueue = new Set<number>();
  private idle = 0;
  private sharpIdle = 0;

  /** sharpScale: image pixels per figure unit of the sharp level; onSharpReady: a sharp sheet is done (redraw). */
  constructor(private readonly sharpScale: number, private readonly onSharpReady: () => void) {}

  get(type: number): FigureTextures {
    let t = this.sheets.get(type);
    if (!t) {
      t = track('bake figure', () => this.bake(type, BAKE_SCALE));
      this.sheets.set(type, t);
    }
    return t;
  }

  /** Sharp sheet if already rendered – otherwise it is queued (idle) and the normal one is returned. */
  sharp(type: number): FigureTextures {
    const t = this.sharpSheets.get(type);
    if (t) return t;
    this.sharpQueue.add(type);
    this.scheduleSharp();
    return this.get(type);
  }

  /** Render all still missing types while idle (one per idle slice). */
  prefetch(): void {
    if (this.idle) return;
    const next = (): void => {
      const type = UNIT_TYPES.findIndex((_, i) => !this.sheets.has(i));
      if (type < 0) {
        this.idle = 0;
        return;
      }
      this.get(type);
      this.idle = whenIdle(next);
    };
    this.idle = whenIdle(next);
  }

  private scheduleSharp(): void {
    if (this.sharpIdle) return;
    const next = (): void => {
      const type = this.sharpQueue.values().next().value;
      if (type === undefined) {
        this.sharpIdle = 0;
        return;
      }
      this.sharpQueue.delete(type);
      if (!this.sharpSheets.has(type)) {
        this.sharpSheets.set(type, track('bake sharp figure', () => this.bake(type, this.sharpScale)));
        this.onSharpReady();
      }
      this.sharpIdle = whenIdle(next);
    };
    this.sharpIdle = whenIdle(next);
  }

  private bake(type: number, scale: number): FigureTextures {
    // Outline width in screen terms stays the same at both levels.
    const outline = Math.max(1, Math.round((OUTLINE_PX * scale) / BAKE_SCALE));
    const canvas = bakeSheet(lowPolyMesh(unitFigure(UNIT_TYPES[type].key)), scale, OUTLINE_PX > 0 ? outline : 0);
    // Mipmaps: figures zoomed far out flicker less.
    const source = new CanvasSource({ resource: canvas, autoGenerateMipmaps: true });
    const size = cellSize(scale);
    const tex = (i: number, row: number) => new Texture({ source, frame: new Rectangle(i * size, row * size, size, size) });
    return {
      base: [0, 1, 2, 3, 4, 5].map((i) => tex(i, 0)),
      team: [0, 1, 2, 3, 4, 5].map((i) => tex(i, 1)),
      scale: FIGURE_WORLD_SCALE / scale,
    };
  }
}

function whenIdle(cb: () => void): number {
  return (window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 50)))(cb) as number;
}
