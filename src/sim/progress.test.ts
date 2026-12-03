import { describe, expect, it } from 'vitest';
import { availableItems, cityReport, playerContext, tradeNetwork } from './city';
import { addUnit, applyCommand, CommandError, createGame, currentResearch, endTurn, type GameState, HUMAN, Orders } from './game';
import { neighborOf, tilesAround } from './hex';
import { tileYields } from './map';
import { generateWorld } from './mapgen';
import { sailable } from './naval';
import { findPath, landCost } from './path';
import { RESOURCES } from './rules/resources';
import { BuildingId } from './rules/buildings';
import { Improvement } from './rules/improvements';
import { canResearch, nextStepTowards, TECHS, TechId, techCost } from './rules/techs';
import { Feature, Relief, Terrain } from './rules/terrain';
import { MOVE_SCALE, UnitTypeId } from './rules/units';
import { fromSaveData, toSaveData } from './save';

const opts = { width: 64, height: 40, seed: 321, players: 4, script: 'continents' as const };

function setup(): { s: GameState; cityId: number } {
  const s = createGame(generateWorld(opts), opts);
  const settler = s.units.find((u) => u.owner === HUMAN && u.type === UnitTypeId.Settler)!;
  const cityId = applyCommand(s, HUMAN, { type: 'found', unit: settler.id }).foundedCity!;
  return { s, cityId };
}

function addWorker(s: GameState, tile: number) {
  return addUnit(s, HUMAN, UnitTypeId.Worker, tile);
}

describe('technology tree', () => {
  it('is a valid tree: prerequisites exist and lie in earlier tiers', () => {
    // TechId and the table match (new technologies are appended).
    expect(TECHS).toHaveLength(Object.keys(TechId).length);
    TECHS.forEach((t) => {
      for (const p of t.prereqs) expect(TECHS[p].tier).toBeLessThan(t.tier);
    });
  });

  it('nextStepTowards picks a researchable prerequisite', () => {
    const known = new Uint8Array(TECHS.length);
    const step = nextStepTowards(known, TechId.Currency);
    expect(canResearch(known, step)).toBe(true);
    expect([TechId.Agriculture]).toContain(step);
  });

  it('research advances to the goal through intermediate steps', () => {
    const { s } = setup();
    const p = s.players[HUMAN];
    applyCommand(s, HUMAN, { type: 'research', tech: TechId.Writing });
    expect(currentResearch(s, HUMAN)).toBe(TechId.Agriculture);
    p.research = techCost(TechId.Agriculture) + techCost(TechId.Pottery) + techCost(TechId.Writing);
    endTurn(s);
    expect(p.techs[TechId.Agriculture]).toBe(1);
    expect(p.techs[TechId.Pottery]).toBe(1);
    expect(p.techs[TechId.Writing]).toBe(1);
    expect(p.goal).toBe(-1);
  });

  it('buildings appear only with their technology', () => {
    const { s, cityId } = setup();
    const c = s.cities.find((x) => x.id === cityId)!;
    const has = (id: number) => availableItems(s, c).some((i) => i.kind === 'building' && i.id === id);
    expect(has(BuildingId.Library)).toBe(false);
    s.players[HUMAN].techs[TechId.Writing] = 1;
    expect(has(BuildingId.Library)).toBe(true);
    expect(has(BuildingId.University)).toBe(false); // also requires the library
  });
});

