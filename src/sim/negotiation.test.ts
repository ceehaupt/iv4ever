import { describe, expect, it } from 'vitest';
import type { TurnEvent } from './city';
import { foundCity } from './city';
import {
  attitude, canGive, counterOffer, type Deal, evaluate, payTributes, peaceTerms, relation,
} from './diplomacy';
import { addUnit, applyCommand, CommandError, createGame, endTurn, type GameState, HUMAN } from './game';
import { tileDistance } from './hex';
import { generateWorld } from './mapgen';
import { BuildingId } from './rules/buildings';
import { TechId } from './rules/techs';
import { isWater, Relief } from './rules/terrain';
import { UnitTypeId } from './rules/units';
import { fromSaveData, toSaveData } from './save';

const opts = { width: 64, height: 40, seed: 321, players: 3, script: 'continents' as const };

/** Free land tile at least 5 tiles from every city. */
function freeSite(s: GameState): number {
  for (let t = 0; t < s.map.terrain.length; t++) {
    if (isWater(s.map.terrain[t]) || s.map.relief[t] === Relief.Mountain || s.tileOwner[t] >= 0) continue;
    if (s.cities.every((c) => tileDistance(s.map, c.tile, t) >= 5)) return t;
  }
  throw new Error('no site');
}

/** Human and AI 1 have met; each has a capital and a second city. */
function world() {
  const s = createGame(generateWorld(opts), opts);
  const found = (pid: number) => {
    const settler = s.units.find((u) => u.owner === pid && u.type === UnitTypeId.Settler)!;
    s.units = s.units.filter((u) => u !== settler);
    return foundCity(s, pid, settler.tile);
  };
  const capital = found(HUMAN);
  const aiCapital = found(1);
  const second = foundCity(s, HUMAN, freeSite(s));
  const aiSecond = foundCity(s, 1, freeSite(s));
  second.size = 4;
  relation(s, HUMAN, 1).met = true;
  for (const p of s.players) p.explored.fill(1);
  return { s, capital, aiCapital, second, aiSecond };
}

/** Make `pid` militarily dominant. */
function army(s: GameState, pid: number, n: number): void {
  const tile = s.cities.find((c) => c.owner === pid)!.tile;
  for (let i = 0; i < n; i++) addUnit(s, pid, UnitTypeId.Swordsman, tile);
}

