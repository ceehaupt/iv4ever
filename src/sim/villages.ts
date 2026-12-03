import { msg } from '../i18n/msg';
import { BARB_START_TURN, spawnType } from './barbarians';
import type { TurnEvent } from './city';
import { addUnit, type GameState, type Unit } from './game';
import { forEachNeighbor, tileDistance, tilesAround } from './hex';
import { rememberTiles } from './memory';
import { Rng } from './rng';
import { peopleOf, unitForPeople } from './rules/leaders';
import { canResearch, TECHS } from './rules/techs';
import { Feature, isWater, Relief } from './rules/terrain';
import { UNIT_TYPES, UnitTypeId } from './rules/units';

/**
 * Tribal villages: small settlements scattered over the map at the start. The first land unit of a civilization
 * to enter one receives a one-time reward – gold, a map of the surroundings, a unit, a technology, rarely a settler –
 * or, now and then, angry warriors. The village then disappears. Raiders ignore villages.
 */

/** One village per this many land tiles. */
const LAND_PER_VILLAGE = 70;
/** Minimum distance to every start position (the start surroundings are explored up to radius 3). */
const MIN_START_DISTANCE = 4;
const MIN_SPACING = 5;
/** Radius of the map a village shows. */
export const VILLAGE_MAP_RADIUS = 5;
/** Technologies only from this turn on (no rush in the first turns). */
export const VILLAGE_TECH_TURN = 10;
/** Fewer newly revealed tiles than this: the map is worthless, the elders give gold instead. */
const MIN_MAP_GAIN = 6;

export type VillageOutcome = 'goldSmall' | 'goldLarge' | 'map' | 'unit' | 'tech' | 'settler' | 'hostile';

/** Base weights (only outcomes whose condition holds take part in the draw). */
export const VILLAGE_WEIGHTS: Readonly<Record<VillageOutcome, number>> = {
  goldSmall: 28,
  goldLarge: 10,
  map: 20,
  unit: 15,
  tech: 8,
  settler: 4,
  hostile: 15,
};

export const VILLAGE_GOLD_SMALL: readonly [number, number] = [20, 35];
export const VILLAGE_GOLD_LARGE: readonly [number, number] = [50, 80];

/** Can a village stand here? Land, walkable, not on mountains or ice. */
function villageSite(state: GameState, t: number): boolean {
  const m = state.map;
  return !isWater(m.terrain[t]) && m.relief[t] !== Relief.Mountain && m.feature[t] !== Feature.Ice;
}

/**
 * Scatter villages at game creation. Uses its own random stream (from the seed) so the game's random sequence
 * stays the same as without villages.
 */
export function placeVillages(state: GameState): void {
  const m = state.map;
  const n = m.width * m.height;
  let land = 0;
  for (let i = 0; i < n; i++) if (!isWater(m.terrain[i])) land++;
  const target = Math.floor(land / LAND_PER_VILLAGE);
  const rng = new Rng(state.options.seed ^ 0x71a6e5);
  for (let attempt = 0; attempt < target * 40 && state.villages.length < target; attempt++) {
    const t = rng.int(n);
    if (!villageSite(state, t)) continue;
    if (state.starts.some((s) => tileDistance(m, s, t) < MIN_START_DISTANCE)) continue;
    if (state.villages.some((v) => tileDistance(m, v, t) < MIN_SPACING)) continue;
    state.villages.push(t);
  }
}

/** Which outcomes are possible for this unit right now? */
function possibleOutcomes(state: GameState, u: Unit): VillageOutcome[] {
  const p = state.players[u.owner];
  const out: VillageOutcome[] = ['goldSmall', 'goldLarge', 'map', 'unit'];
  if (state.turn >= VILLAGE_TECH_TURN && TECHS.some((_, id) => canResearch(p.techs, id))) out.push('tech');
  // A settler only for civilizations that already have a city (no double start).
  if (p.foundedCity) out.push('settler');
  // Angry warriors only meet military units, and only once raiders are active (otherwise they would stand idle).
  if (state.turn >= BARB_START_TURN && UNIT_TYPES[u.type].strength > 0 && freeNeighbors(state, u.tile).length) out.push('hostile');
  return out;
}

function draw(rng: GameState['rng'], options: VillageOutcome[]): VillageOutcome {
  const total = options.reduce((s, o) => s + VILLAGE_WEIGHTS[o], 0);
  let r = rng.next() * total;
  for (const o of options) {
    r -= VILLAGE_WEIGHTS[o];
    if (r < 0) return o;
  }
  return options[options.length - 1];
}

