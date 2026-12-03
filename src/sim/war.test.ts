import { describe, expect, it } from 'vitest';
import { textOf } from '../i18n/testing';
import type { TurnEvent } from './city';
import { barbarianTurn, BARB_START_TURN } from './barbarians';
import { type Battlefield, defensePower, type Fighter, predictCombat, resolveCombat } from './combat';
import { addUnit, applyCommand, CommandError, createGame, endTurn, type GameState, HUMAN, Orders, refreshVision } from './game';
import { neighborOf } from './hex';
import { createMap } from './map';
import { generateWorld } from './mapgen';
import { Rng } from './rng';
import { Feature, Relief, Terrain } from './rules/terrain';
import { UnitTypeId } from './rules/units';
import { AwardId, AWARDS, xpForLevel } from './rules/veterancy';
import { awardChoices, gainXp, recordCombat } from './veterancy';
import { fromSaveData, toSaveData } from './save';
import { relation } from './diplomacy';
import { fighterOf } from './war';

const flat = () => {
  const m = createMap(10, 8, 1, true);
  m.terrain.fill(Terrain.Grassland);
  return m;
};
const fighter = (type: number, extra: Partial<Fighter> = {}): Fighter => ({ type, hp: 100, rank: 0, awards: [], fortified: false, ...extra });

describe('combat formula', () => {
  const m = flat();
  const bf: Battlefield = { map: m, attackerTile: 11, defenderTile: 12, cityDefense: null };

  it('the stronger unit wins more often, equally strong ones roughly even', () => {
    const even = predictCombat(fighter(UnitTypeId.Warrior), fighter(UnitTypeId.Warrior), bf, false);
    expect(even.win).toBeLessThan(0.2); // one fight rarely kills immediately
    const strong = predictCombat(fighter(UnitTypeId.Swordsman), fighter(UnitTypeId.Warrior), bf, false);
    // 3:1 superior: usually (not always) kills in one fight.
    expect(strong.win).toBeGreaterThan(0.75);
    expect(strong.dmgAtt[1]).toBeLessThan(strong.dmgDef[0]);
  });

  it('terrain, fortification, city and river strengthen the defender', () => {
    const att = fighter(UnitTypeId.Warrior);
    const base = defensePower(fighter(UnitTypeId.Warrior), att, bf, false);
    expect(defensePower(fighter(UnitTypeId.Warrior, { fortified: true }), att, bf, false)).toBeCloseTo(base * 1.25);
    expect(defensePower(fighter(UnitTypeId.Warrior), att, { ...bf, cityDefense: 50 }, false)).toBeCloseTo(base * 1.75);
    m.relief[12] = Relief.Hill;
    expect(defensePower(fighter(UnitTypeId.Warrior), att, bf, false)).toBeCloseTo(base * 1.25);
    m.relief[12] = Relief.Flat;
    m.feature[12] = Feature.Forest;
    expect(defensePower(fighter(UnitTypeId.Warrior), att, bf, false)).toBeCloseTo(base * 1.25);
    m.feature[12] = Feature.None;
  });

  it('spearmen counter mounted units, wounded units are weaker', () => {
    const vsHorse = predictCombat(fighter(UnitTypeId.Horseman), fighter(UnitTypeId.Spearman), bf, false);
    expect(vsHorse.defense).toBeGreaterThan(vsHorse.attack * 1.5);
    const hurt = defensePower(fighter(UnitTypeId.Warrior, { hp: 40 }), fighter(UnitTypeId.Warrior), bf, false);
    expect(hurt).toBeLessThan(defensePower(fighter(UnitTypeId.Warrior), fighter(UnitTypeId.Warrior), bf, false));
  });

  it('is deterministic and ranged combat does not hurt the attacker', () => {
    const a = resolveCombat(fighter(UnitTypeId.Archer), fighter(UnitTypeId.Warrior), bf, true, new Rng(5));
    const b = resolveCombat(fighter(UnitTypeId.Archer), fighter(UnitTypeId.Warrior), bf, true, new Rng(5));
    expect(a).toEqual(b);
    expect(a.dmgAtt).toBe(0);
    expect(a.attackerDies).toBe(false);
  });
});

const opts = { width: 64, height: 40, seed: 321, players: 4, script: 'continents' as const };

function atWar(s: GameState): void {
  const r = relation(s, HUMAN, 1);
  r.met = true;
  r.war = true;
}