describe('negotiation table', () => {
  it('cities change hands by treaty – never the capital; units of the old owner go home', () => {
    const { s, capital, second, aiCapital } = world();
    expect(canGive(s, HUMAN, 1, { kind: 'city', city: capital.id })).toBe(false);
    expect(canGive(s, 1, HUMAN, { kind: 'city', city: aiCapital.id })).toBe(false);
    expect(canGive(s, HUMAN, 1, { kind: 'city', city: second.id })).toBe(true);
    const guard = addUnit(s, HUMAN, UnitTypeId.Warrior, second.tile);
    s.players[1].gold = 2000;
    // A generous price: the AI buys.
    const deal: Deal = { kind: 'deal', give: [{ kind: 'city', city: second.id }], get: [{ kind: 'gold', amount: 100 }] };
    expect(evaluate(s, 1, HUMAN, deal).accept).toBe(true);
    applyCommand(s, HUMAN, { type: 'propose', target: 1, proposal: deal });
    expect(second.owner).toBe(1);
    expect(second.size).toBe(4); // ceded, not conquered
    expect(s.tileOwner[second.tile]).toBe(1);
    expect(guard.tile).toBe(capital.tile);
    expect(s.players[HUMAN].gold).toBeGreaterThanOrEqual(100);
  });

  it('tribute is paid every turn until the term ends', () => {
    const { s } = world();
    s.players[HUMAN].gold = 500;
    s.players[1].gold = 0;
    const tribute = { kind: 'goldPerTurn' as const, amount: 10, turns: 10 };
    expect(canGive(s, HUMAN, 1, { ...tribute, turns: 25 })).toBe(false); // only 10/20/30 turns
    expect(canGive(s, HUMAN, 1, tribute)).toBe(true);
    applyCommand(s, HUMAN, { type: 'propose', target: 1, proposal: { kind: 'deal', give: [tribute], get: [] } });
    expect(s.diplomacy.treaties).toEqual([{ from: HUMAN, to: 1, amount: 10, turnsLeft: 10 }]);
    for (let i = 0; i < 10; i++) payTributes(s, []);
    expect(s.players[HUMAN].gold).toBe(400);
    expect(s.players[1].gold).toBe(100);
    expect(s.diplomacy.treaties).toHaveLength(0);
  });

  it('whoever cannot pay or declares war breaks the treaty and loses trust', () => {
    const { s } = world();
    s.diplomacy.treaties.push({ from: HUMAN, to: 1, amount: 50, turnsLeft: 5 });
    s.players[HUMAN].gold = 0;
    const before = attitude(s, 1, HUMAN);
    const events: TurnEvent[] = [];
    payTributes(s, events);
    expect(s.diplomacy.treaties).toHaveLength(0);
    expect(attitude(s, 1, HUMAN)).toBeLessThan(before);
    expect(events.some((e) => e.msg.key === 'event.treatyBroken')).toBe(true);
    // Declaring war on the payee breaks it as well.
    s.diplomacy.treaties.push({ from: HUMAN, to: 1, amount: 5, turnsLeft: 5 });
    const r = applyCommand(s, HUMAN, { type: 'declareWar', target: 1 });
    expect(s.diplomacy.treaties).toHaveLength(0);
    expect(r.events!.some((e) => e.msg.key === 'event.treatyBroken')).toBe(true);
  });

  it('an AI with the upper hand wants compensation for peace and makes a counter-proposal', () => {
    const { s } = world();
    army(s, 1, 12);
    const r = relation(s, HUMAN, 1);
    r.war = true;
    r.since = 0;
    s.turn = 20;
    s.players[HUMAN].gold = 300;
    const plain = evaluate(s, 1, HUMAN, { kind: 'peace' });
    expect(plain.accept).toBe(false);
    const counter = counterOffer(s, 1, HUMAN, { kind: 'peace' })!;
    expect(counter.peace).toBe(true);
    expect(counter.get.length).toBeGreaterThan(0); // what the AI wants from the human
    // Proposing plain peace leaves the counter-proposal as an open offer; accepting it ends the war.
    applyCommand(s, HUMAN, { type: 'propose', target: 1, proposal: { kind: 'peace' } });
    const pending = s.diplomacy.pending.find((p) => p.from === 1 && p.to === HUMAN)!;
    expect(pending.counter).toBe(true);
    const gold = s.players[HUMAN].gold;
    applyCommand(s, HUMAN, { type: 'respond', proposal: pending.id, accept: true });
    expect(r.war).toBe(false);
    const paid = s.players[HUMAN].gold < gold || s.diplomacy.treaties.length > 0 || s.cities.some((c) => c.owner === 1 && c.size === 4);
    expect(paid || counter.get.some((i) => i.kind === 'tech')).toBe(true);
  });

  it('a losing AI accepts peace with terms; the winner states terms itself', () => {
    const { s, aiSecond } = world();
    army(s, HUMAN, 12);
    const r = relation(s, HUMAN, 1);
    r.war = true;
    r.since = 0;
    s.turn = 20;
    const terms: Deal = { kind: 'deal', give: [], get: [{ kind: 'city', city: aiSecond.id }], peace: true };
    expect(evaluate(s, 1, HUMAN, terms).accept).toBe(true);
    const own = peaceTerms(s, HUMAN, 1);
    expect(own.peace).toBe(true);
    expect(own.get.length).toBeGreaterThan(0);
  });

  it('a refused ultimatum means war – in both directions', () => {
    const { s } = world();
    s.players[1].gold = 500;
    const ultimatum: Deal = { kind: 'deal', give: [], get: [{ kind: 'gold', amount: 400 }], ultimatum: true };
    applyCommand(s, HUMAN, { type: 'propose', target: 1, proposal: ultimatum });
    expect(relation(s, HUMAN, 1).war).toBe(true);
    expect(relation(s, HUMAN, 1).aggressor).toBe(HUMAN);
    // The AI's ultimatum, refused by the human.
    const { s: s2 } = world();
    s2.players[HUMAN].gold = 100;
    s2.diplomacy.pending.push({ id: 1, from: 1, to: HUMAN, turn: 0, proposal: { kind: 'deal', give: [], get: [{ kind: 'gold', amount: 50 }], ultimatum: true } });
    applyCommand(s2, HUMAN, { type: 'respond', proposal: 1, accept: false });
    expect(relation(s2, HUMAN, 1).war).toBe(true);
    expect(relation(s2, HUMAN, 1).aggressor).toBe(1);
  });

  it('an ultimatum may only demand; deals are checked before they reach the other side', () => {
    const { s, capital } = world();
    const bad: Deal = { kind: 'deal', give: [{ kind: 'gold', amount: 5 }], get: [], ultimatum: true };
    s.players[HUMAN].gold = 10;
    applyCommand(s, HUMAN, { type: 'propose', target: 1, proposal: bad });
    expect(relation(s, HUMAN, 1).war).toBe(true); // refused (not a demand) – ultimatum consequence
    const { s: s2 } = world();
    s2.players[2].human = true;
    relation(s2, HUMAN, 2).met = true;
    expect(() => applyCommand(s2, HUMAN, { type: 'propose', target: 2, proposal: { kind: 'deal', give: [{ kind: 'city', city: capital.id }], get: [] } }))
      .toThrow(CommandError);
  });

  it('the human answers an AI offer with a counter-proposal', () => {
    const { s } = world();
    s.players[HUMAN].gold = 100;
    s.players[1].gold = 1000;
    s.diplomacy.pending.push({ id: 1, from: 1, to: HUMAN, turn: 0, proposal: { kind: 'deal', give: [], get: [{ kind: 'gold', amount: 80 }] } });
    // Instead of paying 80 for nothing: the AI pays 20 for nothing – refused, but no war (no ultimatum).
    const r = applyCommand(s, HUMAN, { type: 'respond', proposal: 1, accept: false, counter: { kind: 'deal', give: [{ kind: 'gold', amount: 20 }], get: [{ kind: 'gold', amount: 10 }] } });
    expect(r.reply!.accepted).toBe(true);
    expect(s.players[HUMAN].gold).toBe(90);
    expect(s.diplomacy.pending.some((p) => p.id === 1)).toBe(false);
    expect(relation(s, HUMAN, 1).war).toBe(false);
  });

  it('treaties survive saving; old save games get none', () => {
    const { s } = world();
    s.diplomacy.treaties.push({ from: HUMAN, to: 1, amount: 7, turnsLeft: 3 });
    const back = fromSaveData(toSaveData(s));
    expect(back.diplomacy.treaties).toEqual([{ from: HUMAN, to: 1, amount: 7, turnsLeft: 3 }]);
    const old = toSaveData(s) as unknown as { version: number; diplomacy: { treaties?: unknown } };
    old.version = 16;
    delete old.diplomacy.treaties;
    expect(fromSaveData(old as never).diplomacy.treaties).toEqual([]);
    expect(s.cities.find((c) => c.owner === HUMAN)!.buildings).toContain(BuildingId.Palace);
  });
});