function range(rng: GameState['rng'], [min, max]: readonly [number, number]): number {
  return min + rng.int(max - min + 1);
}

/** Neighboring land tiles without foreign units or cities (for the angry warriors). */
function freeNeighbors(state: GameState, tile: number): number[] {
  const m = state.map;
  const out: number[] = [];
  forEachNeighbor(m, tile, (nb) => {
    if (!villageSite(state, nb)) return;
    if (state.cities.some((c) => c.tile === nb)) return;
    if (state.units.some((o) => o.tile === nb && o.owner !== state.barbarian)) return;
    out.push(nb);
  });
  return out;
}

/** Reveal the surroundings; returns the number of newly explored tiles. */
function revealMap(state: GameState, owner: number, center: number): number {
  const p = state.players[owner];
  const mask = new Uint8Array(p.explored.length);
  let gained = 0;
  for (const t of tilesAround(state.map, center, VILLAGE_MAP_RADIUS)) {
    if (p.explored[t]) continue;
    p.explored[t] = 1;
    mask[t] = 1;
    gained++;
  }
  // Humans see revealed tiles in the fog as they are now.
  if (gained && p.memory) rememberTiles(state, p, p.memory, mask);
  return gained;
}

export interface VillageResult {
  outcome: VillageOutcome;
  /** Tiles of hostile units that appeared (empty unless outcome = hostile). */
  spawned: number[];
}

/**
 * A unit enters the tile: if there is a village and the unit may claim it, evaluate it once and remove it.
 * Returns null if nothing happened.
 */
export function enterVillage(state: GameState, u: Unit, tile: number, events: TurnEvent[]): VillageResult | null {
  const idx = state.villages.indexOf(tile);
  if (idx < 0) return null;
  const p = state.players[u.owner];
  if (p.barbarian || UNIT_TYPES[u.type].naval || UNIT_TYPES[u.type].air) return null;
  state.villages.splice(idx, 1);

  let outcome = draw(state.rng, possibleOutcomes(state, u));
  const spawned: number[] = [];
  const ev = (m: TurnEvent['msg']) => events.push({ player: u.owner, msg: m, tile });

  if (outcome === 'map' && revealMap(state, u.owner, tile) < MIN_MAP_GAIN) outcome = 'goldSmall';
  switch (outcome) {
    case 'goldSmall':
    case 'goldLarge': {
      const gold = range(state.rng, outcome === 'goldSmall' ? VILLAGE_GOLD_SMALL : VILLAGE_GOLD_LARGE);
      p.gold += gold;
      ev(msg('event.villageGold', { gold }));
      break;
    }
    case 'map':
      ev(msg('event.villageMap'));
      break;
    case 'unit':
    case 'settler': {
      const base = outcome === 'settler' ? UnitTypeId.Settler : state.rng.next() < 0.5 ? UnitTypeId.Scout : UnitTypeId.Warrior;
      const type = unitForPeople(peopleOf(p), base);
      const gift = addUnit(state, u.owner, type, tile);
      gift.moves = 0; // joins next turn
      ev(msg('event.villageUnit', { unit: { unit: type } }));
      break;
    }
    case 'tech': {
      // A technology of the lowest available tier – useful, but no leap ahead.
      const open = TECHS.map((_, id) => id).filter((id) => canResearch(p.techs, id));
      const tier = Math.min(...open.map((id) => TECHS[id].tier));
      const pool = open.filter((id) => TECHS[id].tier === tier);
      const tech = pool[state.rng.int(pool.length)];
      p.techs[tech] = 1;
      if (p.goal === tech) p.goal = -1;
      ev(msg('event.villageTech', { tech: { tech } }));
      break;
    }
    case 'hostile': {
      const free = freeNeighbors(state, tile);
      const count = Math.min(free.length, state.turn < 60 ? 2 : 3);
      for (let k = 0; k < count; k++) {
        const t = free.splice(state.rng.int(free.length), 1)[0];
        addUnit(state, state.barbarian, spawnType(state), t);
        spawned.push(t);
      }
      ev(msg('event.villageHostile', { count }));
      break;
    }
  }
  return { outcome, spawned };
}

/** Known villages of a player that a land unit could visit (for explorers and the AI). */
export function knownVillages(state: GameState, owner: number): number[] {
  const p = state.players[owner];
  return state.villages.filter((t) => p.explored[t] === 1);
}
