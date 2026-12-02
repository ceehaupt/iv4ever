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

describe('Spieleinrichtung: Volk, Namen, Farbe', () => {
  it('übernimmt Herrscher- und Volksnamen und die gewählte Farbe; kein Gegner bekommt dieselbe Farbe', () => {
    const o = { ...opts, leader: 2, leaderName: 'Königin Ada', peopleName: 'Adarier', color: 0 };
    const s = createGame(generateWorld(o), o);
    const me = s.players[HUMAN];
    expect(me.name).toBe('Adarier');
    expect(me.leaderName).toBe('Königin Ada');
    expect(me.slot).toBe(2);
    expect(me.color).toBe(0);
    const colors = s.players.filter((p) => !p.barbarian).map((p) => p.color);
    expect(new Set(colors).size).toBe(colors.length);
    const back = fromSaveData(toSaveData(s));
    expect(back.players[HUMAN].leaderName).toBe('Königin Ada');
    expect(back.players[HUMAN].color).toBe(0);
  });

  it('ohne eigene Wahl gelten Name und Farbe des Volks', () => {
    const o = { ...opts, leader: 3 };
    const s = createGame(generateWorld(o), o);
    expect(s.players[HUMAN].name).toBe(PERSONAS[3].people);
    expect(s.players[HUMAN].leaderName).toBeUndefined();
    expect(s.players[HUMAN].color).toBe(3);
  });

  it('bereinigt Namen und verteilt Farben eindeutig', () => {
    expect(cleanName('  <b>Ada</b>  ')).toBe('bAda/b');
    expect(cleanName('   ')).toBeUndefined();
    expect(cleanName('x'.repeat(40))!.length).toBe(24);
    const c = assignColors([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1]);
    expect(c[0]).toBe(1);
    expect(new Set(c).size).toBe(10);
    expect(Math.max(...c)).toBeLessThan(PLAYER_COLOR_COUNT);
  });
});

