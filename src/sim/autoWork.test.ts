import { describe, expect, it } from 'vitest';
import { textOf } from '../i18n/testing';
import { chooseWorkerTask, desiredRoads } from './autoWork';
import { assignTiles } from './city';
import { addUnit, applyCommand, endTurn, type GameState, HUMAN, Orders, refreshVision } from './game';
import { tileDistance, tilesAround } from './hex';
import { Improvement } from './rules/improvements';
import { RESOURCES } from './rules/resources';
import { TechId } from './rules/techs';
import { Feature } from './rules/terrain';
import { UnitTypeId } from './rules/units';
import { fromSaveData, toSaveData } from './save';
import { islands, T } from './testWorld';

/** Test world with a human city in the middle of the large island (grassland), Agriculture known. */
function withCity(): { s: GameState; city: number } {
  const s = islands();
  const settler = s.units.find((u) => u.owner === HUMAN && u.type === UnitTypeId.Settler)!;
  settler.tile = T(12, 5);
  refreshVision(s, HUMAN);
  const city = applyCommand(s, HUMAN, { type: 'found', unit: settler.id }).foundedCity!;
  s.players[HUMAN].techs[TechId.Agriculture] = 1;
  return { s, city };
}

const cityOf = (s: GameState, id: number) => s.cities.find((c) => c.id === id)!;

describe('automated workers', () => {
  it('builds a farm on a worked tile and then keeps working on its own', () => {
    const { s, city } = withCity();
    const c = cityOf(s, city);
    const w = addUnit(s, HUMAN, UnitTypeId.Worker, c.tile);
    applyCommand(s, HUMAN, { type: 'automate', unit: w.id });
    expect(w.auto).toBe(true);
    expect(w.orders).not.toBe(Orders.None); // needs no order
    for (let k = 0; k < 12; k++) endTurn(s);
    expect(w.auto).toBe(true);
    const farms = tilesAround(s.map, c.tile, 2).filter((t) => s.map.improvement[t] === Improvement.Farm);
    expect(farms.length).toBeGreaterThanOrEqual(2);
    expect(c.worked.some((t) => farms.includes(t))).toBe(true);
  });

  it('clears jungle for a farm, leaves forest standing without hunger and never clears resource tiles', () => {
    const setupWith = (feature: number) => {
      const { s, city } = withCity();
      const c = cityOf(s, city);
      s.players[HUMAN].techs[TechId.BronzeWorking] = 1;
      for (const t of tilesAround(s.map, c.tile, 3)) if (t !== c.tile) s.map.feature[t] = feature;
      s.map.improvement[c.tile] = Improvement.Farm; // city tile already improved
      c.size = 3;
      c.locked = [];
      assignTiles(s, c);
      return { s, w: addUnit(s, HUMAN, UnitTypeId.Worker, c.tile) };
    };
    // Jungle (1/0/0) → cleared with a farm (3/0/0) always pays off.
    const j = setupWith(Feature.Jungle);
    const task = chooseWorkerTask(j.s, j.w, desiredRoads(j.s, HUMAN));
    expect(task?.job).toBe('clear');
    // Resource on the tile → no clearing there.
    j.s.map.resource[task!.tile] = 1;
    const again = chooseWorkerTask(j.s, j.w, desiredRoads(j.s, HUMAN));
    expect(again && again.tile === task!.tile && again.job === 'clear').toBeFalsy();
    // Forest on grassland (2/1/0) without hunger: clearing costs production – stays.
    const f = setupWith(Feature.Forest);
    expect(chooseWorkerTask(f.s, f.w, desiredRoads(f.s, HUMAN))?.job).not.toBe('clear');
  });

  it('several automated workers split the tiles among themselves', () => {
    const { s, city } = withCity();
    const c = cityOf(s, city);
    c.size = 3;
    const a = addUnit(s, HUMAN, UnitTypeId.Worker, c.tile);
    const b = addUnit(s, HUMAN, UnitTypeId.Worker, c.tile);
    applyCommand(s, HUMAN, { type: 'automate', unit: a.id });
    applyCommand(s, HUMAN, { type: 'automate', unit: b.id });
    const target = (u: typeof a) => (u.orders === Orders.Work ? u.tile : u.aiTarget);
    expect(target(a)).toBeDefined();
    expect(target(b)).toBeDefined();
    expect(target(a)).not.toBe(target(b));
  });

  it('any other order ends automation; enemies nearby stop the worker', () => {
    const { s, city } = withCity();
    const c = cityOf(s, city);
    const w = addUnit(s, HUMAN, UnitTypeId.Worker, c.tile);
    applyCommand(s, HUMAN, { type: 'automate', unit: w.id });
    applyCommand(s, HUMAN, { type: 'wake', unit: w.id });
    expect(w.auto).toBe(false);
    expect(w.orders).toBe(Orders.None);

    const near = tilesAround(s.map, w.tile, 2).find((t) => t !== w.tile && tileDistance(s.map, t, w.tile) === 2 &&
      s.map.terrain[t] === s.map.terrain[c.tile])!;
    addUnit(s, s.barbarian, UnitTypeId.Warrior, near);
    refreshVision(s, HUMAN);
    const r = applyCommand(s, HUMAN, { type: 'automate', unit: w.id });
    expect(w.auto).toBe(false);
    expect(w.orders).toBe(Orders.None);
    expect(r.events?.some((e) => textOf(e, s, e.player).includes('Automation interrupted'))).toBe(true);
  });

  it('repeatedly enabling automation with a raider right next to it: no hang, worker stays controllable', () => {
    const { s, city } = withCity();
    const c = cityOf(s, city);
    // Worker on a free tile next to the city, raider right next to it
    const field = tilesAround(s.map, c.tile, 1).find((t) => t !== c.tile && s.map.terrain[t] === s.map.terrain[c.tile])!;
    const w = addUnit(s, HUMAN, UnitTypeId.Worker, field);
    const near = tilesAround(s.map, field, 1).find((t) => t !== field && t !== c.tile && s.map.terrain[t] === s.map.terrain[c.tile])!;
    addUnit(s, s.barbarian, UnitTypeId.Warrior, near);
    refreshVision(s, HUMAN);
    for (let k = 0; k < 5; k++) {
      if (!s.units.includes(w)) break; // captured or driven off – that's fine too
      const r = applyCommand(s, HUMAN, { type: 'automate', unit: w.id });
      expect(r).toBeDefined();
      expect(w.auto).toBe(false); // danger nearby: automation stays off
      endTurn(s);
    }
  });

  it('automation mode survives saving and loading', () => {
    const { s, city } = withCity();
    const w = addUnit(s, HUMAN, UnitTypeId.Worker, cityOf(s, city).tile);
    applyCommand(s, HUMAN, { type: 'automate', unit: w.id });
    const loaded = fromSaveData(toSaveData(s));
    expect(loaded.units.find((u) => u.id === w.id)!.auto).toBe(true);
  });

  it('only workers can work automatically', () => {
    const { s, city } = withCity();
    const warrior = addUnit(s, HUMAN, UnitTypeId.Warrior, cityOf(s, city).tile);
    expect(() => applyCommand(s, HUMAN, { type: 'automate', unit: warrior.id })).toThrow();
  });
});