describe('asking for the price', () => {
  it('"Propose trade" with nothing offered is a request: the AI names its price instead of taking offence', () => {
    const s = createGame(generateWorld(opts), opts);
    relation(s, HUMAN, 1).met = true;
    s.players[1].techs[TechId.Mining] = 1;
    s.players[HUMAN].techs[TechId.Mining] = 0;
    s.players[HUMAN].gold = 500;
    const ask: Deal = { kind: 'deal', give: [], get: [{ kind: 'tech', tech: TechId.Mining }], request: true };
    expect(canGive(s, 1, HUMAN, ask.get[0])).toBe(true);
    const before = attitude(s, 1, HUMAN);
    applyCommand(s, HUMAN, { type: 'propose', target: 1, proposal: ask });
    expect(attitude(s, 1, HUMAN)).toBe(before);
    const counter = s.diplomacy.pending.find((p) => p.from === 1 && p.counter)!;
    expect(counter).toBeDefined();
    const d = counter.proposal as Deal;
    expect(d.give).toEqual(ask.get);
    expect(d.get.length).toBeGreaterThan(0);
  });
});

describe('end of a negotiation', () => {
  it('a counter-proposal is replaced by a new proposal and expires with the turn', () => {
    const s = createGame(generateWorld(opts), opts);
    relation(s, HUMAN, 1).met = true;
    s.players[1].techs[TechId.Mining] = 1;
    s.players[HUMAN].techs[TechId.Mining] = 0;
    s.players[HUMAN].gold = 500;
    const ask: Deal = { kind: 'deal', give: [], get: [{ kind: 'tech', tech: TechId.Mining }], request: true };
    applyCommand(s, HUMAN, { type: 'propose', target: 1, proposal: ask });
    applyCommand(s, HUMAN, { type: 'propose', target: 1, proposal: ask });
    expect(s.diplomacy.pending.filter((p) => p.from === 1 && p.counter)).toHaveLength(1);
    // The AI's own offers are not affected by the negotiation.
    s.diplomacy.pending.push({ id: 99, from: 1, to: HUMAN, turn: s.turn, proposal: { kind: 'openBorders' } });
    endTurn(s);
    expect(s.diplomacy.pending.some((p) => p.counter)).toBe(false);
    expect(s.diplomacy.pending.some((p) => p.id === 99)).toBe(true);
  });
});
