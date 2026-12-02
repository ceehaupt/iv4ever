// Environment (our own design, see docs/RULES.md):
// - Industrial buildings and very large cities cause pollution; the Recycling Center provides relief.
// - Per point of pollution there is a 4% chance each turn that a land tile in the city's territory becomes polluted.
// - Polluted tiles yield 1 less food, production and trade each; workers can clean them up.
// - Climate change: the more tiles are polluted worldwide, the likelier a tile somewhere degrades (grassland → plains → desert).
import type { City, TurnEvent } from './city';
import type { GameState } from './game';
import { tilesAround } from './hex';
import { BUILDINGS } from './rules/buildings';
import { Feature, isWater, Relief, Terrain } from './rules/terrain';

/** Chance per point of pollution and turn that a tile becomes polluted. */
export const POLLUTION_CHANCE = 0.04;
/** From this city size on the population pollutes too (+1 per 8 citizens above it, rounded up). */
export const POLLUTION_SIZE = 12;

/** A city's pollution per turn (≥ 0). */
export function cityPollution(c: City): number {
  let p = c.buildings.reduce((s, b) => s + (BUILDINGS[b].pollution ?? 0), 0);
  if (c.size > POLLUTION_SIZE) p += Math.ceil((c.size - POLLUTION_SIZE) / 8);
  return Math.max(0, p);
}

/** Number of polluted tiles in the world. */
export function pollutedTiles(state: GameState): number {
  let n = 0;
  for (let i = 0; i < state.map.pollution.length; i++) n += state.map.pollution[i];
  return n;
}

const pollutable = (state: GameState, t: number) =>
  !isWater(state.map.terrain[t]) && state.map.relief[t] !== Relief.Mountain && state.map.feature[t] !== Feature.Ice && !state.map.pollution[t];

export function environmentTurn(state: GameState, events: TurnEvent[]): void {
  for (const c of state.cities) {
    const p = cityPollution(c);
    if (p <= 0 || state.rng.next() >= p * POLLUTION_CHANCE) continue;
    const candidates = tilesAround(state.map, c.tile, 3).filter((t) => state.tileOwner[t] === c.owner && pollutable(state, t));
    if (!candidates.length) continue;
    // Worked tiles first – that's where it hurts.
    const worked = candidates.filter((t) => c.worked.includes(t));
    const pool = worked.length ? worked : candidates;
    const t = pool[Math.floor(state.rng.next() * pool.length)];
    state.map.pollution[t] = 1;
    events.push({ player: c.owner, text: `Pollution near ${c.name} – workers can clean up the tile`, tile: t });
  }
  // Climate change
  const g = pollutedTiles(state);
  if (g > 0 && state.rng.next() < Math.min(0.5, g / 200)) {
    const n = state.map.terrain.length;
    for (let tries = 0; tries < 20; tries++) {
      const t = Math.floor(state.rng.next() * n);
      const ter = state.map.terrain[t];
      if (ter !== Terrain.Grassland && ter !== Terrain.Plains) continue;
      if (state.map.relief[t] === Relief.Mountain) continue;
      state.map.terrain[t] = ter === Terrain.Grassland ? Terrain.Plains : Terrain.Desert;
      for (const p of state.players) {
        if (p.explored[t]) events.push({ player: p.id, text: `Climate change: a tile degrades (${g} polluted tiles worldwide)`, tile: t });
      }
      break;
    }
  }
}
