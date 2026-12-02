import { describe, expect, it } from 'vitest';
import { addUnit, applyCommand, CommandError, HUMAN, refreshVision } from './game';
import { relation } from './diplomacy';
import { UnitTypeId } from './rules/units';
import { aiCity, islands, T } from './testWorld';

/** Human with a merchant; foreign AI city 6+ tiles away from the own city. */
function setup() {
  const s = islands();
  const own = addUnit(s, HUMAN, UnitTypeId.Settler, T(9, 1));
  refreshVision(s, HUMAN);
  applyCommand(s, HUMAN, { type: 'found', unit: own.id });
  aiCity(s, T(13, 8));
  const r = relation(s, HUMAN, 1);
  r.met = true;
  r.war = false;
  r.openBorders = false;
  const m = addUnit(s, HUMAN, UnitTypeId.Merchant, T(12, 6));
  for (const p of s.players) refreshVision(s, p.id);
  return { s, m };
}

describe('trade routes with foreign cities', () => {
  it('in peace the merchant enters foreign territory and establishes the route from the neighbor tile', () => {
    const { s, m } = setup();
    // Target: neighbor tile of the foreign city (in foreign territory, without open borders).
    applyCommand(s, HUMAN, { type: 'move', unit: m.id, target: T(12, 7) });
    expect(m.tile).toBe(T(12, 7));
    expect(s.tileOwner[T(12, 7)]).toBe(1);
    applyCommand(s, HUMAN, { type: 'establishRoute', unit: m.id });
    expect(s.routes).toHaveLength(1);
    expect(s.cities.find((c) => c.id === s.routes[0].to)!.owner).toBe(1);
  });

  it('foreign cities stay off-limits, and the right of passage applies to merchants only', () => {
    const { s, m } = setup();
    expect(() => applyCommand(s, HUMAN, { type: 'move', unit: m.id, target: T(13, 8) })).toThrow(CommandError);
    const w = addUnit(s, HUMAN, UnitTypeId.Warrior, T(12, 6));
    refreshVision(s, HUMAN);
    expect(() => applyCommand(s, HUMAN, { type: 'move', unit: w.id, target: T(12, 7) })).toThrow(CommandError);
  });
});
