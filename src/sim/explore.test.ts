import { describe, expect, it } from 'vitest';
import { textOf } from '../i18n/testing';
import { addUnit, applyCommand, CommandError, createGame, endTurn, type GameState, HUMAN, Orders, refreshVision } from './game';
import { tileDistance } from './hex';
import { generateWorld } from './mapgen';
import { isWater } from './rules/terrain';
import { UnitTypeId } from './rules/units';
import { islands, T } from './testWorld';
import { relation } from './diplomacy';
import { frontierTiles } from './explore';
import { createMap } from './map';
import { stepCost } from './path';
import { Feature, Terrain } from './rules/terrain';

/** Test world in which the human only knows the surroundings of their scout. */
function fogged(): GameState {
  const s = islands();
  s.players[HUMAN].explored.fill(0);
  refreshVision(s, HUMAN);
  return s;
}

const scoutOf = (s: GameState) => s.units.find((u) => u.owner === HUMAN && u.type === UnitTypeId.Scout)!;
const landTiles = (s: GameState) => [...s.map.terrain.keys()].filter((t) => !isWater(s.map.terrain[t]));

describe('explore', () => {
  it('moves into the unknown on its own until the reachable landmass is known', () => {
    const s = fogged();
    const scout = scoutOf(s);
    const p = s.players[HUMAN];
    const before = p.explored.reduce((a, b) => a + b, 0);
    const r = applyCommand(s, HUMAN, { type: 'explore', unit: scout.id });
    expect(scout.orders).toBe(Orders.Explore);
    expect(r.moves.length).toBe(1);
    expect(p.explored.reduce((a, b) => a + b, 0)).toBeGreaterThan(before);

    const texts: string[] = [];
    for (let k = 0; k < 30 && scout.orders === Orders.Explore; k++) {
      texts.push(...endTurn(s).events.filter((e) => e.player === HUMAN).map((e) => textOf(e, s, HUMAN)));
    }
    expect(scout.orders).toBe(Orders.None);
    expect(texts.some((t) => t.includes('nothing left to explore'))).toBe(true);
    // Large island (columns 9–14) fully known; the small island is not reachable by land.
    const big = landTiles(s).filter((t) => t % 16 >= 9);
    expect(big.every((t) => p.explored[t] === 1)).toBe(true);
  });

  it('the order is rejected when nothing unknown is within reach', () => {
    const s = islands(); // everything explored
    expect(() => applyCommand(s, HUMAN, { type: 'explore', unit: scoutOf(s).id })).toThrow(CommandError);
    expect(scoutOf(s).orders).toBe(Orders.None);
  });

  it('stops when a raider comes into sight', () => {
    const s = fogged();
    const scout = scoutOf(s);
    applyCommand(s, HUMAN, { type: 'explore', unit: scout.id });
    expect(scout.orders).toBe(Orders.Explore);
    // Place a raider right next to the scout.
    const near = landTiles(s).find((t) => tileDistance(s.map, t, scout.tile) === 1)!;
    addUnit(s, s.barbarian, UnitTypeId.Warrior, near);
    refreshVision(s, HUMAN);
    const tile = scout.tile;
    const { events } = endTurn(s);
    expect(s.units.includes(scout)).toBe(true);
    expect(scout.orders).toBe(Orders.None);
    expect(scout.tile).toBe(tile);
    expect(events.some((e) => e.player === HUMAN && textOf(e, s, HUMAN).includes('Exploration interrupted'))).toBe(true);
    expect(scout.exploreSeen).toBeUndefined();
  });

  it('stops as soon as a unit of another civilization enters the field of view – even mid-move', () => {
    // Peaceful unit of player 1 three tiles away (outside sight 2) – depending on the layout the scout walks into view.
    let stoppedMidMove = 0;
    for (const t of landTiles(islands()).filter((x) => tileDistance(islands().map, x, T(14, 9)) === 3)) {
      const s = fogged();
      const scout = scoutOf(s);
      const other = addUnit(s, 1, UnitTypeId.Warrior, t);
      const r = applyCommand(s, HUMAN, { type: 'explore', unit: scout.id });
      const sees = tileDistance(s.map, scout.tile, other.tile) <= 2;
      if (!sees) continue;
      expect(scout.orders).toBe(Orders.None);
      expect(r.events?.some((e) => textOf(e, s, HUMAN).includes('Warrior') && textOf(e, s, HUMAN).includes('in sight'))).toBe(true);
      if (scout.moves > 0) stoppedMidMove++;
    }
    expect(stoppedMidMove).toBeGreaterThan(0);
  });

  it('units already visible when the order is given do not stop it', () => {
    const s = fogged();
    const scout = scoutOf(s);
    const near = landTiles(s).find((t) => tileDistance(s.map, t, scout.tile) === 2)!;
    const other = addUnit(s, 1, UnitTypeId.Warrior, near);
    other.orders = Orders.Fortify;
    applyCommand(s, HUMAN, { type: 'explore', unit: scout.id });
    expect(scout.orders).toBe(Orders.Explore);
    expect(scout.exploreSeen).toContain(other.id);
  });

  it('waking up ends exploring; aircraft cannot explore', () => {
    const s = fogged();
    const scout = scoutOf(s);
    applyCommand(s, HUMAN, { type: 'explore', unit: scout.id });
    applyCommand(s, HUMAN, { type: 'wake', unit: scout.id });
    expect(scout.orders).toBe(Orders.None);
    const tile = scout.tile;
    endTurn(s);
    expect(scout.tile).toBe(tile);

    const plane = addUnit(s, HUMAN, UnitTypeId.Fighter, T(12, 5));
    expect(() => applyCommand(s, HUMAN, { type: 'explore', unit: plane.id })).toThrow(CommandError);
  });

  it('several explorers choose different targets instead of moving in a pack', () => {
    const opts = { width: 64, height: 40, seed: 77, players: 2 };
    const s = createGame(generateWorld(opts), opts);
    const home = s.units.find((u) => u.owner === HUMAN)!.tile;
    const a = addUnit(s, HUMAN, UnitTypeId.Warrior, home);
    const b = addUnit(s, HUMAN, UnitTypeId.Spearman, home);
    s.units = s.units.filter((u) => u.owner !== HUMAN || u === a || u === b || u.type === UnitTypeId.Settler);
    refreshVision(s, HUMAN);
    applyCommand(s, HUMAN, { type: 'explore', unit: a.id });
    applyCommand(s, HUMAN, { type: 'explore', unit: b.id });
    let together = 0;
    for (let k = 0; k < 6 && a.orders === Orders.Explore && b.orders === Orders.Explore; k++) {
      endTurn(s);
      if (tileDistance(s.map, a.tile, b.tile) <= 1) together++;
    }
    expect(together).toBeLessThanOrEqual(1);
  });

  it('is deterministic', () => {
    const run = () => {
      const s = fogged();
      applyCommand(s, HUMAN, { type: 'explore', unit: scoutOf(s).id });
      const trail: number[] = [];
      for (let k = 0; k < 8; k++) {
        endTurn(s);
        trail.push(scoutOf(s).tile);
      }
      return trail;
    };
    expect(run()).toEqual(run());
  });

  it('chooses the unknown nearest by move cost (forest counts double)', () => {
    // Strip 12×3: columns 0 and 11 unknown, start in column 5 (middle row).
    const m = createMap(12, 3, 1, false);
    m.terrain.fill(Terrain.Grassland);
    const explored = new Uint8Array(36).fill(1);
    for (let r = 0; r < 3; r++) {
      explored[r * 12] = 0;
      explored[r * 12 + 11] = 0;
    }
    const start = 12 + 5;
    const col = (t: number) => t % 12;
    // By tile count the west is closer (4 steps vs. 5) …
    expect(col(frontierTiles(m, explored, start, () => true, 4)[0])).toBe(1);
    // … with forest in the west the east is reached faster.
    for (let r = 0; r < 3; r++) for (let c = 1; c <= 4; c++) m.feature[r * 12 + c] = Feature.Forest;
    const cost = (a: number, b: number) => stepCost(m, a, b, 4);
    expect(col(frontierTiles(m, explored, start, () => true, 4, cost)[0])).toBe(10);
  });

  it('replans as soon as the unknown at the target has already been revealed', () => {
    const s = fogged();
    const scout = scoutOf(s);
    const land = landTiles(s);
    // Target two tiles away, path via a neighbor tile – the area around the target is already known (stale target).
    const mid = land.find((t) => tileDistance(s.map, t, scout.tile) === 1)!;
    const target = land.find((t) => tileDistance(s.map, t, mid) === 1 && tileDistance(s.map, t, scout.tile) === 2)!;
    for (let t = 0; t < s.map.terrain.length; t++) if (tileDistance(s.map, t, target) <= 2) s.players[HUMAN].explored[t] = 1;
    scout.orders = Orders.Explore;
    scout.path = [mid, target];
    endTurn(s);
    // After the first step the target is recognized as stale: the scout walks elsewhere.
    expect(scout.path?.[scout.path.length - 1]).not.toBe(target);
    expect(scout.tile).not.toBe(target);
  });
});

