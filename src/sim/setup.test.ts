import { describe, expect, it } from 'vitest';
import { availableItems, buildCost } from './city';
import { applyCommand, createGame, endTurn, HUMAN } from './game';
import { BuildingId } from './rules/buildings';
import { DOCTRINES } from './rules/doctrines';
import { UNIT_TYPES, UnitTypeId } from './rules/units';
import { AwardId, xpForLevel } from './rules/veterancy';
import { generateWorld } from './mapgen';
import { assignColors, cleanName, leaderOf, PERSONAS, PLAYER_COLOR_COUNT, playerTraits, rulerFor } from './rules/leaders';
import { fromSaveData, toSaveData } from './save';

const opts = { width: 48, height: 30, seed: 5, players: 4 };

describe('game setup: civilization, names, color', () => {
  it('applies leader and civilization names and the chosen color; no opponent gets the same color', () => {
    const o = { ...opts, leader: 2, leaderName: 'Queen Ada', peopleName: 'Adarians', color: 0 };
    const s = createGame(generateWorld(o), o);
    const me = s.players[HUMAN];
    expect(me.name).toBe('Adarians');
    expect(me.leaderName).toBe('Queen Ada');
    expect(me.slot).toBe(2);
    expect(me.color).toBe(0);
    const colors = s.players.filter((p) => !p.barbarian).map((p) => p.color);
    expect(new Set(colors).size).toBe(colors.length);
    const back = fromSaveData(toSaveData(s));
    expect(back.players[HUMAN].leaderName).toBe('Queen Ada');
    expect(back.players[HUMAN].color).toBe(0);
  });

  it('without an own choice the civilization\'s name and color apply', () => {
    const o = { ...opts, leader: 3 };
    const s = createGame(generateWorld(o), o);
    expect(s.players[HUMAN].name).toBe(PERSONAS[3].people);
    expect(s.players[HUMAN].leaderName).toBeUndefined();
    expect(s.players[HUMAN].color).toBe(3);
  });

  it('sanitizes names and assigns colors uniquely', () => {
    expect(cleanName('  <b>Ada</b>  ')).toBe('bAda/b');
    expect(cleanName('   ')).toBeUndefined();
    expect(cleanName('x'.repeat(40))!.length).toBe(24);
    const c = assignColors([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1]);
    expect(c[0]).toBe(1);
    expect(new Set(c).size).toBe(10);
    expect(Math.max(...c)).toBeLessThan(PLAYER_COLOR_COUNT);
  });
});

describe('historical civilizations: traits, unique unit, city names', () => {
  const start = (leader: number) => {
    const o = { ...opts, leader };
    const s = createGame(generateWorld(o), o);
    const settler = s.units.find((u) => u.owner === HUMAN && UNIT_TYPES[u.type].canFound)!;
    const city = applyCommand(s, HUMAN, { type: 'found', unit: settler.id }).foundedCity!;
    return { s, c: s.cities.find((x) => x.id === city)! };
  };
  const idx = (people: string) => PERSONAS.findIndex((p) => p.people === people);

  it('Romans: capital Rome, a swordsman order yields a legionary', () => {
    const { s, c } = start(idx('Romans'));
    expect(c.name).toBe('Rome');
    expect(availableItems(s, c).some((i) => i.kind === 'unit' && UNIT_TYPES[i.id].replaces !== undefined)).toBe(false);
    c.queue = [{ kind: 'unit', id: UnitTypeId.Swordsman }];
    c.prodStored = 500;
    endTurn(s);
    expect(s.units.some((u) => u.owner === HUMAN && u.type === UnitTypeId.Legionary)).toBe(true);
    expect(s.units.some((u) => u.owner === HUMAN && u.type === UnitTypeId.Swordsman)).toBe(false);
  });

  it('Aztecs start with a Jaguar Warrior (with Woodsman); Martial makes new units battle-hardened', () => {
    const { s, c } = start(idx('Aztecs'));
    const jaguar = s.units.find((u) => u.owner === HUMAN && u.type === UnitTypeId.JaguarWarrior)!;
    expect(jaguar).toBeDefined();
    expect(jaguar.awards).toEqual([AwardId.Woodsman]);
    c.queue = [{ kind: 'unit', id: UnitTypeId.Archer }];
    c.prodStored = 500;
    endTurn(s);
    const archer = s.units.find((u) => u.owner === HUMAN && u.type === UnitTypeId.Archer)!;
    expect(archer.xp).toBeGreaterThanOrEqual(xpForLevel(1));
    expect(archer.level).toBe(1);
  });

  it('cost discounts and upheaval depending on traits', () => {
    const settler = { kind: 'unit', id: UnitTypeId.Settler } as const;
    const base = buildCost(settler);
    expect(buildCost(settler, playerTraits({ slot: idx('Persians') }))).toBeLessThan(base);
    expect(buildCost(settler, playerTraits({ slot: idx('Greeks') }))).toBe(base);
    expect(buildCost({ kind: 'building', id: BuildingId.Palisade }, playerTraits({ slot: idx('Ottomans') })))
      .toBe(Math.floor((buildCost({ kind: 'building', id: BuildingId.Palisade }) + 1) / 2));
    const { s } = start(idx('Egyptians')); // devout: no upheaval
    const doctrine = DOCTRINES.findIndex((d) => d.key === 'monarchy');
    s.players[HUMAN].techs[DOCTRINES[doctrine].tech!] = 1;
    applyCommand(s, HUMAN, { type: 'setDoctrine', doctrine });
    expect(s.players[HUMAN].upheaval).toBe(0);
  });
});

