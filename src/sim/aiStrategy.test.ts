import { describe, expect, it } from 'vitest';
import { addUnit, applyCommand, endTurn, HUMAN, refreshVision } from './game';
import { relation } from './diplomacy';
import { BUILDINGS } from './rules/buildings';
import { TECHS, TechId } from './rules/techs';
import { UnitTypeId } from './rules/units';
import { nearVictory } from './victory';
import { aiCity, islands, T } from './testWorld';
import { isOffensive } from './ai';
import { AI_TACTICS } from './rules/leaders';

const PROJECT = BUILDINGS.map((b, id) => (b.project ? id : -1)).filter((id) => id >= 0);

describe('AI strategy', () => {
  it('recognizes a player close to a project victory and declares war on them – even as a peaceful leader', () => {
    const s = islands();
    s.turn = 120;
    const ai = s.players[1];
    ai.persona = { ...ai.persona!, aggression: 0 };
    aiCity(s, T(10, 1));
    for (let i = 0; i < 4; i++) addUnit(s, 1, UnitTypeId.Warrior, T(10, 1));
    const hs = addUnit(s, HUMAN, UnitTypeId.Settler, T(13, 8));
    refreshVision(s, HUMAN);
    applyCommand(s, HUMAN, { type: 'found', unit: hs.id });
    const city = s.cities.find((c) => c.owner === HUMAN)!;
    city.buildings.push(PROJECT[0], PROJECT[1]);
    relation(s, HUMAN, 1).met = true;
    relation(s, HUMAN, 1).since = 0;
    expect(nearVictory(s, HUMAN)).toBe(true);
    for (let t = 0; t < 20 && !relation(s, HUMAN, 1).war; t++) endTurn(s);
    expect(relation(s, HUMAN, 1).war).toBe(true);
  });

  it('research-oriented AI heads for spaceflight from the mid game on', () => {
    const s = islands();
    const ai = s.players[1];
    ai.persona = { ...ai.persona!, science: 0.9 };
    aiCity(s, T(10, 1));
    // Just over half of the tree is known (the first tiers).
    TECHS.map((t, id) => ({ t, id })).sort((a, b) => a.t.tier - b.t.tier).slice(0, Math.ceil(TECHS.length * 0.6))
      .forEach(({ id }) => (ai.techs[id] = 1));
    ai.goal = -1;
    endTurn(s);
    expect(ai.goal).toBe(TechId.Spaceflight);
  });

  it('campaign: warlike AI gathers its army and marches in front of the enemy city', () => {
    const s = islands();
    s.turn = 60;
    const ai = s.players[1];
    ai.persona = { ...ai.persona!, aggression: 0.9 };
    aiCity(s, T(10, 1));
    for (let i = 0; i < 8; i++) addUnit(s, 1, UnitTypeId.Warrior, T(10, 1));
    const hs = addUnit(s, HUMAN, UnitTypeId.Settler, T(13, 8));
    refreshVision(s, HUMAN);
    applyCommand(s, HUMAN, { type: 'found', unit: hs.id });
    addUnit(s, HUMAN, UnitTypeId.Warrior, T(13, 8));
    const r = relation(s, HUMAN, 1);
    r.met = true;
    r.war = true;
    for (const p of s.players) refreshVision(s, p.id);
    const near = () => s.units.filter((u) => u.owner === 1 && u.type === UnitTypeId.Warrior && Math.abs((u.tile % 16) - 13) <= 1 && Math.abs(Math.floor(u.tile / 16) - 8) <= 1).length;
    let best = 0;
    for (let t = 0; t < 15; t++) {
      endTurn(s);
      best = Math.max(best, near());
    }
    // Several units stood in front of the city at the same time (no single attack).
    expect(best).toBeGreaterThanOrEqual(AI_TACTICS.normal.armySize - 1);
  });

  it('garrison strikes a weak enemy next to its city instead of waiting (another defender stays inside)', () => {
    const s = islands();
    aiCity(s, T(10, 1));
    addUnit(s, 1, UnitTypeId.Spearman, T(10, 1));
    addUnit(s, 1, UnitTypeId.Spearman, T(10, 1));
    const intruder = addUnit(s, HUMAN, UnitTypeId.Warrior, T(11, 1));
    intruder.hp = 30;
    const r = relation(s, HUMAN, 1);
    r.met = true;
    r.war = true;
    for (const p of s.players) refreshVision(s, p.id);
    const { combats } = endTurn(s);
    expect(combats.some((c) => c.attackerOwner === 1 && c.tile === T(11, 1))).toBe(true);
    // The city is never left empty.
    expect(s.units.some((u) => u.owner === 1 && u.tile === T(10, 1))).toBe(true);
  });

  it('a lone defender holds its city instead of striking out', () => {
    const s = islands();
    aiCity(s, T(10, 1));
    addUnit(s, 1, UnitTypeId.Spearman, T(10, 1));
    const intruder = addUnit(s, HUMAN, UnitTypeId.Warrior, T(11, 1));
    intruder.hp = 30;
    const r = relation(s, HUMAN, 1);
    r.met = true;
    r.war = true;
    for (const p of s.players) refreshVision(s, p.id);
    const { combats } = endTurn(s);
    expect(combats.some((c) => c.attackerOwner === 1 && !c.ranged)).toBe(false);
    expect(s.units.some((u) => u.owner === 1 && u.tile === T(10, 1))).toBe(true);
  });

  it('a peaceful leader at war goes on the offensive once its army is big enough – at peace it does not', () => {
    const s = islands();
    s.turn = 60;
    const ai = s.players[1];
    ai.persona = { ...ai.persona!, aggression: 0.1 };
    aiCity(s, T(10, 1));
    for (let i = 0; i < 4; i++) addUnit(s, 1, UnitTypeId.Warrior, T(10, 1));
    const offensive = () => isOffensive(s, ai, { cities: s.cities.filter((c) => c.owner === 1), military: s.units.filter((u) => u.owner === 1) } as never);
    const r = relation(s, HUMAN, 1);
    r.met = true;
    expect(offensive()).toBe(false);
    r.war = true;
    expect(offensive()).toBe(true);
  });
});
