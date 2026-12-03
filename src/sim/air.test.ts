import { describe, expect, it } from 'vitest';
import { addUnit, applyCommand, CommandError, endTurn, HUMAN, refreshVision } from './game';
import { relation } from './diplomacy';
import { fromSaveData, toSaveData } from './save';
import { TECHS, TechId } from './rules/techs';
import { UnitTypeId } from './rules/units';
import { aiCity, islands, T } from './testWorld';

/** Human with a city on the large island, AI city next to it, at war. */
function war() {
  const s = islands();
  const st = addUnit(s, HUMAN, UnitTypeId.Settler, T(10, 1));
  refreshVision(s, HUMAN);
  applyCommand(s, HUMAN, { type: 'found', unit: st.id });
  aiCity(s, T(13, 8));
  const r = relation(s, HUMAN, 1);
  r.met = true;
  r.war = true;
  for (const p of s.players) p.explored.fill(1);
  return s;
}
const see = (s: ReturnType<typeof islands>) => {
  for (const p of s.players) {
    refreshVision(s, p.id);
    p.visible.fill(1);
  }
};

describe('aviation', () => {
  it('bomber attacks within its operational radius but does not move across the map', () => {
    const s = war();
    const b = addUnit(s, HUMAN, UnitTypeId.Bomber, T(10, 1));
    const target = addUnit(s, 1, UnitTypeId.Infantry, T(12, 6));
    see(s);
    expect(() => applyCommand(s, HUMAN, { type: 'move', unit: b.id, target: T(10, 2) })).toThrow(CommandError);
    const res = applyCommand(s, HUMAN, { type: 'airStrike', unit: b.id, target: T(12, 6) });
    expect(res.combats!.length).toBe(1);
    expect(target.hp).toBeLessThan(100);
    expect(b.hp).toBe(100); // no resistance from the ground
    expect(() => applyCommand(s, HUMAN, { type: 'airStrike', unit: b.id, target: T(12, 6) })).toThrow('blocker.airFlown');
  });

  it('not possible out of range or against empty tiles', () => {
    const s = war();
    const f = addUnit(s, HUMAN, UnitTypeId.Fighter, T(10, 1));
    addUnit(s, 1, UnitTypeId.Infantry, T(2, 9));
    see(s);
    expect(() => applyCommand(s, HUMAN, { type: 'airStrike', unit: f.id, target: T(2, 9) })).toThrow('blocker.airOutOfRange');
    expect(() => applyCommand(s, HUMAN, { type: 'airStrike', unit: f.id, target: T(11, 2) })).toThrow('blocker.airNoTarget');
  });

  it('interceptors and anti-air damage the attacker; each fighter intercepts only once per turn', () => {
    const s = war();
    const b1 = addUnit(s, HUMAN, UnitTypeId.Bomber, T(10, 1));
    const b2 = addUnit(s, HUMAN, UnitTypeId.Bomber, T(10, 1));
    addUnit(s, 1, UnitTypeId.Infantry, T(13, 8));
    const jet = addUnit(s, 1, UnitTypeId.Fighter, T(13, 8));
    see(s);
    const r1 = applyCommand(s, HUMAN, { type: 'airStrike', unit: b1.id, target: T(13, 8) });
    expect(r1.combats!.some((c) => c.attacker === jet.id)).toBe(true);
    expect(jet.interceptedTurn).toBe(s.turn);
    const r2 = applyCommand(s, HUMAN, { type: 'airStrike', unit: b2.id, target: T(13, 8) });
    expect(r2.combats!.some((c) => c.attacker === jet.id)).toBe(false);
    expect(b2.hp).toBe(100);
    // Anti-air within 2 tiles fires as well.
    const s2 = war();
    const b3 = addUnit(s2, HUMAN, UnitTypeId.Bomber, T(10, 1));
    addUnit(s2, 1, UnitTypeId.Infantry, T(12, 6));
    addUnit(s2, 1, UnitTypeId.AntiAir, T(13, 7));
    see(s2);
    applyCommand(s2, HUMAN, { type: 'airStrike', unit: b3.id, target: T(12, 6) });
    expect(b3.hp).toBeLessThan(100);
  });

  it('rebasing onto a carrier: the carrier takes the aircraft along, sunk it takes it down', () => {
    const s = war();
    const carrier = addUnit(s, HUMAN, UnitTypeId.Carrier, T(8, 2));
    const f = addUnit(s, HUMAN, UnitTypeId.Fighter, T(10, 1));
    see(s);
    applyCommand(s, HUMAN, { type: 'rebase', unit: f.id, target: T(8, 2) });
    expect(f.tile).toBe(T(8, 2));
    expect(f.carriedBy).toBe(carrier.id);
    applyCommand(s, HUMAN, { type: 'move', unit: carrier.id, target: T(6, 2) });
    expect(f.tile).toBe(carrier.tile);
    // No room left after three aircraft.
    for (let i = 0; i < 2; i++) {
      const x = addUnit(s, HUMAN, UnitTypeId.Fighter, T(10, 1));
      applyCommand(s, HUMAN, { type: 'rebase', unit: x.id, target: carrier.tile });
    }
    const extra = addUnit(s, HUMAN, UnitTypeId.Fighter, T(10, 1));
    expect(() => applyCommand(s, HUMAN, { type: 'rebase', unit: extra.id, target: carrier.tile })).toThrow('blocker.airBase');
    // Sink the carrier (AI bomber).
    carrier.hp = 1;
    // The fighters aboard would intercept the attacker – for this part they have already flown.
    for (const x of s.units.filter((u) => u.carriedBy === carrier.id)) x.interceptedTurn = s.turn;
    const kb = addUnit(s, 1, UnitTypeId.Bomber, T(9, 4));
    s.players[1].visible.fill(1);
    applyCommand(s, 1, { type: 'airStrike', unit: kb.id, target: carrier.tile });
    expect(s.units.includes(carrier)).toBe(false);
    expect(s.units.includes(f)).toBe(false);
  });

  it('aircraft do not defend a city and are lost on capture', () => {
    const s = war();
    const city = s.cities.find((c) => c.owner === 1)!;
    const plane = addUnit(s, 1, UnitTypeId.Fighter, city.tile);
    for (const u of s.units.filter((x) => x.owner === 1 && x.tile === city.tile && x !== plane)) s.units.splice(s.units.indexOf(u), 1);
    const tank = addUnit(s, HUMAN, UnitTypeId.Tank, T(12, 8));
    see(s);
    applyCommand(s, HUMAN, { type: 'attack', unit: tank.id, target: city.tile });
    expect(city.owner).toBe(HUMAN);
    expect(s.units.includes(plane)).toBe(false);
  });

  it('the AI flies air strikes at war', () => {
    const s = war();
    const kb = addUnit(s, 1, UnitTypeId.Bomber, T(13, 8));
    // Targets within the AI's sight (it only attacks what it sees); it picks the most worthwhile.
    addUnit(s, HUMAN, UnitTypeId.Infantry, T(12, 6));
    see(s);
    const before = s.units.filter((u) => u.owner === HUMAN).map((u) => `${u.id}:${u.hp}`).join();
    endTurn(s);
    const after = s.units.filter((u) => u.owner === HUMAN).map((u) => `${u.id}:${u.hp}`).join();
    expect(after).not.toBe(before);
    expect(s.units.includes(kb)).toBe(true);
  });

  it('older save games with fewer technologies can be loaded', () => {
    const s = war();
    const data = toSaveData(s);
    for (const p of data.players) p.techs = p.techs.slice(0, TECHS.length - 1);
    const loaded = fromSaveData(data);
    expect(loaded.players[0].techs.length).toBe(TECHS.length);
    loaded.players[0].techs[TechId.Aviation] = 1;
    expect(loaded.players[0].techs[TechId.Aviation]).toBe(1);
  });
});
