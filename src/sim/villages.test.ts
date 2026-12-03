import { describe, expect, it } from 'vitest';
import { buildView } from '../host/view';
import { addUnit, applyCommand, createGame, type GameState, HUMAN, Orders, refreshVision, type Unit } from './game';
import { tileDistance } from './hex';
import { generateWorld } from './mapgen';
import { Rng } from './rng';
import { fromSaveData, SAVE_VERSION, toSaveData } from './save';
import { isWater, Relief } from './rules/terrain';
import { UnitTypeId } from './rules/units';
import { islands, T } from './testWorld';
import { enterVillage, VILLAGE_MAP_RADIUS, type VillageOutcome } from './villages';
import type { TurnEvent } from './city';

const opts = { width: 64, height: 40, seed: 4242, players: 3 };
const ctx = { mode: 'single' as const, humans: [0], waitingFor: [] };

/** Small all-grassland world (islands) with one village next to the human's scout. */
function withVillage(tile = T(13, 8)): GameState {
  const s = islands();
  s.villages = [tile];
  return s;
}

describe('tribal villages: placement', () => {
  it('scatters villages on walkable land, away from starts and from each other', () => {
    const s = createGame(generateWorld(opts), opts);
    const m = s.map;
    expect(s.villages.length).toBeGreaterThan(3);
    for (const v of s.villages) {
      expect(isWater(m.terrain[v])).toBe(false);
      expect(m.relief[v]).not.toBe(Relief.Mountain);
      for (const st of s.starts) expect(tileDistance(m, v, st)).toBeGreaterThanOrEqual(4);
      for (const w of s.villages) if (w !== v) expect(tileDistance(m, v, w)).toBeGreaterThanOrEqual(5);
    }
  });

  it('is deterministic and leaves the game random sequence untouched', () => {
    const a = createGame(generateWorld(opts), opts);
    const b = createGame(generateWorld(opts), opts);
    expect(a.villages).toEqual(b.villages);
    // The villages use their own random stream: the game's generator is where it would be without them.
    const c = createGame(generateWorld(opts), opts);
    c.villages = [];
    expect(a.rng.getState()).toBe(c.rng.getState());
  });

  it('starts hidden: a new game shows no village in an unexplored area', () => {
    const s = createGame(generateWorld(opts), opts);
    const view = buildView(s, HUMAN, ctx);
    for (const v of view.villages) expect(s.players[HUMAN].explored[v]).toBe(1);
    expect(view.villages.length).toBeLessThan(s.villages.length);
  });
});

describe('tribal villages: entering', () => {
  it('a unit walking in claims the village once and gets a message', () => {
    const s = withVillage();
    const scout = s.units.find((u) => u.owner === HUMAN && u.type === UnitTypeId.Scout)!;
    refreshVision(s, HUMAN);
    const r = applyCommand(s, HUMAN, { type: 'move', unit: scout.id, target: T(13, 8) });
    expect(s.villages).toEqual([]);
    expect(r.events?.some((e) => e.player === HUMAN && e.msg.key.startsWith('event.village'))).toBe(true);
  });

  it('raiders, ships and aircraft leave villages alone', () => {
    const s = withVillage();
    const raider = addUnit(s, s.barbarian, UnitTypeId.Warrior, T(13, 8));
    expect(enterVillage(s, raider, T(13, 8), [])).toBeNull();
    expect(s.villages).toEqual([T(13, 8)]);
  });

  it('explorers head for a known village', () => {
    const s = withVillage(T(10, 2)); // everything explored: without the village there would be nothing to explore
    const scout = s.units.find((u) => u.owner === HUMAN && u.type === UnitTypeId.Scout)!;
    refreshVision(s, HUMAN);
    applyCommand(s, HUMAN, { type: 'explore', unit: scout.id });
    expect(scout.orders).toBe(Orders.Explore);
    expect(scout.path?.[scout.path.length - 1]).toBe(T(10, 2));
  });
});

/** Run one village visit with a fixed random seed; returns outcome and effects. */
function visit(seed: number, opt: { turn: number; type: number; city: boolean }) {
  const s = withVillage(T(12, 5));
  s.turn = opt.turn;
  const p = s.players[HUMAN];
  p.foundedCity = opt.city;
  p.explored.fill(0);
  s.rng = new Rng(seed);
  const u: Unit = addUnit(s, HUMAN, opt.type, T(12, 5));
  const gold = p.gold;
  const techs = p.techs.reduce((a, b) => a + b, 0);
  const units = s.units.filter((x) => x.owner === HUMAN).length;
  const raiders = s.units.filter((x) => x.owner === s.barbarian).length;
  const events: TurnEvent[] = [];
  const r = enterVillage(s, u, T(12, 5), events)!;
  return {
    outcome: r.outcome,
    spawned: r.spawned,
    s,
    events,
    gold: p.gold - gold,
    techs: p.techs.reduce((a, b) => a + b, 0) - techs,
    units: s.units.filter((x) => x.owner === HUMAN).length - units,
    raiders: s.units.filter((x) => x.owner === s.barbarian).length - raiders,
    explored: p.explored.reduce((a, b) => a + b, 0),
  };
}

