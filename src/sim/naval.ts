import type { GameMap } from './map';
import { type StepCost, stepCost } from './path';
import { Feature, Terrain } from './rules/terrain';
import { MOVE_SCALE, UNIT_TYPES } from './rules/units';

/**
 * Seafaring: ships move on coastal waters (ocean only if ocean-going), into own coastal cities
 * and never onto inland lakes (except work boats) or pack ice. Land units board an own transport with a free slot by moving onto
 * its water tile, and go ashore by moving onto a land tile (landing ends the move).
 */

export function sailable(map: GameMap, type: number, tile: number, ownCities: ReadonlySet<number>, navigation = false): boolean {
  const t = map.terrain[tile];
  if (map.feature[tile] === Feature.Ice) return false;
  if (t === Terrain.Coast) return true;
  if (t === Terrain.Ocean) return navigation || UNIT_TYPES[type].ocean === true;
  if (t === Terrain.Lake) return UNIT_TYPES[type].lakes === true;
  return ownCities.has(tile);
}

export interface MoveContext {
  map: GameMap;
  type: number;
  isKnown: (i: number) => boolean;
  /** Foreign units/cities, as far as known. */
  isBlocked: (i: number) => boolean;
  /** Own cities (ships may enter if coastal). */
  ownCities: ReadonlySet<number>;
  /** Water tiles with an own transport that still has room. */
  transports: ReadonlySet<number>;
  roadCost: number;
  /** Navigation researched: all ships may enter the ocean. */
  navigation?: boolean;
}

/** Step cost for a unit – land or naval, including boarding and disembarking. */
export function unitCost(ctx: MoveContext): StepCost {
  const { map, type } = ctx;
  if (UNIT_TYPES[type].naval) {
    return (_from, to) => {
      if (ctx.isBlocked(to)) return Infinity;
      if (!ctx.isKnown(to)) return MOVE_SCALE;
      return sailable(map, type, to, ctx.ownCities, ctx.navigation) ? MOVE_SCALE : Infinity;
    };
  }
  return (from, to) => {
    if (ctx.transports.has(to)) return MOVE_SCALE;
    if (ctx.isBlocked(to)) return Infinity;
    if (!ctx.isKnown(to)) return MOVE_SCALE;
    return stepCost(map, from, to, ctx.roadCost);
  };
}
