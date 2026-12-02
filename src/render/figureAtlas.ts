import { Rectangle, Texture } from 'pixi.js';
import { track } from '../diag/diag';
import { UNIT_TYPES } from '../sim/rules/units';
import { BAKE_ANCHOR_X, BAKE_ANCHOR_Y, BAKE_BOX, bakeSheet, cellSize } from './figureBake';
import { lowPolyMesh } from './figures3d';
import { unitFigure } from './unitFigures';

/** World pixels per figure unit on the map. */
export const FIGURE_WORLD_SCALE = 1.3;
/** Image pixels per figure unit when pre-rendering (≈ 1.5×, so it stays sharp when zooming in). */
const BAKE_SCALE = 2;
/** Sprite scale and anchor (feet) for the baked cells. */
export const FIGURE_SPRITE_SCALE = FIGURE_WORLD_SCALE / BAKE_SCALE;
export const FIGURE_ANCHOR_X = BAKE_ANCHOR_X / BAKE_BOX;
export const FIGURE_ANCHOR_Y = BAKE_ANCHOR_Y / BAKE_BOX;

export interface FigureTextures {
  /** Per facing (index as in FACING_DEGREES): base image or player color mask. */
  base: Texture[];
  team: Texture[];
}

/**
 * Low-poly figures per unit type, rendered only when needed (one sheet with 6 directions × 2 layers per type).
 * `prefetch` renders the remaining types bit by bit while idle, so nothing stutters when they first appear.
 */
export class FigureAtlas {
  private readonly sheets = new Map<number, FigureTextures>();
  private idle = 0;

  get(type: number): FigureTextures {
    let t = this.sheets.get(type);
    if (!t) {
      t = track('bake figure', () => this.bake(type));
      this.sheets.set(type, t);
    }
    return t;
  }

  /** Render all still missing types while idle (one per idle slice). */
  prefetch(): void {
    if (this.idle) return;
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 50));
    const next = (): void => {
      const type = UNIT_TYPES.findIndex((_, i) => !this.sheets.has(i));
      if (type < 0) {
        this.idle = 0;
        return;
      }
      this.get(type);
      this.idle = idle(next) as number;
    };
    this.idle = idle(next) as number;
  }

  private bake(type: number): FigureTextures {
    const canvas = bakeSheet(lowPolyMesh(unitFigure(UNIT_TYPES[type].key)), BAKE_SCALE, 2);
    const source = Texture.from(canvas).source;
    const size = cellSize(BAKE_SCALE);
    const tex = (i: number, row: number) => new Texture({ source, frame: new Rectangle(i * size, row * size, size, size) });
    return { base: [0, 1, 2, 3, 4, 5].map((i) => tex(i, 0)), team: [0, 1, 2, 3, 4, 5].map((i) => tex(i, 1)) };
  }
}
