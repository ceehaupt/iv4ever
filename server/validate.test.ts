import { describe, expect, it } from 'vitest';
import { applyCommand, CommandError, createGame, endTurn } from '../src/sim/game';
import { generateWorld } from '../src/sim/mapgen';
import { stateHash } from '../src/sim/hash';
import { Rng } from '../src/sim/rng';
import { validCommand, validOptions } from './validate';

const opts = { width: 48, height: 30, seed: 31, players: 3, humans: 2, mode: 'online' as const };

const TYPES = ['move', 'fortify', 'skip', 'sentry', 'wake', 'explore', 'automate', 'disband', 'found', 'build', 'unqueue',
  'toggleTile', 'setRate', 'work', 'research', 'attack', 'award', 'load', 'declareWar', 'propose', 'respond',
  'cancelAlliance', 'airStrike', 'spreadReligion', 'foundReligion', 'rebase', 'setDoctrine', 'establishRoute', 'pillage', 'bogus'];

describe('input validation', () => {
  it('random commands: only well-formed ones reach the simulation, which throws at most CommandError', () => {
    const s = createGame(generateWorld(opts), opts);
    for (let t = 0; t < 5; t++) endTurn(s);
    const rng = new Rng(4242);
    const n = s.map.width * s.map.height;
    const ids = () => [...s.units.map((u) => u.id), ...s.cities.map((c) => c.id)];
    const value = (): unknown => {
      const r = rng.next();
      if (r < 0.35) {
        const pool = ids();
        return pool[Math.floor(rng.next() * pool.length)] ?? 0;
      }
      if (r < 0.55) return Math.floor(rng.next() * n);
      if (r < 0.65) return -1;
      if (r < 0.7) return 1.5;
      if (r < 0.75) return 'x';
      if (r < 0.8) return null;
      if (r < 0.85) return { kind: ['unit', 'building', 'process'][Math.floor(rng.next() * 3)], id: Math.floor(rng.next() * 40) };
      if (r < 0.9) return { kind: 'trade', give: [{ kind: 'gold', amount: 5 }], get: [{ kind: 'tech', tech: 1 }] };
      if (r < 0.95) return rng.next() < 0.5;
      return ['farm', 'road', 'pilgrimage', 'nope'][Math.floor(rng.next() * 4)];
    };
    let accepted = 0;
    for (let i = 0; i < 3000; i++) {
      const raw: Record<string, unknown> = { type: TYPES[Math.floor(rng.next() * TYPES.length)] };
      for (const k of ['unit', 'city', 'target', 'item', 'append', 'index', 'tile', 'rate', 'job', 'tech', 'award', 'proposal', 'accept', 'tenet', 'doctrine']) {
        if (rng.next() < 0.6) raw[k] = value();
      }
      const cmd = validCommand(raw, n, s.players.length);
      if (!cmd) continue;
      accepted++;
      const player = Math.floor(rng.next() * 2);
      const before = stateHash(s);
      try {
        applyCommand(s, player, cmd);
      } catch (e) {
        if (!(e instanceof CommandError)) throw new Error(`${JSON.stringify(cmd)}: ${String(e)}`);
        // Rejected commands leave the state unchanged.
        expect(stateHash(s), JSON.stringify(cmd)).toBe(before);
      }
    }
    expect(accepted).toBeGreaterThan(200);
  });

  it('build orders: conversions only with a known index', () => {
    const build = (item: unknown) => validCommand({ type: 'build', city: 1, item, append: false }, 100, 2);
    expect(build({ kind: 'process', id: 2 })).toEqual({ type: 'build', city: 1, item: { kind: 'process', id: 2 }, append: false });
    expect(build({ kind: 'process', id: 3 })).toBeNull();
    expect(build({ kind: 'magic', id: 0 })).toBeNull();
  });

  it('game settings: only known map sizes, the server sets seed and mode', () => {
    const ok = { width: 64, height: 40, seed: 5, players: 4, script: 'pangaea', seaLevel: 'low', climate: 'warm', difficulty: 'hard' };
    expect(validOptions(ok)).toMatchObject({ width: 64, height: 40, seed: 0, players: 4, mode: 'online', elimination: 'cities' });
    expect(validOptions({ ...ok, width: 999 })).toBeNull();
    expect(validOptions({ ...ok, players: 5 })).toBeNull();
    expect(validOptions({ ...ok, script: 'flat' })).toBeNull();
    expect(validOptions(ok)).toMatchObject({ resources: 'normal' });
    expect(validOptions({ ...ok, resources: 'high' })).toMatchObject({ resources: 'high' });
    expect(validOptions({ ...ok, resources: 'unlimited' })).toBeNull();
  });

  it('city-states: only offered counts; gifts need a positive whole amount', () => {
    const ok = { width: 64, height: 40, seed: 5, players: 4, script: 'pangaea', seaLevel: 'low', climate: 'warm', difficulty: 'hard' };
    expect(validOptions({ ...ok, cityStates: 6 })).toMatchObject({ cityStates: 6 });
    expect(validOptions(ok)?.cityStates ?? 0).toBe(0);
    expect(validOptions({ ...ok, cityStates: 7 })).toBeNull();
    expect(validOptions({ ...ok, cityStates: 99 })).toBeNull();
    expect(validCommand({ type: 'giftGold', target: 5, amount: 100 }, 100, 8)).toEqual({ type: 'giftGold', target: 5, amount: 100 });
    expect(validCommand({ type: 'giftGold', target: 5, amount: -100 }, 100, 8)).toBeNull();
    expect(validCommand({ type: 'giftGold', target: 5, amount: 1.5 }, 100, 8)).toBeNull();
    expect(validCommand({ type: 'giftGold', target: 9, amount: 100 }, 100, 8)).toBeNull();
  });
});
