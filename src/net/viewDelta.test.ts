import { describe, expect, it } from 'vitest';
import { applyCommand, createGame, endTurn } from '../sim/game';
import { UnitTypeId } from '../sim/rules/units';
import { generateWorld } from '../sim/mapgen';
import { buildView } from '../host/view';
import { applyViewDelta, diffView } from './viewDelta';
import { decodeWire, encodeWire } from './wire';
import type { ServerMsg } from '../protocol';

const opts = { width: 48, height: 30, seed: 9, players: 3, humans: 1 };
const ctx = { mode: 'single' as const, humans: [0], waitingFor: [] };

describe('view as a difference', () => {
  it('applying the difference yields exactly the new view', () => {
    const s = createGame(generateWorld(opts), opts);
    const a = buildView(s, 0, ctx);
    // Found a city: tile ownership and vision change.
    const settler = s.units.find((u) => u.owner === 0 && u.type === UnitTypeId.Settler)!;
    applyCommand(s, 0, { type: 'found', unit: settler.id });
    for (let t = 0; t < 6; t++) endTurn(s);
    const b = buildView(s, 0, ctx);
    const d = diffView(a, b);
    expect(Object.keys(d.arrays).length).toBeGreaterThan(0);
    // Over the wire (JSON) and back.
    const wire = decodeWire<Extract<ServerMsg, { t: 'view' }>>(encodeWire({ t: 'view', delta: d, moves: [], events: [], combats: [], reason: 'turn' }));
    const c = applyViewDelta(a, wire.delta!);
    expect(c).toEqual(b);
    // The previous view stays unchanged.
    expect(a).toEqual(buildView(createGame(generateWorld(opts), opts), 0, ctx));
  });

  it('the same view yields no array changes', () => {
    const s = createGame(generateWorld(opts), opts);
    const d = diffView(buildView(s, 0, ctx), buildView(s, 0, ctx));
    expect(d.arrays).toEqual({});
  });
});
