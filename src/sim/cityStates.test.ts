import { describe, expect, it } from 'vitest';
import type { TurnEvent } from './city';
import { cityStatesTurn, cityStateStatus, influenceOf, updateAlly } from './cityStates';
import { declareWar, makePeace, relation } from './diplomacy';
import { applyCommand, CommandError, createGame, endTurn, type GameState, HUMAN } from './game';
import { generateWorld } from './mapgen';
import { fromSaveData, toSaveData } from './save';
import { CITY_STATE_BONUS, giftInfluence, INFLUENCE_MIN, QUEST_REWARD, WAR_PENALTY_OTHERS } from './rules/cityStates';
import { UnitTypeId } from './rules/units';
import { checkVictory } from './victory';
import { captureCity, razeCamp } from './war';

const options = (cityStates?: number) => ({ width: 64, height: 40, seed: 321, players: 4, script: 'continents' as const, ...(cityStates ? { cityStates } : {}) });
function game(cityStates = 4): GameState {
  const o = options(cityStates);
  return createGame(generateWorld(o), o);
}
const cityStatesOf = (s: GameState) => s.players.filter((p) => p.cityState);
const meet = (s: GameState, a: number, b: number) => {
  const r = relation(s, a, b);
  r.met = true;
  r.since = s.turn;
};
const out = () => ({ events: [] as TurnEvent[], combats: [], moves: [] });

