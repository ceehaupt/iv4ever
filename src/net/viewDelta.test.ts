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

describe('Sicht als Unterschied', () => {
  it('Unterschied anwenden ergibt genau die neue Sicht', () => {
    const s = createGame(generateWorld(opts), opts);
    const a = buildView(s, 0, ctx);
    // Stadt gründen: Feldbesitz und Sicht ändern sich.
    const settler = s.units.find((u) => u.owner === 0 && u.type === UnitTypeId.Settler)!;
    applyCommand(s, 0, { type: 'found', unit: settler.id });
    for (let t = 0; t < 6; t++) endTurn(s);
    const b = buildView(s, 0, ctx);
    const d = diffView(a, b);
    expect(Object.keys(d.arrays).length).toBeGreaterThan(0);
    // Über die Leitung (JSON) und zurück.
    const wire = decodeWire<Extract<ServerMsg, { t: 'view' }>>(encodeWire({ t: 'view', delta: d, moves: [], events: [], combats: [], reason: 'turn' }));
    const c = applyViewDelta(a, wire.delta!);
    expect(c).toEqual(b);
    // Die vorige Sicht bleibt unverändert.
    expect(a).toEqual(buildView(createGame(generateWorld(opts), opts), 0, ctx));
  });

  it('gleiche Sicht ergibt keine Array-Änderungen', () => {
    const s = createGame(generateWorld(opts), opts);
    const d = diffView(buildView(s, 0, ctx), buildView(s, 0, ctx));
    expect(d.arrays).toEqual({});
  });
});
