import { describe, expect, it } from 'vitest';
import { createGame } from '../sim/game';
import { generateWorld } from '../sim/mapgen';
import { fromSaveData, SAVE_VERSION, toSaveData } from '../sim/save';
import { decodeSave, encodeSave } from '../sim/saveCodec';
import { UnitTypeId } from '../sim/rules/units';
import { GameSession } from './session';
import { buildView } from './view';
import { applyViewDelta, diffView } from '../net/viewDelta';

const options = { width: 48, height: 30, seed: 77, players: 3, humans: 2 };
const ctx = { mode: 'online' as const, humans: [0, 1], waitingFor: [0, 1] };
const make = () => new GameSession(createGame(generateWorld(options), options), 'online');

describe('saved event history', () => {
  it('retains commands and turn events once, without leaking another player’s history', () => {
    const session = make(), s = session.state;
    const before = buildView(s, 0, ctx);
    const settler = s.units.find((u) => u.owner === 0 && u.type === UnitTypeId.Settler)!;
    session.command(0, { type: 'found', unit: settler.id });
    expect(s.history.filter((e) => e.msg.key === 'event.cityFounded')).toHaveLength(1);
    expect(s.history.find((e) => e.msg.key === 'event.cityFounded')?.turn).toBe(1);
    const after = buildView(s, 0, ctx);
    const delta = diffView(before, after);
    expect(delta.history).toMatchObject({ from: 1, entries: [{ msg: { key: 'event.cityFounded' } }] });
    expect(applyViewDelta(before, delta)).toEqual(after);
    expect(diffView(after, after).history.entries).toEqual([]);
    expect(buildView(s, 1, ctx).history.every((e) => e.player === 1)).toBe(true);
    expect(buildView(s, 1, ctx).history.some((e) => e.msg.key === 'event.cityFounded')).toBe(false);
    session.endTurn(0);
    const result = session.endTurn(1);
    if (result.kind !== 'round') throw new Error('Expected round');
    expect(s.history.length).toBe(4 + result.res.events.length);
    const restored = fromSaveData(decodeSave(encodeSave(toSaveData(s))));
    expect(restored.history).toEqual(s.history);
    expect(buildView(restored, 0, ctx).history).toEqual(buildView(s, 0, ctx).history);
  });

  it('migrates older saves with an empty log and records subsequent events', () => {
    const data = toSaveData(make().state);
    data.version = 12;
    delete (data as Partial<typeof data>).history;
    const restored = fromSaveData(data);
    expect(restored.history).toEqual([]);
    const session = new GameSession(restored, 'online');
    session.command(0, { type: 'found', unit: restored.units.find((u) => u.owner === 0 && u.type === UnitTypeId.Settler)!.id });
    expect(restored.history[0].msg.key).toBe('event.cityFounded');
  });

  it('preserves villages when adding history to a version 13 save', () => {
    const data = toSaveData(make().state);
    data.version = 13;
    const villages = data.villages.slice();
    expect(villages.length).toBeGreaterThan(0);
    delete (data as Partial<typeof data>).history;
    const restored = fromSaveData(data);
    expect(restored.history).toEqual([]);
    expect(restored.villages).toEqual(villages);
    expect(toSaveData(restored).version).toBe(SAVE_VERSION);
  });

  it('preserves history from development version 13 saves without villages', () => {
    const data = toSaveData(make().state);
    data.version = 13;
    const history = structuredClone(data.history);
    delete (data as Partial<typeof data>).villages;
    const restored = fromSaveData(data);
    expect(restored.history).toEqual(history);
    expect(restored.villages).toEqual([]);
  });
});