/** Game with a land tile next to the own warrior for testing attacks. */
function battle(): { s: GameState; warrior: ReturnType<typeof addUnit>; target: number } {
  const s = createGame(generateWorld(opts), opts);
  const warrior = s.units.find((u) => u.owner === HUMAN && u.type === UnitTypeId.Warrior)!;
  let target = -1;
  for (let d = 0; d < 6 && target < 0; d++) {
    const n = neighborOf(s.map, warrior.tile, d);
    if (n >= 0) target = n;
  }
  s.map.terrain[target] = Terrain.Grassland;
  s.map.relief[target] = Relief.Flat;
  s.map.feature[target] = Feature.None;
  s.map.river.fill(0);
  return { s, warrior, target };
}

describe('attack and conquest', () => {
  it('a defeated defender frees the tile, the attacker moves in and gains experience', () => {
    const { s, warrior, target } = battle();
    const enemy = addUnit(s, s.barbarian, UnitTypeId.Warrior, target);
    enemy.hp = 1;
    refreshVision(s, HUMAN);
    const res = applyCommand(s, HUMAN, { type: 'attack', unit: warrior.id, target });
    expect(res.combats![0].defenderDied).toBe(true);
    expect(s.units.includes(enemy)).toBe(false);
    expect(warrior.tile).toBe(target);
    expect(warrior.xp).toBeGreaterThan(0);
    expect(warrior.moves).toBe(0);
  });

  it('civilians are captured (settlers become workers)', () => {
    const { s, warrior, target } = battle();
    const settler = addUnit(s, 1, UnitTypeId.Settler, target);
    atWar(s);
    refreshVision(s, HUMAN);
    applyCommand(s, HUMAN, { type: 'attack', unit: warrior.id, target });
    expect(settler.owner).toBe(HUMAN);
    expect(settler.type).toBe(UnitTypeId.Worker);
  });

  it('an undefended foreign city is captured', () => {
    const { s, warrior, target } = battle();
    s.cities.push({
      id: 77, owner: 1, name: 'Foreign City', tile: target, size: 3, foodStored: 0, prodStored: 10, culture: 0,
      founded: 1, queue: [{ kind: 'unit', id: 3 }], buildings: [0], worked: [], locked: [],
    });
    atWar(s);
    refreshVision(s, HUMAN);
    const res = applyCommand(s, HUMAN, { type: 'attack', unit: warrior.id, target });
    const c = s.cities.find((x) => x.id === 77)!;
    expect(res.combats![0].capturedCity).toBe('Foreign City');
    expect(c.owner).toBe(HUMAN);
    expect(c.size).toBe(2);
    expect(c.queue).toHaveLength(0);
    expect(c.buildings).not.toContain(0); // the palace disappears
  });

  it('destroying a raider camp yields gold', () => {
    const { s, warrior, target } = battle();
    s.camps.push({ tile: target, timer: 0 });
    refreshVision(s, HUMAN);
    const gold = s.players[HUMAN].gold;
    applyCommand(s, HUMAN, { type: 'attack', unit: warrior.id, target });
    expect(s.camps).toHaveLength(0);
    expect(s.players[HUMAN].gold).toBeGreaterThan(gold);
  });

  it('ranged combat requires range and a combat target', () => {
    const { s, warrior, target } = battle();
    const archer = addUnit(s, HUMAN, UnitTypeId.Archer, warrior.tile);
    addUnit(s, s.barbarian, UnitTypeId.Worker, target);
    refreshVision(s, HUMAN);
    expect(() => applyCommand(s, HUMAN, { type: 'attack', unit: archer.id, target })).toThrow(CommandError);
  });
});