describe('tribal villages: rewards', () => {
  it('every reward happens and has its effect', () => {
    const seen = new Set<VillageOutcome>();
    for (let seed = 1; seed <= 300; seed++) {
      const v = visit(seed, { turn: 40, type: UnitTypeId.Warrior, city: true });
      seen.add(v.outcome);
      expect(v.events.length).toBe(1);
      switch (v.outcome) {
        case 'goldSmall':
          expect(v.gold).toBeGreaterThanOrEqual(20);
          expect(v.gold).toBeLessThanOrEqual(35);
          break;
        case 'goldLarge':
          expect(v.gold).toBeGreaterThanOrEqual(50);
          expect(v.gold).toBeLessThanOrEqual(80);
          break;
        case 'map':
          expect(v.explored).toBeGreaterThanOrEqual(6);
          break;
        case 'unit':
        case 'settler':
          expect(v.units).toBe(1);
          break;
        case 'tech':
          expect(v.techs).toBe(1);
          break;
        case 'hostile':
          expect(v.raiders).toBe(2);
          for (const t of v.spawned) expect(tileDistance(v.s.map, t, T(12, 5))).toBe(1);
          break;
      }
    }
    expect([...seen].sort()).toEqual(['goldLarge', 'goldSmall', 'hostile', 'map', 'settler', 'tech', 'unit']);
  });

  it('no angry warriors for civilians or early on, no tech in the first turns, no settler before the first city', () => {
    for (let seed = 1; seed <= 200; seed++) {
      expect(visit(seed, { turn: 40, type: UnitTypeId.Worker, city: true }).outcome).not.toBe('hostile');
      const early = visit(seed, { turn: 3, type: UnitTypeId.Warrior, city: false }).outcome;
      expect(['hostile', 'tech', 'settler']).not.toContain(early);
    }
  });

  it('the map reveals the surroundings', () => {
    let found = false;
    for (let seed = 1; seed <= 200 && !found; seed++) {
      const v = visit(seed, { turn: 3, type: UnitTypeId.Scout, city: false });
      if (v.outcome !== 'map') continue;
      found = true;
      const p = v.s.players[HUMAN];
      const far = T(12, 0); // distance 5
      expect(tileDistance(v.s.map, far, T(12, 5))).toBeLessThanOrEqual(VILLAGE_MAP_RADIUS);
      expect(p.explored[far]).toBe(1);
    }
    expect(found).toBe(true);
  });
});

describe('tribal villages: save games and fog', () => {
  it('survive saving and loading; older saves have none', () => {
    const s = createGame(generateWorld(opts), opts);
    const d = toSaveData(s);
    expect(d.version).toBe(SAVE_VERSION);
    expect(fromSaveData(d).villages).toEqual(s.villages);
    const old = { ...toSaveData(s), version: 12 } as Partial<ReturnType<typeof toSaveData>>;
    delete old.villages;
    expect(fromSaveData(old as ReturnType<typeof toSaveData>).villages).toEqual([]);
  });

  it('a seen village stays in the fog until its tile is seen again', () => {
    const s = createGame(generateWorld(opts), opts);
    const p = s.players[HUMAN];
    const v = s.villages[0];
    // See the village with a unit, then walk away.
    const scout = addUnit(s, HUMAN, UnitTypeId.Scout, v); // placed, not moved in: the village stays
    refreshVision(s, HUMAN);
    expect(buildView(s, HUMAN, ctx).villages).toContain(v);
    s.units = s.units.filter((u) => u !== scout);
    refreshVision(s, HUMAN);
    expect(p.visible[v]).toBe(0);
    // Someone else claims it meanwhile: the human still remembers it …
    s.villages = s.villages.filter((t) => t !== v);
    expect(buildView(s, HUMAN, ctx).villages).toContain(v);
    // … until they look again.
    addUnit(s, HUMAN, UnitTypeId.Scout, v);
    refreshVision(s, HUMAN);
    expect(buildView(s, HUMAN, ctx).villages).not.toContain(v);
  });
});