describe('automated workers: priorities and teamwork', () => {
  /** Capital in the middle of the large island, a big and a small city at the same distance (no roads yet). */
  function empire() {
    const s = islands();
    const found = (tile: number) => {
      const settler = addUnit(s, HUMAN, UnitTypeId.Settler, tile);
      refreshVision(s, HUMAN);
      return cityOf(s, applyCommand(s, HUMAN, { type: 'found', unit: settler.id }).foundedCity!);
    };
    const capital = found(T(11, 4));
    const north = found(T(11, 0));
    const south = found(T(11, 8));
    for (const t of [TechId.Agriculture, TechId.Wheel, TechId.AnimalHusbandry]) s.players[HUMAN].techs[t] = 1;
    return { s, capital, north, south };
  }

  it('connects the bigger city first', () => {
    const { s, capital, north, south } = empire();
    south.size = 8;
    north.size = 1;
    const plan = desiredRoads(s, HUMAN);
    expect(plan.priority.get(south.id)!).toBeGreaterThan(plan.priority.get(north.id)!);
    const w = addUnit(s, HUMAN, UnitTypeId.Worker, capital.tile);
    const task = chooseWorkerTask(s, w, plan)!;
    expect(task.job).toBe('road');
    expect(plan.project.get(task.tile)).toBe(south.id);
  });

  it('a river link is no road: cities on a river still get their road', () => {
    const { s, capital, north, south } = empire();
    s.map.river.fill(0x3f); // rivers everywhere: the trade network already links all cities
    const plan = desiredRoads(s, HUMAN);
    expect(plan.priority.has(north.id)).toBe(true);
    expect(plan.priority.has(south.id)).toBe(true);
    const w = addUnit(s, HUMAN, UnitTypeId.Worker, capital.tile);
    expect(chooseWorkerTask(s, w, plan)?.job).toBe('road');
  });

  it('a strategic resource counts like a big city', () => {
    const { s, north, south } = empire();
    north.size = 2;
    south.size = 2;
    const horses = RESOURCES.findIndex((r) => r?.key === 'horses');
    const t = tilesAround(s.map, north.tile, 1).find((x) => x !== north.tile && s.tileCity[x] === north.id)!;
    s.map.resource[t] = horses;
    const plan = desiredRoads(s, HUMAN);
    expect(plan.priority.get(north.id)!).toBeGreaterThan(plan.priority.get(south.id)!);
  });

  it('taps a strategic resource before ordinary improvements', () => {
    const { s, capital } = empire();
    const horses = RESOURCES.findIndex((r) => r?.key === 'horses');
    // An unworked own tile next to the capital (counts less than worked tiles for ordinary improvements).
    const t = tilesAround(s.map, capital.tile, 1).find((x) => x !== capital.tile && s.tileOwner[x] === HUMAN && !capital.worked.includes(x))!;
    s.map.resource[t] = horses;
    const w = addUnit(s, HUMAN, UnitTypeId.Worker, capital.tile);
    // Without road projects (all cities connected), the horses come first.
    const none = { tiles: new Set<number>(), project: new Map<number, number>(), priority: new Map<number, number>() };
    const task = chooseWorkerTask(s, w, none)!;
    expect(task.tile).toBe(t);
    expect(task.job).toBe('pasture');
  });

  it('a road project taken by one worker is not given to a second one', () => {
    const { s, capital, north, south } = empire();
    south.size = 8;
    north.size = 1;
    const a = addUnit(s, HUMAN, UnitTypeId.Worker, capital.tile);
    const b = addUnit(s, HUMAN, UnitTypeId.Worker, capital.tile);
    applyCommand(s, HUMAN, { type: 'automate', unit: a.id });
    applyCommand(s, HUMAN, { type: 'automate', unit: b.id });
    const plan = desiredRoads(s, HUMAN);
    const projectOf = (u: typeof a) => plan.project.get(u.orders === Orders.Work ? u.tile : u.aiTarget ?? -1);
    expect(projectOf(a)).toBe(south.id);
    expect(projectOf(b)).not.toBe(south.id);
  });
});
