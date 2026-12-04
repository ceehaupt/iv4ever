import { describe, expect, it } from 'vitest';
import { availableItems, foundCity, playerContext } from './city';
import { applyCommand, CommandError, createGame, endTurn, type GameState, HUMAN } from './game';
import { generateWorld } from './mapgen';
import { BuildingId } from './rules/buildings';
import { PERSONAS } from './rules/leaders';
import { TechId } from './rules/techs';
import { UNIT_TYPES, UnitTypeId, upgradeOf } from './rules/units';
import { AwardId } from './rules/veterancy';
import { bestSuccessor, isOutdated, upgradeCost } from './upgrade';

const opts = { width: 64, height: 40, seed: 321, players: 3, script: 'continents' as const };

/** Human capital with barracks, the warrior standing in it, gunpowder known (musketeers need no resource). */
function setup(): { s: GameState; warrior: GameState['units'][number]; city: ReturnType<typeof foundCity> } {
  const s = createGame(generateWorld(opts), opts);
  const settler = s.units.find((u) => u.owner === HUMAN && u.type === UnitTypeId.Settler)!;
  s.units = s.units.filter((u) => u !== settler);
  const city = foundCity(s, HUMAN, settler.tile);
  const warrior = s.units.find((u) => u.owner === HUMAN && u.type === UnitTypeId.Warrior)!;
  warrior.tile = city.tile;
  city.buildings.push(BuildingId.Barracks);
  s.players[HUMAN].techs[TechId.Gunpowder] = 1;
  s.players[HUMAN].gold = 200;
  return { s, warrior, city };
}

const units = (s: GameState, c: ReturnType<typeof foundCity>) =>
  availableItems(s, c).filter((i) => i.kind === 'unit').map((i) => i.id);

describe('upgrade lines', () => {
  it('stay within their class and end in a stronger unit', () => {
    UNIT_TYPES.forEach((u, id) => {
      const next = upgradeOf(id);
      if (next === undefined) return;
      expect(UNIT_TYPES[next].cls, u.key).toBe(u.cls);
      // Unique units may be as strong as their successor (war elephant vs. cavalry): checked for standard units.
      if (u.replaces === undefined) expect(UNIT_TYPES[next].strength + UNIT_TYPES[next].ranged, u.key).toBeGreaterThan(u.strength + u.ranged);
      expect(UNIT_TYPES[next].replaces, u.key).toBeUndefined();
    });
  });

  it('unique units follow the line of the unit they replace', () => {
    expect(upgradeOf(UnitTypeId.Legionary)).toBe(UnitTypeId.Musketeer);
    expect(upgradeOf(UnitTypeId.Longship)).toBe(UnitTypeId.Frigate);
  });
});

describe('outdated units', () => {
  it('a unit is outdated only once a successor can really be built (resource included)', () => {
    const ctx = { knows: (t: number) => t === TechId.IronWorking || t === TechId.BronzeWorking, strategic: new Set<string>() };
    // Iron working without iron: the warrior is still needed.
    expect(isOutdated(ctx, UnitTypeId.Warrior)).toBe(false);
    ctx.strategic = new Set(['iron']);
    expect(bestSuccessor(ctx, UnitTypeId.Warrior)).toBe(UnitTypeId.Swordsman);
  });

  it('skips steps that cannot be built', () => {
    // Gunpowder without iron: warrior → musketeer directly.
    const ctx = { knows: (t: number) => t === TechId.Gunpowder || t === TechId.IronWorking, strategic: new Set<string>() };
    expect(bestSuccessor(ctx, UnitTypeId.Warrior)).toBe(UnitTypeId.Musketeer);
  });

  it('outdated units leave the build list, their successors stay', () => {
    const { s, city } = setup();
    const ids = units(s, city);
    expect(ids).toContain(UnitTypeId.Musketeer);
    expect(ids).not.toContain(UnitTypeId.Warrior);
    s.players[HUMAN].techs[TechId.Gunpowder] = 0;
    expect(units(s, city)).toContain(UnitTypeId.Warrior);
  });

  it('a queued outdated unit becomes its successor', () => {
    const { s, city } = setup();
    city.queue = [{ kind: 'unit', id: UnitTypeId.Warrior }];
    endTurn(s);
    expect(city.queue[0]).toEqual({ kind: 'unit', id: UnitTypeId.Musketeer });
  });
});

describe('upgrading', () => {
  it('costs twice the difference in production, keeps experience and awards, uses the turn', () => {
    const { s, warrior } = setup();
    warrior.xp = 7;
    warrior.awards = [AwardId.Woodsman];
    const cost = upgradeCost(UnitTypeId.Warrior, UnitTypeId.Musketeer);
    expect(cost).toBe(2 * (UNIT_TYPES[UnitTypeId.Musketeer].cost - UNIT_TYPES[UnitTypeId.Warrior].cost));
    applyCommand(s, HUMAN, { type: 'upgrade', unit: warrior.id });
    expect(warrior.type).toBe(UnitTypeId.Musketeer);
    expect(s.players[HUMAN].gold).toBe(200 - cost);
    expect(warrior.xp).toBe(7);
    expect(warrior.awards).toEqual([AwardId.Woodsman]);
    expect(warrior.moves).toBe(0);
  });

  it('needs barracks, an own city, gold and moves', () => {
    const fails = (prep: (x: ReturnType<typeof setup>) => void) => {
      const x = setup();
      prep(x);
      expect(() => applyCommand(x.s, HUMAN, { type: 'upgrade', unit: x.warrior.id })).toThrow(CommandError);
      expect(x.warrior.type).toBe(UnitTypeId.Warrior);
    };
    fails(({ city }) => { city.buildings = city.buildings.filter((b) => b !== BuildingId.Barracks); });
    fails(({ s, city, warrior }) => { warrior.tile = s.map.width + city.tile; });
    fails(({ s }) => { s.players[HUMAN].gold = 10; });
    fails(({ warrior }) => { warrior.moves = 0; });
    fails(({ s }) => { s.players[HUMAN].techs[TechId.Gunpowder] = 0; });
  });

  it('a civilization gets its own unique unit', () => {
    const { s, warrior } = setup();
    s.players[HUMAN].slot = PERSONAS.findIndex((p) => p.people === 'Ottomans');
    applyCommand(s, HUMAN, { type: 'upgrade', unit: warrior.id });
    expect(warrior.type).toBe(UnitTypeId.Janissary);
  });

  it('the view offers the upgrade with price and blocker', async () => {
    const { s, warrior } = setup();
    const { upgradeOption } = await import('./upgrade');
    const o = upgradeOption(s, warrior, playerContext(s, HUMAN))!;
    expect(o.blocker).toBeNull();
    s.players[HUMAN].gold = 0;
    expect(upgradeOption(s, warrior, playerContext(s, HUMAN))!.blocker).not.toBeNull();
  });
});
