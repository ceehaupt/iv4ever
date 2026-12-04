import { describe, expect, it } from 'vitest';
import { textOf } from '../i18n/testing';
import { barbarianTurn } from './barbarians';
import type { TurnEvent } from './city';
import { relation } from './diplomacy';
import { addUnit, applyCommand, CommandError, createGame, type GameState, HUMAN } from './game';
import { neighborOf } from './hex';
import { generateWorld } from './mapgen';
import { aiTurn } from './ai';
import { canPillage, PILLAGE_GOLD_IMPROVEMENT, PILLAGE_GOLD_ROAD, PILLAGE_HEAL, pillageBlocker } from './pillage';
import { Improvement } from './rules/improvements';
import { Feature, Relief, Terrain } from './rules/terrain';
import { MOVE_SCALE, UNIT_TYPES, UnitTypeId } from './rules/units';

const opts = { width: 64, height: 40, seed: 321, players: 4, script: 'continents' as const };

/** A flat land tile next to the human warrior, owned by player 1, with a mine and a road; the warrior stands on it. */
function raid(): { s: GameState; warrior: ReturnType<typeof addUnit>; tile: number } {
  const s = createGame(generateWorld(opts), opts);
  const warrior = s.units.find((u) => u.owner === HUMAN && u.type === UnitTypeId.Warrior)!;
  let tile = -1;
  for (let d = 0; d < 6 && tile < 0; d++) {
    const n = neighborOf(s.map, warrior.tile, d);
    if (n >= 0 && !s.cities.some((c) => c.tile === n)) tile = n;
  }
  s.map.terrain[tile] = Terrain.Grassland;
  s.map.relief[tile] = Relief.Hill;
  s.map.feature[tile] = Feature.None;
  s.map.improvement[tile] = Improvement.Mine;
  s.map.road[tile] = 1;
  s.tileOwner[tile] = 1;
  warrior.tile = tile;
  return { s, warrior, tile };
}

function war(s: GameState, a: number, b: number): void {
  const r = relation(s, a, b);
  r.met = true;
  r.war = true;
}

const refused = (s: GameState, u: number) => {
  try {
    applyCommand(s, HUMAN, { type: 'pillage', unit: u });
  } catch (e) {
    if (e instanceof CommandError) return textOf(e.msg, s, HUMAN);
    throw e;
  }
  return null;
};

describe('pillaging', () => {
  it('only land combat units can pillage', () => {
    for (const [type, t] of UNIT_TYPES.entries()) {
      expect(canPillage(type), t.key).toBe(t.strength > 0 && t.cls !== 'civil' && !t.canWork && !t.naval && !t.air);
    }
    expect(canPillage(UnitTypeId.Warrior)).toBe(true);
    expect(canPillage(UnitTypeId.Worker)).toBe(false);
  });

  it('needs war: at peace the command is refused (the UI declares war first)', () => {
    const { s, warrior, tile } = raid();
    relation(s, HUMAN, 1).met = true;
    expect(refused(s, warrior.id)).toMatch(/declare war first/);
    expect(s.map.improvement[tile]).toBe(Improvement.Mine);
  });

  it('destroys the improvement first, then the road – with loot, healing and the rest of the turn', () => {
    const { s, warrior, tile } = raid();
    war(s, HUMAN, 1);
    warrior.hp = 50;
    const gold = s.players[HUMAN].gold;
    const r = applyCommand(s, HUMAN, { type: 'pillage', unit: warrior.id });
    expect(s.map.improvement[tile]).toBe(Improvement.None);
    expect(s.map.road[tile]).toBe(1);
    expect(s.players[HUMAN].gold).toBe(gold + PILLAGE_GOLD_IMPROVEMENT);
    expect(warrior.hp).toBe(50 + PILLAGE_HEAL);
    expect(warrior.moves).toBe(0);
    // Both sides learn about it.
    const victim = r.events!.find((e) => e.player === 1)!;
    expect(textOf(victim.msg, s, 1)).toMatch(/pillaged your Mine/);
    expect(r.events!.some((e) => e.player === HUMAN)).toBe(true);
    // Without moves nothing more this turn; next turn the road.
    expect(refused(s, warrior.id)).toMatch(/move/i);
    warrior.moves = UNIT_TYPES[warrior.type].moves * MOVE_SCALE;
    applyCommand(s, HUMAN, { type: 'pillage', unit: warrior.id });
    expect(s.map.road[tile]).toBe(0);
    expect(s.players[HUMAN].gold).toBe(gold + PILLAGE_GOLD_IMPROVEMENT + PILLAGE_GOLD_ROAD);
    warrior.moves = UNIT_TYPES[warrior.type].moves * MOVE_SCALE;
    expect(refused(s, warrior.id)).toMatch(/Nothing to pillage/);
  });

  it('not in own or unclaimed territory, not in cities, not by workers', () => {
    const { s, warrior, tile } = raid();
    war(s, HUMAN, 1);
    s.tileOwner[tile] = HUMAN;
    expect(refused(s, warrior.id)).toMatch(/foreign territory/);
    s.tileOwner[tile] = -1;
    expect(refused(s, warrior.id)).toMatch(/foreign territory/);
    s.tileOwner[tile] = 1;
    const worker = addUnit(s, HUMAN, UnitTypeId.Worker, tile);
    expect(refused(s, worker.id)).toMatch(/combat units/);
    const settler = s.units.find((u) => u.owner === 1 && u.type === UnitTypeId.Settler)!;
    applyCommand(s, 1, { type: 'found', unit: settler.id });
    const city = s.cities.find((c) => c.owner === 1)!;
    warrior.tile = city.tile;
    expect(s.map.road[city.tile]).toBe(1);
    expect(pillageBlocker(s, warrior)).not.toBeNull();
    expect(refused(s, warrior.id)).toMatch(/Cities/);
  });

  it('raiders without a worthwhile target pillage the land they stand on', () => {
    const { s, warrior, tile } = raid();
    s.units = s.units.filter((u) => u !== warrior && u.owner === s.barbarian);
    s.cities = [];
    s.tileOwner[tile] = HUMAN;
    const raider = addUnit(s, s.barbarian, UnitTypeId.Warrior, tile);
    s.turn = 40;
    const events: TurnEvent[] = [];
    barbarianTurn(s, events, [], []);
    expect(s.units.includes(raider)).toBe(true);
    expect(s.map.improvement[tile]).toBe(Improvement.None);
    expect(events.some((e) => e.player === HUMAN && textOf(e.msg, s, HUMAN).includes('pillaged your Mine'))).toBe(true);
  });

  it('the AI pillages enemy land it stands on when there is nothing to attack', () => {
    const { s, tile } = raid();
    s.units = []; // nothing to attack nearby
    s.tileOwner[tile] = HUMAN;
    war(s, HUMAN, 1);
    const ai = addUnit(s, 1, UnitTypeId.Warrior, tile);
    aiTurn(s, { moves: [], combats: [], events: [] });
    expect(ai.tile).toBe(tile);
    expect(s.map.improvement[tile]).toBe(Improvement.None);
  });
});
