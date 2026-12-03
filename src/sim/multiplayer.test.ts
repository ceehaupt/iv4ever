import { describe, expect, it } from 'vitest';
import { partsOf, textOf } from '../i18n/testing';
import { leaderOfName } from '../i18n/render';
import { PERSONAS } from './rules/leaders';
import { applyCommand, type Command, CommandError, createGame, endTurn, type GameState, handOverToAi } from './game';
import { generateWorld } from './mapgen';
import { declareWar, makePeace, relation } from './diplomacy';
import type { TurnEvent } from './city';
import { UnitTypeId } from './rules/units';
import { toSaveData } from './save';

const opts = { width: 64, height: 40, seed: 2024, players: 4, humans: 2, mode: 'online' as const };

function fresh(): GameState {
  return createGame(generateWorld(opts), opts);
}

/** Same command sequence on two separate states (determinism: crash reports and save games reproducible). */
function replay(actions: (s: GameState) => [number, Command][], turns: number): [GameState, GameState] {
  const a = fresh();
  const b = fresh();
  for (let t = 0; t < turns; t++) {
    for (const s of [a, b]) {
      for (const [player, cmd] of actions(s)) {
        try {
          applyCommand(s, player, cmd);
        } catch (e) {
          if (!(e instanceof CommandError)) throw e;
        }
      }
      endTurn(s);
    }
  }
  return [a, b];
}

describe('multiplayer', () => {
  it('creates several human players', () => {
    const s = fresh();
    expect(s.players.filter((p) => p.human).map((p) => p.id)).toEqual([0, 1]);
    expect(s.players[0].name).toBe(`Player 1 (${PERSONAS[s.players[0].slot!].people})`);
  });

  it('determinism: the same commands yield the same state', () => {
    const actions = (s: GameState): [number, Command][] => {
      const out: [number, Command][] = [];
      for (const h of [0, 1]) {
        const settler = s.units.find((u) => u.owner === h && u.type === UnitTypeId.Settler);
        if (settler) out.push([h, { type: 'found', unit: settler.id }]);
        for (const c of s.cities.filter((x) => x.owner === h && !x.queue.length)) {
          out.push([h, { type: 'build', city: c.id, item: { kind: 'unit', id: UnitTypeId.Warrior }, append: false }]);
        }
        const scout = s.units.find((u) => u.owner === h && u.type === UnitTypeId.Scout && u.moves > 0);
        if (scout) out.push([h, { type: 'move', unit: scout.id, target: (scout.tile + 3) % s.map.terrain.length }]);
      }
      return out;
    };
    const [a, b] = replay(actions, 25);
    const da = toSaveData(a);
    const db = toSaveData(b);
    expect(da.units).toEqual(db.units);
    expect(da.cities).toEqual(db.cities);
    expect(da.rngState).toBe(db.rngState);
    expect(a.cities.some((c) => c.owner === 1)).toBe(true);
  });

  it('offers between humans wait for an answer', () => {
    const s = fresh();
    relation(s, 0, 1).met = true;
    s.players[0].gold = 50;
    applyCommand(s, 0, { type: 'propose', target: 1, proposal: { kind: 'trade', give: [{ kind: 'gold', amount: 30 }], get: [] } });
    const pending = s.diplomacy.pending.find((p) => p.to === 1)!;
    expect(pending).toBeDefined();
    applyCommand(s, 1, { type: 'respond', proposal: pending.id, accept: true });
    expect(s.players[0].gold).toBe(20);
    expect(s.players[1].gold).toBe(30);
  });

  it('event texts address only the respective recipient as "You"', () => {
    const s = fresh();
    const [a, b] = [s.players[0], s.players[1]];
    relation(s, 0, 1).met = true;
    const events: TurnEvent[] = [];
    declareWar(s, 0, 1, events);
    makePeace(s, 0, 1, events);
    const textFor = (p: number) => events.filter((e) => e.player === p).map((e) => textOf(e, s, p));
    expect(textFor(0)).toEqual([`You declare war on ${leaderOfName(partsOf(b))}!`, `Peace between you and ${leaderOfName(partsOf(b))}`]);
    expect(textFor(1)).toEqual([`${leaderOfName(partsOf(a))} declares war on you!`, `Peace between ${leaderOfName(partsOf(a))} and you`]);
  });

  it('if a human leaves the game, the AI takes over – deterministically', () => {
    const run = () => {
      const s = fresh();
      for (let t = 0; t < 5; t++) endTurn(s);
      handOverToAi(s, 1);
      for (let t = 0; t < 20; t++) endTurn(s);
      return s;
    };
    const a = run();
    const b = run();
    expect(a.players[1].human).toBe(false);
    expect(a.players[1].persona).toBeDefined();
    // The AI has kept playing with the civilization (e.g. founded a city).
    expect(a.cities.some((c) => c.owner === 1)).toBe(true);
    expect(toSaveData(a).units).toEqual(toSaveData(b).units);
    expect(a.rng.getState()).toBe(b.rng.getState());
  });
});