describe('workers', () => {
  it('roads require The Wheel and make movement cheaper', () => {
    const { s, cityId } = setup();
    const c = s.cities.find((x) => x.id === cityId)!;
    const next = tilesAround(s.map, c.tile, 1).find((t) => t !== c.tile && s.map.terrain[t] !== Terrain.Coast &&
      s.map.relief[t] !== Relief.Mountain && s.map.terrain[t] !== Terrain.Ocean && s.map.terrain[t] !== Terrain.Lake)!;
    const w = addWorker(s, next);
    expect(() => applyCommand(s, HUMAN, { type: 'work', unit: w.id, job: 'road' })).toThrow(CommandError);
    s.players[HUMAN].techs[TechId.Wheel] = 1;
    applyCommand(s, HUMAN, { type: 'work', unit: w.id, job: 'road' });
    endTurn(s);
    endTurn(s);
    expect(s.map.road[next]).toBe(1);
    expect(w.orders).toBe(Orders.None);
    const cost = landCost(s.map, () => true, () => false);
    expect(cost(c.tile, next)).toBe(MOVE_SCALE / 3);
    const res = findPath({ map: s.map, from: c.tile, to: next, maxMoves: MOVE_SCALE, movesLeft: MOVE_SCALE, cost })!;
    expect(res.turns).toEqual([0]);
  });

  it('a farm increases food, resources need their improvement', () => {
    const { s } = setup();
    const m = s.map;
    const t = s.cities[0].tile;
    const flat = tilesAround(m, t, 1).find((i) => i !== t && m.relief[i] === Relief.Flat &&
      (m.terrain[i] === Terrain.Grassland || m.terrain[i] === Terrain.Plains) && m.feature[i] === Feature.None);
    if (flat === undefined) return; // start position without a suitable tile – other tests cover the rules
    const before = tileYields(m, flat).food;
    m.improvement[flat] = Improvement.Farm;
    expect(tileYields(m, flat).food).toBe(before + 1);
    // Wheat on the tile only works with a farm
    m.resource[flat] = 1;
    expect(tileYields(m, flat).food).toBe(before + 2);
    m.improvement[flat] = 0;
    expect(tileYields(m, flat).food).toBe(before);
  });

  it('work boats build fishing boats on water resources (from Fishing); land workers cannot', () => {
    const { s, cityId } = setup();
    const m = s.map;
    const c = s.cities.find((x) => x.id === cityId)!;
    const t = neighborOf(m, c.tile, 0);
    m.terrain[t] = Terrain.Coast;
    m.relief[t] = Relief.Flat;
    m.feature[t] = Feature.None;
    m.improvement[t] = 0;
    m.resource[t] = RESOURCES.findIndex((r) => r?.key === 'fish');
    expect(s.tileOwner[t]).toBe(HUMAN);
    const knows = () => true;
    const before = tileYields(m, t, knows).food;
    // Fishing alone no longer activates the fish
    s.players[HUMAN].techs[TechId.Fishing] = 1;
    expect(tileYields(m, t, knows).food).toBe(before);
    // Built in the (now coastal) city
    const canBuild = () => availableItems(s, c).some((i) => i.kind === 'unit' && i.id === UnitTypeId.WorkBoat);
    expect(canBuild()).toBe(true);
    const boat = addUnit(s, HUMAN, UnitTypeId.WorkBoat, t);
    expect(() => applyCommand(s, HUMAN, { type: 'work', unit: boat.id, job: 'road' })).toThrow(CommandError);
    const land = addWorker(s, c.tile);
    expect(() => applyCommand(s, HUMAN, { type: 'work', unit: land.id, job: 'fishingboats' })).toThrow(CommandError);
    applyCommand(s, HUMAN, { type: 'work', unit: boat.id, job: 'fishingboats' });
    for (let k = 0; k < 4; k++) endTurn(s);
    expect(m.improvement[t]).toBe(Improvement.FishingBoats);
    expect(tileYields(m, t, knows).food).toBe(before + 2);
    expect(tileYields(m, t, knows).prod).toBeGreaterThanOrEqual(1);
  });

  it('work boats sail inland lakes, other ships do not', () => {
    const { s } = setup();
    const lake = s.map.terrain.findIndex((x) => x === Terrain.Lake);
    const t = lake >= 0 ? lake : 0;
    s.map.terrain[t] = Terrain.Lake;
    expect(sailable(s.map, UnitTypeId.WorkBoat, t, new Set())).toBe(true);
    expect(sailable(s.map, UnitTypeId.Galley, t, new Set())).toBe(false);
  });
});

describe('trade network and wonders', () => {
  it('a road connects a second city to the palace (+2 trade)', () => {
    const { s, cityId } = setup();
    const cap = s.cities.find((x) => x.id === cityId)!;
    // Create a second city artificially at distance 3 along a road chain
    let t = cap.tile;
    const chain: number[] = [];
    for (let k = 0; k < 3; k++) {
      t = neighborOf(s.map, t, 0);
      chain.push(t);
    }
    for (const x of chain) {
      s.map.terrain[x] = Terrain.Grassland;
      s.map.relief[x] = Relief.Flat;
      s.map.feature[x] = Feature.None;
    }
    s.cities.push({ ...structuredClone(cap), id: 99, tile: chain[2], buildings: [], name: 'Test', worked: [], locked: [] });
    const net = () => tradeNetwork(s, HUMAN, () => false).connected;
    s.map.road.fill(0);
    s.map.river.fill(0);
    expect(net().has(99)).toBe(false);
    for (const x of [cap.tile, ...chain]) s.map.road[x] = 1;
    expect(net().has(99)).toBe(true);
    const other = s.cities.find((x) => x.id === 99)!;
    expect(cityReport(s, other, playerContext(s, HUMAN)).connected).toBe(true);
  });

  it('a world wonder exists only once', () => {
    const { s, cityId } = setup();
    const c = s.cities.find((x) => x.id === cityId)!;
    s.players[HUMAN].techs[TechId.Mysticism] = 1;
    const has = () => availableItems(s, c).some((i) => i.kind === 'building' && i.id === BuildingId.EternalFlame);
    expect(has()).toBe(true);
    applyCommand(s, HUMAN, { type: 'build', city: c.id, item: { kind: 'building', id: BuildingId.EternalFlame }, append: false });
    c.prodStored = 500;
    endTurn(s);
    expect(c.buildings).toContain(BuildingId.EternalFlame);
    expect(has()).toBe(false);
  });
});

describe('save format v3', () => {
  it('keeps technologies, roads and jobs; migrates v2', () => {
    const { s } = setup();
    s.players[HUMAN].techs[TechId.Wheel] = 1;
    s.players[HUMAN].goal = TechId.Currency;
    s.map.road[5] = 1;
    s.jobs['5:road'] = 1;
    const loaded = fromSaveData(structuredClone(toSaveData(s)));
    expect(loaded.players[HUMAN].techs[TechId.Wheel]).toBe(1);
    expect(loaded.players[HUMAN].goal).toBe(TechId.Currency);
    expect(loaded.map.road[5]).toBe(1);
    expect(loaded.jobs['5:road']).toBe(1);

    const v3 = structuredClone(toSaveData(s));
    const { improvement: _i, road: _r, ...mapV2 } = v3.map;
    const v2 = { ...v3, version: 2, map: mapV2, jobs: undefined,
      players: v3.players.map(({ techs: _t, goal: _g, ...p }) => p),
      units: v3.units.map((u) => ({ ...u, moves: 6 })) } as unknown as typeof v3;
    const migrated = fromSaveData(v2);
    expect(migrated.players[HUMAN].techs.length).toBe(TECHS.length);
    expect(migrated.units[0].moves).toBe(12);
    expect(migrated.map.road[s.cities[0].tile]).toBe(1);
  });
});