describe('Historische Völker: Eigenschaften, Spezialeinheit, Städtenamen', () => {
  const start = (leader: number) => {
    const o = { ...opts, leader };
    const s = createGame(generateWorld(o), o);
    const settler = s.units.find((u) => u.owner === HUMAN && UNIT_TYPES[u.type].canFound)!;
    const city = applyCommand(s, HUMAN, { type: 'found', unit: settler.id }).foundedCity!;
    return { s, c: s.cities.find((x) => x.id === city)! };
  };
  const idx = (people: string) => PERSONAS.findIndex((p) => p.people === people);

  it('Römer: Hauptstadt Rom, Schwertkämpfer-Auftrag ergibt einen Legionär', () => {
    const { s, c } = start(idx('Römer'));
    expect(c.name).toBe('Rom');
    expect(availableItems(s, c).some((i) => i.kind === 'unit' && UNIT_TYPES[i.id].replaces !== undefined)).toBe(false);
    c.queue = [{ kind: 'unit', id: UnitTypeId.Swordsman }];
    c.prodStored = 500;
    endTurn(s);
    expect(s.units.some((u) => u.owner === HUMAN && u.type === UnitTypeId.Legionary)).toBe(true);
    expect(s.units.some((u) => u.owner === HUMAN && u.type === UnitTypeId.Swordsman)).toBe(false);
  });

  it('Azteken starten mit Jaguarkrieger (mit Waldkämpfer); Kriegerisch macht neue Einheiten kampferfahren', () => {
    const { s, c } = start(idx('Azteken'));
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

  it('Kostenabschläge und Umbruch je nach Eigenschaft', () => {
    const settler = { kind: 'unit', id: UnitTypeId.Settler } as const;
    const base = buildCost(settler);
    expect(buildCost(settler, playerTraits({ slot: idx('Perser') }))).toBeLessThan(base);
    expect(buildCost(settler, playerTraits({ slot: idx('Griechen') }))).toBe(base);
    expect(buildCost({ kind: 'building', id: BuildingId.Palisade }, playerTraits({ slot: idx('Osmanen') })))
      .toBe(Math.floor((buildCost({ kind: 'building', id: BuildingId.Palisade }) + 1) / 2));
    const { s } = start(idx('Ägypter')); // fromm: kein Umbruch
    const doctrine = DOCTRINES.findIndex((d) => d.key === 'monarchy');
    s.players[HUMAN].techs[DOCTRINES[doctrine].tech!] = 1;
    applyCommand(s, HUMAN, { type: 'setDoctrine', doctrine });
    expect(s.players[HUMAN].upheaval).toBe(0);
  });
});

describe('Herrscher', () => {
  it('jedes Volk hat mehrere Herrscher mit je zwei Eigenschaften, untereinander verschieden', () => {
    for (const p of PERSONAS) {
      expect(p.leaders.length, p.people).toBeGreaterThanOrEqual(2);
      for (const l of p.leaders) expect(new Set(l.traits).size, l.name).toBe(2);
      const combos = p.leaders.map((l) => [...l.traits].sort().join('+'));
      expect(new Set(combos).size, p.people).toBe(p.leaders.length);
    }
  });

  it('der gewählte Herrscher bestimmt die Eigenschaften, die Spezialeinheit bleibt beim Volk; Spielstand behält ihn', () => {
    const rome = PERSONAS.findIndex((p) => p.people === 'Römer');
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

  it('ältere Spielstände ohne Herrscher bekommen den ersten (den bisherigen)', () => {
    const s = createGame(generateWorld(opts), { ...opts, leader: 1, ruler: 1 });
    const data = toSaveData(s);
    data.version = 9;
    for (const p of data.players) delete p.ruler;
    const back = fromSaveData(data);
    expect(leaderOf(back.players[HUMAN])).toBe(PERSONAS[1].leaders[0]);
  });

  it('ohne Wahl wird der Herrscher je Seed bestimmt, auch für die KI', () => {
    const s = createGame(generateWorld(opts), opts);
    for (const p of s.players.filter((x) => !x.barbarian)) {
      expect(p.ruler).toBe(rulerFor(opts.seed, p.slot!));
      if (!p.human) expect(p.persona!.leader).toBe(leaderOf(p)!.name);
    }
  });
});

describe('Europäische Völker', () => {
  it('haben je eine eigene Eigenschaftspaarung und eine Spezialeinheit; Farben reichen für alle Völker', () => {
    // Erste Herrscher (die Völker von früher) haben je eine eigene Eigenschaftspaarung.
    const combos = PERSONAS.map((p) => [...p.leaders[0].traits].sort().join('+'));
    expect(new Set(combos).size).toBe(PERSONAS.length);
    for (const name of ['Franzosen', 'Deutsche', 'Engländer', 'Spanier', 'Portugiesen']) {
      const p = PERSONAS.find((x) => x.people === name)!;
      expect(p).toBeDefined();
      expect(UNIT_TYPES[p.unique].replaces).toBeDefined();
      expect(p.cities.length).toBeGreaterThanOrEqual(14);
    }
    expect(PLAYER_COLOR_COUNT).toBeGreaterThanOrEqual(PERSONAS.length);
    // Jedes Volk hat ohne Wahl eine eigene Grundfarbe
    const colors = assignColors(PERSONAS.map((_, i) => i), []);
    expect(new Set(colors).size).toBe(PERSONAS.length);
  });

  it('Portugiesen starten mit dem Bandeirante statt dem Späher', () => {
    const o = { ...opts, leader: PERSONAS.findIndex((p) => p.people === 'Portugiesen') };
    const s = createGame(generateWorld(o), o);
    expect(s.units.some((u) => u.owner === HUMAN && u.type === UnitTypeId.Bandeirante)).toBe(true);
    expect(s.units.some((u) => u.owner === HUMAN && u.type === UnitTypeId.Scout)).toBe(false);
  });
});