describe('explore: only reachable unknowns count', () => {
  it('a land unit ignores unknown water, a ship ignores unknown land', () => {
    const s = islands();
    const p = s.players[HUMAN];
    // Only water is unknown → nothing for the scout to explore.
    for (let t = 0; t < p.explored.length; t++) p.explored[t] = isWater(s.map.terrain[t]) && t % 16 !== 15 && t % 16 !== 8 ? 0 : 1;
    expect(() => applyCommand(s, HUMAN, { type: 'explore', unit: scoutOf(s).id })).toThrow(CommandError);
    // Only land is unknown → nothing for a ship to explore.
    const ship = addUnit(s, HUMAN, UnitTypeId.Galley, T(15, 5));
    for (let t = 0; t < p.explored.length; t++) p.explored[t] = isWater(s.map.terrain[t]) ? 1 : 0;
    p.explored[T(15, 5)] = 1;
    expect(() => applyCommand(s, HUMAN, { type: 'explore', unit: ship.id })).toThrow(CommandError);
  });

  it('hostile territory is not a target', () => {
    const s = fogged();
    const scout = scoutOf(s);
    // Everything south of row 6 on the large island belongs to a war enemy.
    for (let t = 0; t < s.tileOwner.length; t++) if (Math.floor(t / 16) <= 6) s.tileOwner[t] = 1;
    s.tileOwner[scout.tile] = -1;
    const r = relation(s, HUMAN, 1);
    r.met = true;
    r.war = true;
    applyCommand(s, HUMAN, { type: 'explore', unit: scout.id });
    for (let k = 0; k < 20 && scout.orders === Orders.Explore; k++) {
      endTurn(s);
      expect(s.tileOwner[scout.tile]).not.toBe(1);
    }
    expect(scout.orders).toBe(Orders.None);
  });
});
