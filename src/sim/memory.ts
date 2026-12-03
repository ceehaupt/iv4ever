import type { GameState, Player } from './game';
import { BuildingId } from './rules/buildings';
import { eraOfTechs } from './rules/eras';
import { cityDefenseAt } from './war';

/**
 * Last seen state per player: what lies on explored but currently not visible tiles is shown in the view
 * the way the player last saw it (foreign cities do not visibly grow in the fog, new roads stay
 * unknown). Only for humans – computer players get no view; the simulation itself never reads this.
 */
export interface PlayerMemory {
  terrain: Uint8Array;
  feature: Uint8Array;
  improvement: Uint8Array;
  road: Uint8Array;
  pollution: Uint8Array;
  /** Tile owner (-1 = nobody). */
  owner: Int16Array;
  /** Foreign cities by tile. */
  cities: Record<number, SeenCity>;
  /** Raider camps (tiles). */
  camps: number[];
  /** Tribal villages (tiles); missing in memories from older save games. */
  villages?: number[];
}

/** A foreign city as last seen. */
export interface SeenCity {
  id: number;
  owner: number;
  name: string;
  size: number;
  capital: boolean;
  defense: number;
  religion: number | null;
  holy: boolean;
  era: number;
  /** Visible fortification (wallsOf); missing in older save games = none. */
  walls?: number;
}

/** Fortification seen from outside: 0 none, 1 palisade, 2 castle. */
export function wallsOf(buildings: readonly number[]): number {
  return buildings.includes(BuildingId.Castle) ? 2 : buildings.includes(BuildingId.Palisade) ? 1 : 0;
}

/** Tiles whose state the memory keeps (the rest of the map never changes). */
export const MEMORY_FIELDS = ['terrain', 'feature', 'improvement', 'road', 'pollution'] as const;

function seeCity(state: GameState, c: GameState['cities'][number]): SeenCity {
  return {
    id: c.id, owner: c.owner, name: c.name, size: c.size, capital: c.buildings.includes(BuildingId.Palace),
    defense: cityDefenseAt(state, c.tile) ?? 0, religion: c.religion ?? null,
    holy: state.religions.some((r) => r.holyCity === c.id), era: eraOfTechs(state.players[c.owner].techs),
    walls: wallsOf(c.buildings),
  };
}

/** New memory: everything explored with its current state (new game, older save games, return from the AI). */
export function createMemory(state: GameState, p: Player): PlayerMemory {
  const n = state.map.width * state.map.height;
  const mem: PlayerMemory = {
    terrain: new Uint8Array(n), feature: new Uint8Array(n), improvement: new Uint8Array(n), road: new Uint8Array(n),
    pollution: new Uint8Array(n), owner: new Int16Array(n).fill(-1), cities: {}, camps: [], villages: [],
  };
  rememberTiles(state, p, mem, p.explored);
  return mem;
}

/** Record the state of all tiles with mask[i] = 1 (including cities and camps there). */
export function rememberTiles(state: GameState, p: Player, mem: PlayerMemory, mask: Uint8Array): void {
  const m = state.map;
  const owner = state.tileOwner;
  let any = false;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    any = true;
    mem.terrain[i] = m.terrain[i];
    mem.feature[i] = m.feature[i];
    mem.improvement[i] = m.improvement[i];
    mem.road[i] = m.road[i];
    mem.pollution[i] = m.pollution[i];
    mem.owner[i] = owner[i];
    // What disappeared (destroyed city, cleared camp) is noticed when the tile is in sight again.
    if (mem.cities[i]) delete mem.cities[i];
  }
  if (!any) return;
  for (const c of state.cities) if (c.owner !== p.id && mask[c.tile]) mem.cities[c.tile] = seeCity(state, c);
  const camps = mem.camps.filter((t) => !mask[t]);
  for (const c of state.camps) if (mask[c.tile]) camps.push(c.tile);
  mem.camps = camps;
  const villages = (mem.villages ?? []).filter((t) => !mask[t]);
  for (const t of state.villages) if (mask[t]) villages.push(t);
  mem.villages = villages;
}
