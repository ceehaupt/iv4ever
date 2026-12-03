// Regression tests for fixed logic bugs (conquest, elimination, peace treaties, naval combat).
import { describe, expect, it } from 'vitest';
import { textOf } from '../i18n/testing';
import { foundCity, type TurnEvent } from './city';
import { aiDiplomacy, declareWar, makePeace, MEMORY_FADE, relation } from './diplomacy';
import { addUnit, createGame, endTurn, type GameState, HUMAN } from './game';
import { neighborOf } from './hex';
import { generateWorld } from './mapgen';
import { Feature, Relief, Terrain } from './rules/terrain';
import { UnitTypeId } from './rules/units';
import { fromSaveData, toSaveData } from './save';
import { checkVictory } from './victory';
import { attackBlocker, performAttack } from './war';
import { assignSlots, PERSONAS, personaFor, personaOf } from './rules/leaders';
import { applyCommand, refreshVision } from './game';
import { barbarianTurn } from './barbarians';
import { CAMP_REWARD } from './war';
import { forEachNeighbor } from './hex';
import { aiCity, islands, T } from './testWorld';

const opts = { width: 64, height: 40, seed: 321, players: 4, script: 'continents' as const };

/** War human ↔ civilization 1, free grass tile next to the human's warrior. */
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
  const r = relation(s, HUMAN, 1);
  r.met = true;
  r.war = true;
  s.players[HUMAN].visible[target] = 1;
  return { s, warrior, target };
}

const foundFor = (s: GameState, pid: number) => {
  const settler = s.units.find((u) => u.owner === pid && u.type === UnitTypeId.Settler)!;
  s.units = s.units.filter((u) => u !== settler);
  return foundCity(s, pid, settler.tile);
};

describe('loaded units in port', () => {
  it('defend the city instead of being captured without a fight', () => {
    const { s, warrior, target } = battle();
    const city = foundCity(s, 1, target);
    const ship = addUnit(s, 1, UnitTypeId.Galley, target);
    const sword = addUnit(s, 1, UnitTypeId.Swordsman, target);
    sword.carriedBy = ship.id;
    const ev = performAttack(s, warrior, target, []);
    expect(ev.defender).toBe(sword.id);
    expect(city.owner).toBe(1);
  });

  it('loaded civilians are taken over on capture without a ship reference', () => {
    const { s, warrior, target } = battle();
    const city = foundCity(s, 1, target);
    const ship = addUnit(s, 1, UnitTypeId.Galley, target);
    const worker = addUnit(s, 1, UnitTypeId.Worker, target);
    worker.carriedBy = ship.id;
    performAttack(s, warrior, target, []);
    expect(city.owner).toBe(HUMAN);
    expect(s.units.includes(ship)).toBe(false);
    expect(worker.owner).toBe(HUMAN);
    expect(worker.carriedBy).toBeNull();
  });

  it('a ranged attack on a city hits the loaded troops (before: attack without combat)', () => {
    const { s, warrior, target } = battle();
    foundCity(s, 1, target);
    const ship = addUnit(s, 1, UnitTypeId.Galley, target);
    const sword = addUnit(s, 1, UnitTypeId.Swordsman, target);
    sword.carriedBy = ship.id;
    const archer = addUnit(s, HUMAN, UnitTypeId.Archer, warrior.tile);
    expect(attackBlocker(s, archer, target)).toBeNull();
    const ev = performAttack(s, archer, target, []);
    expect(ev.defender).toBe(sword.id);
    expect(ev.dmgDef).toBeGreaterThan(0);
  });
});

