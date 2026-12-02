import { Rectangle, Texture } from 'pixi.js';
import { track } from '../diag/diag';
import { UNIT_TYPES } from '../sim/rules/units';
import { BAKE_ANCHOR_X, BAKE_ANCHOR_Y, BAKE_BOX, bakeSheet, cellSize } from './figureBake';
import { lowPolyMesh } from './figures3d';
import { unitFigure } from './unitFigures';

/** Weltpixel je Figureneinheit auf der Karte. */
export const FIGURE_WORLD_SCALE = 1.3;
/** Bildpixel je Figureneinheit beim Vorab-Rendern (≈ 1,5-fach, damit es beim Hineinzoomen scharf bleibt). */
const BAKE_SCALE = 2;
/** Sprite-Maßstab und Anker (Füße) für die gebackenen Zellen. */
export const FIGURE_SPRITE_SCALE = FIGURE_WORLD_SCALE / BAKE_SCALE;
export const FIGURE_ANCHOR_X = BAKE_ANCHOR_X / BAKE_BOX;
export const FIGURE_ANCHOR_Y = BAKE_ANCHOR_Y / BAKE_BOX;

export interface FigureTextures {
  /** Je Blickrichtung (Index wie FACING_DEGREES): Grundbild bzw. Spielerfarben-Maske. */
  base: Texture[];
  team: Texture[];
}

/**
 * Low-Poly-Figuren je Einheitentyp, erst bei Bedarf gerendert (ein Blatt mit 6 Richtungen × 2 Ebenen je Typ).
 * `prefetch` rendert die übrigen Typen nach und nach im Leerlauf, damit beim ersten Auftauchen nichts hakt.
 */
export class FigureAtlas {
  private readonly sheets = new Map<number, FigureTextures>();
  private idle = 0;

  get(type: number): FigureTextures {
    let t = this.sheets.get(type);
    if (!t) {
      t = track('Figur backen', () => this.bake(type));
      this.sheets.set(type, t);
    }
    return t;
  }

  /** Alle noch fehlenden Typen im Leerlauf rendern (einer pro Leerlauf-Häppchen). */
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