describe('leaders', () => {
  it('every civilization has several leaders with two traits each, all different', () => {
    for (const p of PERSONAS) {
      expect(p.leaders.length, p.people).toBeGreaterThanOrEqual(p.people === 'Zulu' ? 1 : 2);
      for (const l of p.leaders) expect(new Set(l.traits).size, l.name).toBe(2);
      const combos = p.leaders.map((l) => [...l.traits].sort().join('+'));
      expect(new Set(combos).size, p.people).toBe(p.leaders.length);
    }
  });

  it('the chosen leader determines the traits, the unique unit stays with the civilization; the save game keeps it', () => {
    const rome = PERSONAS.findIndex((p) => p.people === 'Romans');
    const a = createGame(generateWorld(opts), { ...opts, leader: rome, ruler: 0 });
    const b = createGame(generateWorld(opts), { ...opts, leader: rome, ruler: 1 });
    expect(leaderOf(a.players[HUMAN])!.name).toBe('Augustus');
    expect(leaderOf(b.players[HUMAN])!.name).toBe('Hadrian');
    expect(playerTraits(a.players[HUMAN]).veteranLand).toBe(true);
    expect(playerTraits(b.players[HUMAN]).veteranLand).toBe(false);
    expect(playerTraits(b.players[HUMAN]).cityDefensePct).toBeGreaterThan(0);
    for (const s of [a, b]) expect(s.units.some((u) => u.owner === HUMAN && u.type === UnitTypeId.Warrior)).toBe(true);
    expect(fromSaveData(toSaveData(b)).players[HUMAN].ruler).toBe(1);
  });

  it('older save games without a leader get the first one (the previous one)', () => {
    const s = createGame(generateWorld(opts), { ...opts, leader: 1, ruler: 1 });
    const data = toSaveData(s);
    data.version = 9;
    for (const p of data.players) delete p.ruler;
    const back = fromSaveData(data);
    expect(leaderOf(back.players[HUMAN])).toBe(PERSONAS[1].leaders[0]);
  });

  it('without a choice the leader is picked per seed, also for the AI', () => {
    const s = createGame(generateWorld(opts), opts);
    for (const p of s.players.filter((x) => !x.barbarian)) {
      expect(p.ruler).toBe(rulerFor(opts.seed, p.slot!));
      if (!p.human) expect(p.persona!.leader).toBe(leaderOf(p)!.name);
    }
  });
});

describe('European civilizations', () => {
  it('each have their own pair of traits and a unique unit; colors suffice for all civilizations', () => {
    // First leaders (the civilizations from before) each have their own pair of traits.
    const combos = PERSONAS.map((p) => [...p.leaders[0].traits].sort().join('+'));
    expect(new Set(combos).size).toBe(PERSONAS.length);
    for (const name of ['French', 'Germans', 'English', 'Spanish', 'Portuguese']) {
      const p = PERSONAS.find((x) => x.people === name)!;
      expect(p).toBeDefined();
      expect(UNIT_TYPES[p.unique].replaces).toBeDefined();
      expect(p.cities.length).toBeGreaterThanOrEqual(14);
    }
    expect(PLAYER_COLOR_COUNT).toBeGreaterThanOrEqual(PERSONAS.length);
    // Every civilization has its own base color without a choice
    const colors = assignColors(PERSONAS.map((_, i) => i), []);
    expect(new Set(colors).size).toBe(PERSONAS.length);
  });

  it('Portuguese start with the Bandeirante instead of the scout', () => {
    const o = { ...opts, leader: PERSONAS.findIndex((p) => p.people === 'Portuguese') };
    const s = createGame(generateWorld(o), o);
    expect(s.units.some((u) => u.owner === HUMAN && u.type === UnitTypeId.Bandeirante)).toBe(true);
    expect(s.units.some((u) => u.owner === HUMAN && u.type === UnitTypeId.Scout)).toBe(false);
  });
});