describe('city-states', () => {
  it('are separate players with one city each and leave the world unchanged', () => {
    const plain = generateWorld(options());
    const s = game(4);
    const world = generateWorld(options(4));
    expect(world.map.terrain).toEqual(plain.map.terrain);
    expect(world.starts).toEqual(plain.starts);
    const cs = cityStatesOf(s);
    expect(cs).toHaveLength(4);
    expect(cs.every((p) => p.id > s.barbarian && !p.persona && !p.barbarian)).toBe(true);
    for (const p of cs) {
      const cities = s.cities.filter((c) => c.owner === p.id);
      expect(cities).toHaveLength(1);
      expect(cities[0].name).toBe(p.name);
      expect(s.units.filter((u) => u.owner === p.id && u.type === UnitTypeId.Warrior)).toHaveLength(2);
      for (const start of s.starts) expect(Math.abs(start - cities[0].tile)).toBeGreaterThan(0);
    }
    const colors = s.players.filter((p) => !p.barbarian).map((p) => p.color);
    expect(new Set(colors).size).toBe(colors.length);
    expect(new Set(cs.map((p) => p.name)).size).toBe(4);
  });

  it('are off unless chosen', () => {
    expect(cityStatesOf(game(0))).toHaveLength(0);
  });

  it('gold gifts bring influence; the most influence from 60 on makes the ally', () => {
    const s = game();
    const [cs] = cityStatesOf(s);
    meet(s, HUMAN, cs.id);
    s.players[HUMAN].gold = 1000;
    applyCommand(s, HUMAN, { type: 'giftGold', target: cs.id, amount: 100 });
    expect(influenceOf(s, cs.id, HUMAN)).toBe(giftInfluence(100, s.turn));
    expect(cityStateStatus(s, cs.id, HUMAN)).toBe('friend');
    expect(s.players[HUMAN].gold).toBe(900);
    expect(cs.gold).toBe(100);
    applyCommand(s, HUMAN, { type: 'giftGold', target: cs.id, amount: 100 });
    expect(cityStateStatus(s, cs.id, HUMAN)).toBe('ally');
    // Another civilization outbids: the alliance changes hands.
    cs.cityState!.influence[1] = influenceOf(s, cs.id, HUMAN) + 1;
    const events: TurnEvent[] = [];
    updateAlly(s, cs.id, events);
    expect(cs.cityState!.ally).toBe(1);
    expect(events.map((e) => [e.player, e.msg.key])).toEqual([[HUMAN, 'event.cityStateAllyLost'], [1, 'event.cityStateAlly']]);
  });

  it('only accept gifts and peace', () => {
    const s = game();
    const [cs] = cityStatesOf(s);
    s.players[HUMAN].gold = 40;
    expect(() => applyCommand(s, HUMAN, { type: 'giftGold', target: cs.id, amount: 30 })).toThrow(CommandError); // not met
    meet(s, HUMAN, cs.id);
    expect(() => applyCommand(s, HUMAN, { type: 'giftGold', target: cs.id, amount: 10 })).toThrow(CommandError);
    expect(() => applyCommand(s, HUMAN, { type: 'giftGold', target: cs.id, amount: 50 })).toThrow(CommandError);
    expect(() => applyCommand(s, HUMAN, { type: 'giftGold', target: 1, amount: 30 })).toThrow(CommandError); // no city-state
    expect(() => applyCommand(s, HUMAN, { type: 'propose', target: cs.id, proposal: { kind: 'openBorders' } })).toThrow(CommandError);
  });

  it('friends and the ally receive the bonus of the kind', () => {
    const s = game();
    const [cs] = cityStatesOf(s);
    const settler = s.units.find((u) => u.owner === HUMAN && u.type === UnitTypeId.Settler)!;
    const founded = applyCommand(s, HUMAN, { type: 'found', unit: settler.id }).foundedCity;
    const capital = s.cities.find((c) => c.id === founded)!;
    meet(s, HUMAN, cs.id);
    cs.cityState!.kind = 'merchant';
    cs.cityState!.influence[HUMAN] = 101;
    updateAlly(s, cs.id, []);
    const gold = s.players[HUMAN].gold;
    cityStatesTurn(s, out());
    expect(s.players[HUMAN].gold - gold).toBe(CITY_STATE_BONUS.merchant.ally.gold);
    cs.cityState!.kind = 'artisan';
    cs.cityState!.influence[HUMAN] = 40;
    updateAlly(s, cs.id, []);
    const culture = capital.culture;
    cityStatesTurn(s, out());
    expect(capital.culture - culture).toBe(CITY_STATE_BONUS.artisan.friend.culture);
  });

  it('a declaration of war angers the city-state and makes the others wary', () => {
    const s = game();
    const [a, b] = cityStatesOf(s);
    meet(s, HUMAN, a.id);
    meet(s, HUMAN, b.id);
    b.cityState!.influence[HUMAN] = 20;
    applyCommand(s, HUMAN, { type: 'declareWar', target: a.id });
    expect(influenceOf(s, a.id, HUMAN)).toBe(INFLUENCE_MIN);
    expect(influenceOf(s, b.id, HUMAN)).toBe(20 - WAR_PENALTY_OTHERS);
    expect(cityStateStatus(s, a.id, HUMAN)).toBe('angry');
    // Peace only after a few turns.
    const early = applyCommand(s, HUMAN, { type: 'propose', target: a.id, proposal: { kind: 'peace' } });
    expect(early.reply?.accepted).toBe(false);
    s.turn += 8;
    expect(applyCommand(s, HUMAN, { type: 'propose', target: a.id, proposal: { kind: 'peace' } }).reply?.accepted).toBe(true);
  });

  it('fights the wars of its ally and makes peace with it', () => {
    const s = game();
    const [cs] = cityStatesOf(s);
    meet(s, HUMAN, cs.id);
    meet(s, 1, cs.id);
    meet(s, HUMAN, 1);
    cs.cityState!.influence[HUMAN] = 100;
    updateAlly(s, cs.id, []);
    declareWar(s, HUMAN, 1, []);
    cityStatesTurn(s, out());
    expect(relation(s, cs.id, 1).war).toBe(true);
    // At its ally's side it refuses peace.
    s.turn += 20;
    expect(applyCommand(s, 1, { type: 'propose', target: cs.id, proposal: { kind: 'peace' } }).reply?.accepted).toBe(false);
    makePeace(s, HUMAN, 1, []);
    cityStatesTurn(s, out());
    expect(relation(s, cs.id, 1).war).toBe(false);
  });

  it('rewards the civilization that destroys the raider camp it asked about', () => {
    const s = game();
    const [cs] = cityStatesOf(s);
    meet(s, HUMAN, cs.id);
    const tile = s.cities.find((c) => c.owner === cs.id)!.tile + 3;
    s.camps.push({ tile, timer: 0 });
    cs.cityState!.quest = { kind: 'camp', tile, until: s.turn + 30 };
    const events: TurnEvent[] = [];
    razeCamp(s, HUMAN, tile, events);
    expect(influenceOf(s, cs.id, HUMAN)).toBe(QUEST_REWARD);
    expect(cs.cityState!.quest).toBeNull();
    expect(events.some((e) => e.player === HUMAN && e.msg.key === 'event.cityStateQuestDone')).toBe(true);
  });

  it('a conquered city-state is gone and city-states never stand in the way of a conquest victory', () => {
    const s = game();
    const [a, b] = cityStatesOf(s);
    meet(s, HUMAN, b.id);
    b.cityState!.influence[HUMAN] = 50;
    const city = s.cities.find((c) => c.owner === a.id)!;
    captureCity(s, city, HUMAN, []);
    expect(a.alive).toBe(false);
    expect(influenceOf(s, b.id, HUMAN)).toBe(25);
    for (const p of s.players) if (p.id !== HUMAN && !p.cityState && !p.barbarian) p.alive = false;
    expect(checkVictory(s)).toMatchObject({ player: HUMAN, type: 'conquest' });
  });

  it('survive saving and loading', () => {
    const s = game();
    const [cs] = cityStatesOf(s);
    cs.cityState!.influence[HUMAN] = 42;
    cs.cityState!.quest = { kind: 'route', until: 30 };
    const loaded = fromSaveData(structuredClone(toSaveData(s)));
    expect(loaded.players[cs.id].cityState).toEqual(cs.cityState);
    expect(loaded.players[cs.id].persona).toBeUndefined();
  });

  it('take part in an AI game', () => {
    const o = { ...options(4), humans: 0 };
    const s = createGame(generateWorld(o), o);
    const keys = new Set<string>();
    for (let t = 0; t < 120 && !s.winner; t++) for (const e of endTurn(s).events) keys.add(e.msg.key);
    const cs = cityStatesOf(s);
    expect(cs.filter((p) => p.alive).length).toBeGreaterThan(0);
    for (const p of cs.filter((x) => x.alive)) {
      expect(s.cities.filter((c) => c.owner === p.id).length).toBeLessThanOrEqual(1);
      expect(p.techs.reduce((x, y) => x + y, 0)).toBeGreaterThan(5);
    }
    expect(keys.has('event.cityStateQuest')).toBe(true);
    // Raiders and city-states keep their own units.
    expect(s.units.every((u) => s.players[u.owner].alive)).toBe(true);
  });
});