describe('ranks, awards and healing', () => {
  it('experience grants rank automatically, heals and strengthens', () => {
    const { s, warrior } = battle();
    warrior.hp = 50;
    const events: TurnEvent[] = [];
    gainXp(warrior, xpForLevel(1), events);
    expect(warrior.level).toBe(1);
    expect(warrior.picks).toBe(1);
    expect(warrior.hp).toBe(75);
    expect(textOf(events[0], s, HUMAN)).toContain('Veteran');
    const m = flat();
    const bf: Battlefield = { map: m, attackerTile: 11, defenderTile: 12, cityDefense: null };
    const att = fighter(UnitTypeId.Warrior);
    expect(defensePower(fighter(UnitTypeId.Warrior, { rank: 1 }), att, bf, false))
      .toBeGreaterThan(defensePower(fighter(UnitTypeId.Warrior), att, bf, false));
  });

  it('awards are only offered once they have been earned', () => {
    const { s, warrior } = battle();
    gainXp(warrior, xpForLevel(1));
    expect(awardChoices(warrior)).toEqual([]);
    expect(() => applyCommand(s, HUMAN, { type: 'award', unit: warrior.id, award: AwardId.Warden })).toThrow(CommandError);
    warrior.deeds[AwardId.Warden] = AWARDS[AwardId.Warden].need;
    warrior.deeds[AwardId.Woodsman] = 1;
    expect(awardChoices(warrior)).toEqual([AwardId.Warden]);
    warrior.deeds[AwardId.Woodsman] = 4;
    // The most over-fulfilled deed first, at most two.
    expect(awardChoices(warrior)).toEqual([AwardId.Woodsman, AwardId.Warden]);
    applyCommand(s, HUMAN, { type: 'award', unit: warrior.id, award: AwardId.Warden });
    expect(warrior.awards).toEqual([AwardId.Warden]);
    expect(warrior.picks).toBe(0);
    expect(awardChoices(warrior)).toEqual([]);
  });

  it('fights are recorded as deeds – bombardment does not count for the defender', () => {
    const { s, warrior } = battle();
    const foe = addUnit(s, s.barbarian, UnitTypeId.Horseman, warrior.tile);
    const facts = { ranged: false, city: true, rough: true, fortified: false, attackerDied: true, defenderDied: false };
    warrior.hp = 30;
    recordCombat(foe, warrior, facts);
    expect(warrior.deeds[AwardId.Warden]).toBe(1);
    expect(warrior.deeds[AwardId.Woodsman]).toBe(1);
    expect(warrior.deeds[AwardId.HorseBane]).toBe(1);
    expect(warrior.deeds[AwardId.Tenacious]).toBe(1);
    expect(foe.deeds.every((d) => d === 0)).toBe(true);
    recordCombat(foe, warrior, { ...facts, ranged: true, attackerDied: false });
    expect(warrior.deeds[AwardId.Warden]).toBe(1);
    expect(foe.deeds[AwardId.Marksman]).toBe(1);
  });

  it('Tenacious heals even after combat', () => {
    const { s, warrior } = battle();
    warrior.awards = [AwardId.Tenacious];
    warrior.hp = 40;
    warrior.acted = true;
    endTurn(s);
    expect(warrior.hp).toBeGreaterThanOrEqual(50);
  });

  it('resting units heal at the start of the turn', () => {
    const { s, warrior } = battle();
    warrior.hp = 50;
    warrior.orders = Orders.Fortify;
    endTurn(s);
    expect(warrior.hp).toBeGreaterThan(50);
  });
});

describe('raiders', () => {
  it('set up camps far from civilizations from turn 15 on and attack nearby weak targets', () => {
    const s = createGame(generateWorld({ ...opts, width: 84, height: 52 }), { ...opts, width: 84, height: 52 });
    s.turn = BARB_START_TURN + 1;
    while (s.turn % 4 !== 0) s.turn++;
    barbarianTurn(s, [], [], []);
    expect(s.camps.length).toBe(1);
    const camp = s.camps[0];
    for (const c of s.cities) expect(Math.abs(c.tile - camp.tile)).toBeGreaterThan(0);
    // A human worker right next to a raider is attacked.
    const raider = s.units.find((u) => u.owner === s.barbarian)!;
    raider.orders = Orders.None;
    const next = neighborOf(s.map, raider.tile, 0);
    s.map.terrain[next] = Terrain.Grassland;
    s.map.relief[next] = Relief.Flat;
    const worker = addUnit(s, HUMAN, UnitTypeId.Worker, next);
    const combats: unknown[] = [];
    barbarianTurn(s, [], combats as never[], []);
    expect(combats.length).toBeGreaterThan(0);
    expect(s.units.includes(worker)).toBe(false);
  });
});

