import { describe, expect, it } from 'vitest';
import { textOf } from '../i18n/testing';
import type { Msg } from '../i18n/types';
import { availableItems, cityRadius, cityReport, foodToGrow, lockedUnits, workableTiles } from './city';
import { Improvement } from './rules/improvements';
import { RESOURCES } from './rules/resources';
import { TechId } from './rules/techs';
import { applyCommand, CommandError, createGame, endTurn, type GameState, HUMAN } from './game';
import { tileDistance, tilesAround } from './hex';
import { generateWorld } from './mapgen';
import { BuildingId } from './rules/buildings';
import { UnitTypeId } from './rules/units';
import { fromSaveData, toSaveData } from './save';

const opts = { width: 64, height: 40, seed: 321, players: 4, script: 'continents' as const };

function gameWithCity(): { s: GameState; cityId: number } {
  const s = createGame(generateWorld(opts), opts);
  const settler = s.units.find((u) => u.owner === HUMAN && u.type === UnitTypeId.Settler)!;
  const res = applyCommand(s, HUMAN, { type: 'found', unit: settler.id });
  return { s, cityId: res.foundedCity! };
}

const city = (s: GameState, id: number) => s.cities.find((c) => c.id === id)!;

describe('city founding', () => {
  it('consumes the settler, the first city gets the palace and radius-1 territory', () => {
    const { s, cityId } = gameWithCity();
    const c = city(s, cityId);
    expect(s.units.some((u) => u.owner === HUMAN && u.type === UnitTypeId.Settler)).toBe(false);
    expect(c.buildings).toContain(BuildingId.Palace);
    expect(c.size).toBe(1);
    expect(cityRadius(c)).toBe(1);
    for (const t of tilesAround(s.map, c.tile, 1)) expect(s.tileOwner[t]).toBe(HUMAN);
    expect(c.worked).toHaveLength(1);
    expect(s.players[HUMAN].visible[c.tile]).toBe(1);
  });

  it('forbids cities too close together', () => {
    const { s, cityId } = gameWithCity();
    const c = city(s, cityId);
    const warrior = s.units.find((u) => u.owner === HUMAN && u.type === UnitTypeId.Warrior)!;
    // A second settler right next to the city
    s.units.push({ ...warrior, id: 999, type: UnitTypeId.Settler, tile: tilesAround(s.map, c.tile, 1).find((t) => t !== c.tile)! });
    expect(() => applyCommand(s, HUMAN, { type: 'found', unit: 999 })).toThrow(CommandError);
  });
});

