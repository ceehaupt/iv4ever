import { describe, expect, it } from 'vitest';
import { createGame } from './game';
import { hasRiver } from './map';
import { generateWorld } from './mapgen';
import { fromSaveData, toSaveData } from './save';
import {
  clearRivers, decodeScenario, encodeScenario, type Scenario, ScenarioError, scenarioWorld, startBlocker, tidyTile, toggleRiverEdge, validateScenario,
} from './scenario';
import { Relief, Terrain } from './rules/terrain';
import { neighborOf } from './hex';

function sample(): Scenario {
  const w = generateWorld({ width: 48, height: 30, seed: 5, players: 3 });
  return { name: 'Test', description: 'Three civilizations', map: w.map, starts: w.starts, turnLimit: 150 };
}

describe('scenarios', () => {
  it('survive saving and loading unchanged', () => {
    const s = sample();
    const back = decodeScenario(encodeScenario(s));
    expect(back.name).toBe('Test');
    expect(back.turnLimit).toBe(150);
    expect(back.starts).toEqual(s.starts);
    for (const f of ['terrain', 'relief', 'feature', 'resource', 'river'] as const) expect(Array.from(back.map[f])).toEqual(Array.from(s.map[f]));
  });

  it('report problems: too few, unsuitable and too close start tiles', () => {
    const s = sample();
    expect(validateScenario(s)).toEqual([]);
    const water = Array.from(s.map.terrain).findIndex((t) => t === Terrain.Ocean);
    expect(validateScenario({ ...s, starts: [s.starts[0]] })[0]).toEqual({ key: 'scenario.minStarts', params: { n: 2 } });
    expect(JSON.stringify(validateScenario({ ...s, starts: [...s.starts, water] }))).toMatch(/scenario\.water/);
    const near = neighborOf(s.map, s.starts[0], 0);
    s.map.terrain[near] = Terrain.Grassland;
    s.map.relief[near] = Relief.Flat;
    expect(validateScenario({ ...s, starts: [...s.starts, near] }).map((m) => m.key)).toContain('scenario.startsTooClose');
  });

  it('reject foreign and corrupted files; drafts without start tiles can be loaded', () => {
    expect(() => decodeScenario('{}')).toThrow(ScenarioError);
    expect(() => decodeScenario('not json')).toThrow(ScenarioError);
    const raw = JSON.parse(encodeScenario(sample())) as { map: { terrain: string }; version: number; starts: number[] };
    expect(() => decodeScenario(JSON.stringify({ ...raw, version: 99 }))).toThrow('scenario.newer');
    expect(() => decodeScenario(JSON.stringify({ ...raw, map: { ...raw.map, terrain: 'AAAA' } }))).toThrow('scenario.layerSize');
    const draft = JSON.stringify({ ...raw, starts: [] });
    expect(() => decodeScenario(draft)).toThrow('scenario.minStarts');
    expect(decodeScenario(draft, false).starts).toEqual([]);
  });

  it('start a game on exactly this map; save games stay independent of the scenario', () => {
    const s = sample();
    const state = createGame(scenarioWorld(s), { width: 48, height: 30, seed: 5, players: 3 });
    expect(state.players.filter((p) => !p.barbarian)).toHaveLength(3);
    expect(state.units.filter((u) => u.owner === 0).every((u) => u.tile === s.starts[0])).toBe(true);
    state.map.road[s.starts[0]] = 1;
    expect(s.map.road[s.starts[0]]).toBe(0);
    expect(fromSaveData(toSaveData(state)).map.terrain).toEqual(state.map.terrain);
  });

  it('editor helpers: river edges, cleanup after terrain change', () => {
    const s = sample();
    const a = s.starts[0];
    const b = neighborOf(s.map, a, 1);
    clearRivers(s.map, a);
    clearRivers(s.map, b);
    expect(toggleRiverEdge(s.map, a, b)).toBe(true);
    expect(hasRiver(s.map, a, 1)).toBe(true);
    expect(hasRiver(s.map, b, 4)).toBe(true);
    toggleRiverEdge(s.map, b, a);
    expect(hasRiver(s.map, a, 1)).toBe(false);
    expect(toggleRiverEdge(s.map, a, neighborOf(s.map, b, 1))).toBe(false);
    s.map.relief[a] = Relief.Hill;
    s.map.terrain[a] = Terrain.Ocean;
    tidyTile(s.map, a);
    expect(s.map.relief[a]).toBe(Relief.Flat);
    expect(startBlocker(s.map, a)?.key).toBe('scenario.water');
  });
});