describe('elimination', () => {
  it('a civilization without a city is eliminated even if units remain', () => {
    const { s, warrior, target } = battle();
    for (const pid of [HUMAN, 2, 3]) foundFor(s, pid);
    foundCity(s, 1, target);
    s.units = s.units.filter((u) => u.owner !== 1 || u.type !== UnitTypeId.Settler);
    const scout = s.units.find((u) => u.owner === 1 && u.tile !== target)!;
    expect(scout).toBeDefined();
    performAttack(s, warrior, target, []);
    expect(s.players[1].alive).toBe(false);
    expect(s.units.some((u) => u.owner === 1)).toBe(false);
  });

  it('the elimination event names the defeated civilization and its conqueror (for the farewell dialog)', () => {
    const { s, warrior, target } = battle();
    for (const pid of [HUMAN, 2, 3]) foundFor(s, pid);
    foundCity(s, 1, target);
    s.units = s.units.filter((u) => u.owner !== 1 || u.type !== UnitTypeId.Settler);
    const events: TurnEvent[] = [];
    performAttack(s, warrior, target, events);
    const ev = events.find((e) => e.player === HUMAN && e.eliminated === 1);
    expect(ev?.by).toBe(HUMAN);
  });

  it('whoever loses their last settler before the first founding is eliminated at the end of the turn', () => {
    const s = createGame(generateWorld(opts), opts);
    foundFor(s, HUMAN);
    s.units = s.units.filter((u) => !(u.owner === 1 && u.type === UnitTypeId.Settler));
    endTurn(s);
    expect(s.players[1].alive).toBe(false);
  });

  it('without a city but with a settler a civilization stays in the game before the first founding', () => {
    const s = createGame(generateWorld(opts), opts);
    foundFor(s, HUMAN);
    // The AI civilizations found in their turn; what matters here is only that nobody is eliminated before.
    for (const p of s.players) if (!p.barbarian) expect(p.alive).toBe(true);
  });

  it('only one civilization left → conquest victory', () => {
    const s = createGame(generateWorld(opts), opts);
    foundFor(s, HUMAN);
    s.units = s.units.filter((u) => u.owner === HUMAN || s.players[u.owner].barbarian);
    endTurn(s);
    expect(s.winner?.player).toBe(HUMAN);
    expect(s.winner?.type).toBe('conquest');
    expect(checkVictory(s)).toBeNull();
  });

  it('option "without cities and units": a civilization without a city stays as long as it has units', () => {
    const { s, warrior, target } = battle();
    s.options.elimination = 'units';
    for (const pid of [HUMAN, 2, 3]) foundFor(s, pid);
    foundCity(s, 1, target);
    s.units = s.units.filter((u) => u.owner !== 1 || u.type !== UnitTypeId.Settler);
    performAttack(s, warrior, target, []);
    expect(s.cities.some((c) => c.owner === 1)).toBe(false);
    expect(s.players[1].alive).toBe(true);
    // Only without any unit is it eliminated.
    s.units = s.units.filter((u) => u.owner !== 1);
    endTurn(s);
    expect(s.players[1].alive).toBe(false);
  });

  it('save games without foundedCity: city owners count as having founded', () => {
    const s = createGame(generateWorld(opts), opts);
    foundFor(s, HUMAN);
    const data = toSaveData(s);
    for (const p of data.players) delete (p as { foundedCity?: boolean }).foundedCity;
    const back = fromSaveData(data);
    expect(back.players[HUMAN].foundedCity).toBe(true);
    expect(back.players[1].foundedCity).toBe(false);
  });
});

describe('peace treaty', () => {
  it('ships take their cargo along and only sail into coastal cities', () => {
    const s = createGame(generateWorld(opts), opts);
    foundFor(s, HUMAN);
    const home = foundFor(s, 1);
    // Make the home city a coastal city, create a foreign water tile in the human's territory
    s.map.terrain[neighborOf(s.map, home.tile, 0)] = Terrain.Coast;
    const water = s.tileOwner.findIndex((o, i) => o === HUMAN && !s.cities.some((c) => c.tile === i));
    s.map.terrain[water] = Terrain.Coast;
    const r = relation(s, HUMAN, 1);
    r.met = true;
    r.war = true;
    const ship = addUnit(s, 1, UnitTypeId.Galley, water);
    const cargo = addUnit(s, 1, UnitTypeId.Swordsman, water);
    cargo.carriedBy = ship.id;
    makePeace(s, HUMAN, 1, []);
    expect(ship.tile).toBe(home.tile);
    expect(cargo.tile).toBe(ship.tile);
  });

  it('a declaration of war ends an existing alliance', () => {
    const s = createGame(generateWorld(opts), opts);
    const r = relation(s, 1, 2);
    r.met = true;
    r.alliance = true;
    declareWar(s, 1, 2, []);
    expect(r.war).toBe(true);
    expect(r.alliance).toBe(false);
  });
});

describe('naval combat', () => {
  it('a ship moving in takes its cargo along', () => {
    const { s, target } = battle();
    const from = s.units.find((u) => u.owner === HUMAN && u.type === UnitTypeId.Warrior)!.tile;
    s.units = s.units.filter((u) => u.tile !== from || u.owner !== HUMAN);
    s.map.terrain[from] = Terrain.Coast;
    s.map.terrain[target] = Terrain.Coast;
    const transport = addUnit(s, HUMAN, UnitTypeId.Galley, from);
    const passenger = addUnit(s, HUMAN, UnitTypeId.Warrior, from);
    passenger.carriedBy = transport.id;
    const victim = addUnit(s, 1, UnitTypeId.Galley, target);
    victim.hp = 1;
    s.players[HUMAN].visible[target] = 1;
    performAttack(s, transport, target, []);
    expect(s.units.includes(victim)).toBe(false);
    expect(transport.tile).toBe(target);
    expect(passenger.tile).toBe(target);
  });
});

