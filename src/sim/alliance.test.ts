import { describe, expect, it } from 'vitest';
import { textOf } from '../i18n/testing';
import { addUnit, applyCommand, CommandError, createGame, HUMAN, refreshVision } from './game';
import { attitude, declareWar, evaluate, execute, relation } from './diplomacy';
import { generateWorld } from './mapgen';
import { UnitTypeId } from './rules/units';
import type { TurnEvent } from './city';

const opts = { width: 64, height: 40, seed: 99, players: 4 };
/** Three AIs (1–3) and one human (0); everyone has met, open borders between 0 and 1. */
function world() {
  const s = createGame(generateWorld(opts), opts);
  for (const [a, b] of [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]]) relation(s, a, b).met = true;
  relation(s, HUMAN, 1).openBorders = true;
  return s;
}

describe('alliances', () => {
  it('only with open borders; share vision afterwards', () => {
    const s = world();
    s.diplomacy.memory['1:0'] = 6; // AI 1 likes the human
    expect(evaluate(s, 2, HUMAN, { kind: 'alliance' }).accept).toBe(false); // no open borders
    const res = applyCommand(s, HUMAN, { type: 'propose', target: 1, proposal: { kind: 'alliance' } });
    expect(res.reply?.accepted).toBe(true);
    expect(relation(s, HUMAN, 1).alliance).toBe(true);
    // A unit of AI 1 makes its surroundings visible to the human.
    const far = s.units.find((u) => u.owner === 1)!;
    refreshVision(s, HUMAN);
    expect(s.players[HUMAN].visible[far.tile]).toBe(1);
  });

  it('alliance case: whoever attacks a partner has both against them; allies cannot be attacked', () => {
    const s = world();
    s.diplomacy.memory['1:0'] = 6;
    applyCommand(s, HUMAN, { type: 'propose', target: 1, proposal: { kind: 'alliance' } });
    const events: TurnEvent[] = [];
    declareWar(s, 2, HUMAN, events);
    expect(relation(s, 2, HUMAN).war).toBe(true);
    expect(relation(s, 2, 1).war).toBe(true);
    expect(events.some((e) => textOf(e, s, e.player).includes('the war as an ally'))).toBe(true);
    expect(() => applyCommand(s, HUMAN, { type: 'declareWar', target: 1 })).toThrow(CommandError);
  });

  it('cancelling is possible but angers the partner', () => {
    const s = world();
    s.diplomacy.memory['1:0'] = 6;
    applyCommand(s, HUMAN, { type: 'propose', target: 1, proposal: { kind: 'alliance' } });
    const before = attitude(s, 1, HUMAN);
    applyCommand(s, HUMAN, { type: 'cancelAlliance', target: 1 });
    expect(relation(s, HUMAN, 1).alliance).toBe(false);
    expect(attitude(s, 1, HUMAN)).toBeLessThan(before);
  });
});

describe('demands', () => {
  it('the AI only yields to a clearly stronger party and is angry afterwards', () => {
    const s = world();
    s.players[2].gold = 200;
    const demand = { kind: 'demand' as const, get: [{ kind: 'gold' as const, amount: 50 }] };
    expect(evaluate(s, 2, HUMAN, demand).accept).toBe(false);
    const home = s.units.find((u) => u.owner === HUMAN)!.tile;
    for (let i = 0; i < 12; i++) addUnit(s, HUMAN, UnitTypeId.Swordsman, home);
    expect(evaluate(s, 2, HUMAN, demand).accept).toBe(true);
    const before = attitude(s, 2, HUMAN);
    execute(s, HUMAN, 2, demand, []);
    expect(s.players[2].gold).toBe(150);
    expect(attitude(s, 2, HUMAN)).toBeLessThan(before);
  });

  it('a rejected demand to a human can mean war', () => {
    let wars = 0;
    for (let seed = 0; seed < 20; seed++) {
      const s = world();
      s.rng = new (s.rng.constructor as new (n: number) => typeof s.rng)(seed);
      s.players[1].persona = { ...s.players[1].persona!, aggression: 1 };
      s.diplomacy.pending.push({ id: 1, from: 1, to: HUMAN, proposal: { kind: 'demand', get: [{ kind: 'gold', amount: 0 }] }, turn: s.turn });
      s.players[HUMAN].gold = 10;
      s.diplomacy.pending[0].proposal = { kind: 'demand', get: [{ kind: 'gold', amount: 5 }] };
      applyCommand(s, HUMAN, { type: 'respond', proposal: 1, accept: false });
      if (relation(s, 1, HUMAN).war) wars++;
    }
    // Probability 60% at full aggression: in 20 cases clearly more than 0 and fewer than 20.
    expect(wars).toBeGreaterThan(5);
    expect(wars).toBeLessThan(20);
  });
});