describe('save format', () => {
  it('keeps hit points, rank, awards, camps; migrates v3', () => {
    const { s, warrior } = battle();
    warrior.hp = 42;
    gainXp(warrior, xpForLevel(1));
    warrior.awards = [AwardId.Woodsman];
    warrior.deeds[AwardId.Warden] = 1;
    s.camps.push({ tile: 3, timer: 2 });
    const loaded = fromSaveData(structuredClone(toSaveData(s)));
    const w = loaded.units.find((u) => u.id === warrior.id)!;
    expect(w.hp).toBe(67);
    expect(w.level).toBe(1);
    expect(w.awards).toEqual([AwardId.Woodsman]);
    expect(w.deeds[AwardId.Warden]).toBe(1);
    expect(loaded.camps).toEqual([{ tile: 3, timer: 2 }]);
    expect(loaded.players[loaded.barbarian].barbarian).toBe(true);

    const v4 = structuredClone(toSaveData(s));
    const v3 = { ...v4, version: 3, barbarian: undefined, camps: undefined,
      players: v4.players.filter((p) => !p.barbarian),
      units: v4.units.filter((u) => u.owner !== v4.barbarian).map(({ hp: _h, xp: _x, level: _l, picks: _k, awards: _w, deeds: _d, acted: _a, ...u }) => u) } as unknown as typeof v4;
    const migrated = fromSaveData(v3);
    expect(migrated.players[migrated.barbarian].barbarian).toBe(true);
    expect(migrated.units.every((u) => u.hp === 100 && u.awards.length === 0 && u.level === 0)).toBe(true);
  });

  it('migrates promotions from format 8 to rank and awards', () => {
    const { s, warrior } = battle();
    const v9 = structuredClone(toSaveData(s));
    const v8 = { ...v9, version: 8, units: v9.units.map(({ level: _l, picks: _k, awards: _w, deeds: _d, ...u }) =>
      u.id === warrior.id ? { ...u, xp: 16, promotions: [0, 3, 10] } : { ...u, promotions: [] }) } as unknown as typeof v9;
    const w = fromSaveData(v8).units.find((u) => u.id === warrior.id)!;
    expect(w.level).toBe(2); // 16 XP = Elite
    expect(w.awards).toEqual([AwardId.Woodsman, AwardId.Tenacious]); // ranger, field medic
    expect(w.picks).toBe(0);
    expect(w.deeds.length).toBe(AWARDS.length);
    expect('promotions' in w).toBe(false);
  });
});

describe('combat preview with a unit without combat strength', () => {
  it('finishes and returns a prediction (worker vs. warrior)', () => {
    const m = flat();
    const bf: Battlefield = { map: m, attackerTile: 11, defenderTile: 12, cityDefense: null };
    const p = predictCombat(fighter(UnitTypeId.Worker), fighter(UnitTypeId.Warrior), bf, false);
    expect(p.win).toBe(0);
    expect(p.loss).toBeGreaterThan(0.99);
  });
});

describe('sentry', () => {
  // Test world in turn 1: raiders only move from turn 15 on, so they stand still.
  it('defends like fortified and wakes up as soon as an enemy newly comes into sight', () => {
    const { s, warrior, target } = battle();
    applyCommand(s, HUMAN, { type: 'sentry', unit: warrior.id });
    expect(warrior.orders).toBe(Orders.Sentry);
    expect(fighterOf(warrior).fortified).toBe(true); // defense bonus as when fortified
    endTurn(s);
    expect(warrior.orders).toBe(Orders.Sentry); // without enemies the sentry stays
    addUnit(s, s.barbarian, UnitTypeId.Warrior, target);
    const { events } = endTurn(s);
    expect(warrior.orders).toBe(Orders.None);
    expect(events.some((e) => e.player === HUMAN && textOf(e, s, HUMAN).includes('on sentry') && textOf(e, s, HUMAN).includes('Raiders'))).toBe(true);
  });

  it('an enemy already in sight when ordered does not wake it every turn; waking up ends the sentry', () => {
    const { s, warrior, target } = battle();
    addUnit(s, s.barbarian, UnitTypeId.Warrior, target);
    refreshVision(s, HUMAN);
    applyCommand(s, HUMAN, { type: 'sentry', unit: warrior.id });
    endTurn(s);
    endTurn(s);
    expect(warrior.orders).toBe(Orders.Sentry);
    applyCommand(s, HUMAN, { type: 'wake', unit: warrior.id });
    expect(warrior.orders).toBe(Orders.None);
  });

  it('foreign units in peace do not wake it', () => {
    const { s, warrior, target } = battle();
    applyCommand(s, HUMAN, { type: 'sentry', unit: warrior.id });
    const other = s.players.find((p) => !p.human && !p.barbarian)!;
    addUnit(s, other.id, UnitTypeId.Warrior, target);
    endTurn(s);
    expect(relation(s, HUMAN, other.id).war).toBe(false);
    expect(warrior.orders).toBe(Orders.Sentry);
  });
});
