import { type Msg, msg } from '../i18n/msg';
import type { TurnEvent } from './city';
import { isHostile, relation } from './diplomacy';
import type { GameState, Unit } from './game';
import type { GameMap } from './map';
import { Improvement } from './rules/improvements';
import { isWater } from './rules/terrain';
import { UNIT_TYPES } from './rules/units';

/**
 * Pillaging: a land combat unit in foreign territory destroys the improvement on its tile (mine, plantation …),
 * or the road once no improvement is left. It costs the rest of the turn, brings loot and heals the unit a little.
 * Any foreign territory: at peace the UI declares war first (like an attack) – the simulation only pillages hostile land.
 */
export const PILLAGE_GOLD_IMPROVEMENT = 20;
export const PILLAGE_GOLD_ROAD = 5;
export const PILLAGE_HEAL = 15;

/** Can this unit type pillage at all? Land combat units (no workers, civilians, ships or aircraft). */
export function canPillage(type: number): boolean {
  const t = UNIT_TYPES[type];
  return t.strength > 0 && t.cls !== 'civil' && !t.canWork && !t.naval && !t.air;
}

/** What a pillage on this tile would destroy: an improvement, then the road – or null. */
export function pillageTarget(map: GameMap, tile: number): 'improvement' | 'road' | null {
  if (map.improvement[tile] !== Improvement.None) return 'improvement';
  if (map.road[tile]) return 'road';
  return null;
}

/** Reason why a unit cannot pillage now, without the tile and war checks – or null (shared with the UI). */
export function pillageUnitBlocker(u: Pick<Unit, 'type' | 'moves' | 'carriedBy'>): Msg | null {
  if (!canPillage(u.type)) return msg('blocker.cannotPillage');
  if (u.carriedBy) return msg('blocker.attackFromShip');
  if (u.moves <= 0) return msg('blocker.noMoves');
  return null;
}

/** Reason why `player` cannot pillage `tile`, without the war check – or null (shared with the UI). */
export function pillageTileBlocker(map: GameMap, tileOwner: ArrayLike<number>, player: number, tile: number, isCity: boolean): Msg | null {
  if (isWater(map.terrain[tile])) return msg('blocker.landOnly');
  const owner = tileOwner[tile];
  if (owner < 0 || owner === player) return msg('blocker.pillageForeignOnly');
  if (isCity) return msg('blocker.pillageCity');
  if (!pillageTarget(map, tile)) return msg('blocker.nothingToPillage');
  return null;
}

/** Reason why the unit cannot pillage its tile – or null. At peace the UI declares war first, then sends the command. */
export function pillageBlocker(state: GameState, u: Unit): Msg | null {
  const blocker = pillageUnitBlocker(u) ??
    pillageTileBlocker(state.map, state.tileOwner, u.owner, u.tile, state.cities.some((c) => c.tile === u.tile));
  if (blocker) return blocker;
  const owner = state.tileOwner[u.tile];
  if (!isHostile(state, u.owner, owner)) {
    return relation(state, u.owner, owner).met ? msg('blocker.notAtWar', { other: { player: owner } }) : msg('blocker.unknownCiv');
  }
  return null;
}

/** Pillage the unit's tile. Precondition: pillageBlocker(...) === null. Returns the gold looted. */
export function performPillage(state: GameState, u: Unit, events: TurnEvent[]): number {
  const tile = u.tile;
  const owner = state.tileOwner[tile];
  const what = pillageTarget(state.map, tile);
  let gold: number;
  let victim: Msg;
  let own: Msg;
  if (what === 'improvement') {
    const improvement = state.map.improvement[tile];
    state.map.improvement[tile] = Improvement.None;
    gold = PILLAGE_GOLD_IMPROVEMENT;
    own = msg('event.pillagedImprovement', { improvement: { improvement }, gold });
    victim = msg('event.improvementPillaged', { improvement: { improvement }, by: { player: u.owner } });
  } else {
    state.map.road[tile] = 0;
    gold = PILLAGE_GOLD_ROAD;
    own = msg('event.pillagedRoad', { gold });
    victim = msg('event.roadPillaged', { by: { player: u.owner } });
  }
  state.players[u.owner].gold += gold;
  u.hp = Math.min(100, u.hp + PILLAGE_HEAL);
  u.moves = 0;
  u.acted = true;
  u.path = null;
  events.push({ player: u.owner, msg: own, tile });
  if (owner >= 0 && owner !== u.owner) events.push({ player: owner, msg: victim, tile });
  return gold;
}