describe('city development', () => {
  it('grows through food surplus', () => {
    const { s, cityId } = gameWithCity();
    const c = city(s, cityId);
    const rep = cityReport(s, c);
    expect(rep.surplus).toBeGreaterThan(0);
    const turns = Math.ceil(foodToGrow(1) / rep.surplus);
    for (let k = 0; k < turns; k++) endTurn(s);
    expect(c.size).toBe(2);
    expect(c.worked).toHaveLength(2);
  });

  it('builds units and buildings from the build queue', () => {
    const { s, cityId } = gameWithCity();
    const c = city(s, cityId);
    applyCommand(s, HUMAN, { type: 'build', city: c.id, item: { kind: 'unit', id: UnitTypeId.Warrior }, append: false });
    applyCommand(s, HUMAN, { type: 'build', city: c.id, item: { kind: 'building', id: BuildingId.Monument }, append: true });
    const warriors = () => s.units.filter((u) => u.owner === HUMAN && u.type === UnitTypeId.Warrior && u.tile === c.tile).length;
    const before = warriors();
    for (let k = 0; k < 40 && !c.buildings.includes(BuildingId.Monument); k++) endTurn(s);
    expect(warriors()).toBe(before + 1);
    expect(c.buildings).toContain(BuildingId.Monument);
    expect(c.queue).toHaveLength(0);
  });

  it('settler requires size 2 and costs a citizen', () => {
    const { s, cityId } = gameWithCity();
    const c = city(s, cityId);
    applyCommand(s, HUMAN, { type: 'build', city: c.id, item: { kind: 'unit', id: UnitTypeId.Settler }, append: false });
    c.prodStored = 100; // production is done, but the city has size 1
    endTurn(s);
    expect(c.queue).toHaveLength(1);
    c.size = 3;
    endTurn(s);
    expect(c.queue).toHaveLength(0);
    expect(c.size).toBe(2);
    expect(s.units.filter((u) => u.owner === HUMAN && u.type === UnitTypeId.Settler)).toHaveLength(1);
  });

  it('borders grow with culture to radius 2', () => {
    const { s, cityId } = gameWithCity();
    const c = city(s, cityId);
    for (let k = 0; k < 10; k++) endTurn(s);
    expect(c.culture).toBeGreaterThanOrEqual(15);
    expect(cityRadius(c)).toBe(2);
    const owned = tilesAround(s.map, c.tile, 2).filter((t) => s.tileOwner[t] === HUMAN);
    expect(owned.length).toBeGreaterThan(7);
    expect(workableTiles(s, c).every((t) => tileDistance(s.map, c.tile, t) <= 2)).toBe(true);
  });

  it('locked tiles stay worked', () => {
    const { s, cityId } = gameWithCity();
    const c = city(s, cityId);
    const other = workableTiles(s, c).find((t) => !c.worked.includes(t))!;
    applyCommand(s, HUMAN, { type: 'toggleTile', city: c.id, tile: other });
    expect(c.worked).toEqual([other]);
    endTurn(s);
    expect(c.worked).toContain(other);
  });

  it('unhappiness lowers production, unrest stops it', () => {
    const { s, cityId } = gameWithCity();
    const c = city(s, cityId);
    const limit = cityReport(s, c).moodLimit;
    c.size = limit + 1;
    const rep = cityReport(s, c);
    expect(rep.unhappy).toBe(1);
    expect(rep.efficiency).toBeCloseTo(0.9);
    c.size = limit * 2;
    expect(cityReport(s, c).unrest).toBe(true);
    expect(cityReport(s, c).yields.prod).toBe(0);
  });

  it('trade is split into research and gold by the tax rate', () => {
    const { s } = gameWithCity();
    applyCommand(s, HUMAN, { type: 'setRate', rate: 100 });
    endTurn(s);
    expect(s.players[HUMAN].research).toBeGreaterThan(0);
    const g = s.players[HUMAN].gold;
    applyCommand(s, HUMAN, { type: 'setRate', rate: 0 });
    endTurn(s);
    expect(s.players[HUMAN].gold).toBeGreaterThan(g);
  });
});

describe('saving with cities', () => {
  it('round trip keeps cities and tile ownership', () => {
    const { s } = gameWithCity();
    for (let k = 0; k < 3; k++) endTurn(s);
    const loaded = fromSaveData(structuredClone(toSaveData(s)));
    expect(loaded.cities).toEqual(s.cities);
    expect(loaded.tileOwner).toEqual(s.tileOwner);
    expect(loaded.players[0].gold).toBe(s.players[0].gold);
  });

  it('migrates version 1 save games', () => {
    const { s } = gameWithCity();
    const v2 = structuredClone(toSaveData(s));
    const v1 = { ...v2, version: 1, cities: undefined, nextCityId: undefined,
      players: v2.players.map(({ gold: _g, research: _r, rate: _t, ...p }) => p) } as unknown as typeof v2;
    const loaded = fromSaveData(v1);
    expect(loaded.cities).toEqual([]);
    expect(loaded.players[0].rate).toBe(60);
  });
});

describe('build queue: missing resources', () => {
  it('shows spearmen without copper greyed out with a matching hint', () => {
    const { s, cityId } = gameWithCity();
    const c = city(s, cityId);
    const copper = RESOURCES.findIndex((r) => r?.key === 'copper');
    const p = s.players[HUMAN];
    p.techs[TechId.BronzeWorking] = 1;
    for (let i = 0; i < s.map.resource.length; i++) if (s.map.resource[i] === copper) s.map.resource[i] = 0;
    const spear = (l: { id: number; reason: Msg }[]) => l.find((x) => x.id === UnitTypeId.Spearman);
    const reason = () => textOf(spear(lockedUnits(s, c))!.reason, s, HUMAN);
    expect(reason()).toContain('no deposit');

    const t = tilesAround(s.map, c.tile, 1).find((x) => x !== c.tile && s.tileOwner[x] === HUMAN)!;
    s.map.resource[t] = copper;
    expect(reason()).toContain('build a Mine on the deposit (research Mining first)');

    p.techs[TechId.Mining] = 1;
    s.map.improvement[t] = Improvement.Mine;
    expect(spear(lockedUnits(s, c))).toBeUndefined();
    expect(availableItems(s, c).some((i) => i.kind === 'unit' && i.id === UnitTypeId.Spearman)).toBe(true);
  });
});