describe('civilization choice', () => {
  it('the human gets the chosen civilization, no AI gets it too', () => {
    const s = createGame(generateWorld(opts), { ...opts, leader: 5 });
    expect(s.players[HUMAN].slot).toBe(5);
    expect(s.players[HUMAN].name).toBe(PERSONAS[5].people);
    const ai = s.players.filter((p) => !p.human && !p.barbarian);
    expect(ai.every((p) => p.slot !== 5 && p.persona === personaOf(p.slot!, p.ruler!))).toBe(true);
    expect(new Set(s.players.filter((p) => !p.barbarian).map((p) => p.slot)).size).toBe(ai.length + 1);
  });

  it('without a choice the AIs keep their previous civilizations (same seeds, same opponents)', () => {
    const s = createGame(generateWorld(opts), opts);
    for (const p of s.players.filter((x) => !x.human && !x.barbarian)) expect(p.persona).toBe(personaFor(opts.seed, p.id - 1));
    expect(s.players[HUMAN].slot).toBeDefined();
  });

  it('slots are deterministic and do not repeat', () => {
    const human = [true, true, false, false, false];
    const a = assignSlots(42, human, [3]);
    expect(a).toEqual(assignSlots(42, human, [3]));
    expect(a[0]).toBe(3);
    expect(new Set(a).size).toBe(a.length);
  });

  it('save game keeps the civilization', () => {
    const s = createGame(generateWorld(opts), { ...opts, leader: 2 });
    expect(fromSaveData(toSaveData(s)).players[HUMAN].slot).toBe(2);
  });
});

describe('raider camps', () => {
  it('an abandoned camp is destroyed when entered (before: it remained)', () => {
    const { s, warrior, target } = battle();
    s.camps.push({ tile: target, timer: 0 });
    const gold = s.players[HUMAN].gold;
    const res = applyCommand(s, HUMAN, { type: 'move', unit: warrior.id, target });
    expect(warrior.tile).toBe(target);
    expect(s.camps.length).toBe(0);
    expect(s.players[HUMAN].gold).toBe(gold + CAMP_REWARD);
    expect(res.events?.some((e) => textOf(e, s, e.player).includes('camp destroyed'))).toBe(true);
  });

  it('does not place new raiders on foreign units in the camp', () => {
    const { s, warrior } = battle();
    s.turn = 21;
    // Camp under the warrior, only mountains around: no free tile to spawn on.
    forEachNeighbor(s.map, warrior.tile, (nb) => { s.map.relief[nb] = Relief.Mountain; });
    s.camps.push({ tile: warrior.tile, timer: 10 });
    s.units = s.units.filter((u) => u.owner !== s.barbarian);
    barbarianTurn(s, [], [], []);
    expect(s.units.some((u) => u.owner === s.barbarian && u.tile === warrior.tile)).toBe(false);
  });
});

describe('air strike at sea', () => {
  it('hits the ship, not the loaded troops', () => {
    const s = islands();
    aiCity(s, T(13, 8));
    const r = relation(s, HUMAN, 1);
    r.met = true;
    r.war = true;
    const sea = T(11, 4);
    s.map.terrain[sea] = Terrain.Coast;
    const ship = addUnit(s, 1, UnitTypeId.Transport, sea);
    const tank = addUnit(s, 1, UnitTypeId.Tank, sea);
    tank.carriedBy = ship.id;
    const b = addUnit(s, HUMAN, UnitTypeId.Bomber, T(10, 1));
    for (const p of s.players) {
      refreshVision(s, p.id);
      p.visible.fill(1);
    }
    const res = applyCommand(s, HUMAN, { type: 'airStrike', unit: b.id, target: sea });
    const hit = res.combats!.find((c) => c.attacker === b.id)!;
    expect(hit.defender).toBe(ship.id);
    expect(tank.hp).toBe(100);
  });
});

describe('diplomatic memory', () => {
  it('fades by 1 towards 0 every MEMORY_FADE turns', () => {
    const s = createGame(generateWorld(opts), opts);
    s.diplomacy.memory = { '1:2': -4, '2:1': 1 };
    s.turn = MEMORY_FADE * 3;
    aiDiplomacy(s, []);
    expect(s.diplomacy.memory['1:2']).toBe(-3);
    expect(s.diplomacy.memory['2:1']).toBeUndefined();
    s.turn++;
    aiDiplomacy(s, []);
    expect(s.diplomacy.memory['1:2']).toBe(-3);
  });
});

describe('trade routes at war', () => {
  it('are destroyed on a declaration of war and do not come back with peace', () => {
    const s = createGame(generateWorld(opts), opts);
    const a = foundFor(s, HUMAN);
    const b = foundFor(s, 1);
    const c = foundFor(s, 2);
    s.routes.push({ from: a.id, to: b.id }, { from: b.id, to: a.id }, { from: a.id, to: c.id });
    for (const [x, y] of [[HUMAN, 1], [HUMAN, 2]]) relation(s, x, y).met = true;
    const events: TurnEvent[] = [];
    declareWar(s, HUMAN, 1, events);
    expect(s.routes).toEqual([{ from: a.id, to: c.id }]);
    expect(events.some((e) => textOf(e, s, e.player).includes('destroyed by the war'))).toBe(true);
    s.turn += 10;
    makePeace(s, HUMAN, 1, []);
    expect(s.routes.length).toBe(1);
  });

  it('a captured city loses its routes to the previous owner while at war', () => {
    const { s, warrior, target } = battle();
    const enemy = foundCity(s, 1, target);
    const home = foundFor(s, 1);
    s.routes.push({ from: home.id, to: enemy.id });
    performAttack(s, warrior, target, []);
    expect(enemy.owner).toBe(HUMAN);
    expect(s.routes.length).toBe(0);
  });
});
