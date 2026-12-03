import { describe, expect, it } from 'vitest';
import { buildCost, type City } from './city';
import { addUnit, applyCommand, endTurn, type GameState, HUMAN, refreshVision } from './game';
import { BUY_FRESH_FACTOR, BUY_GOLD_PER_PROD, buyBlocker, buyPrice } from './purchase';
import { BuildingId } from './rules/buildings';
import { TechId } from './rules/techs';
import { UnitTypeId } from './rules/units';
import { islands, T } from './testWorld';

/** A human city building a spearman, with Currency (and Bronze Working for the spearman) and plenty of gold. */
function setup(): { s: GameState; c: City } {
  const s = islands();
  const settler = addUnit(s, HUMAN, UnitTypeId.Settler, T(11, 4));
  refreshVision(s, HUMAN);
  const id = applyCommand(s, HUMAN, { type: 'found', unit: settler.id }).foundedCity!;
  const c = s.cities.find((x) => x.id === id)!;
  const p = s.players[HUMAN];
  for (const t of [TechId.Agriculture, TechId.Writing, TechId.Wheel, TechId.Currency, TechId.BronzeWorking]) p.techs[t] = 1;
  p.gold = 500;
  c.queue = [{ kind: 'unit', id: UnitTypeId.Spearman }];
  return { s, c };
}

const cost = (c: City) => buildCost(c.queue[0]);

describe('buying with gold', () => {
  it('costs 2 gold per missing production point, double if nothing is produced yet', () => {
    const { s, c } = setup();
    c.prodStored = 10;
    expect(buyPrice(s, c)).toBe((cost(c) - 10) * BUY_GOLD_PER_PROD);
    c.prodStored = 0;
    expect(buyPrice(s, c)).toBe(cost(c) * BUY_GOLD_PER_PROD * BUY_FRESH_FACTOR);
  });

  it('needs Currency', () => {
    const { s, c } = setup();
    s.players[HUMAN].techs[TechId.Currency] = 0;
    expect(buyBlocker(s, c)?.key).toBe('blocker.requiresTech');
    expect(() => applyCommand(s, HUMAN, { type: 'buy', city: c.id })).toThrow();
  });

  it('pays the price and finishes the item at the next turn change', () => {
    const { s, c } = setup();
    c.prodStored = 5;
    const price = buyPrice(s, c)!;
    const r = applyCommand(s, HUMAN, { type: 'buy', city: c.id });
    expect(r.events?.[0].msg.key).toBe('event.boughtUnit');
    expect(s.players[HUMAN].gold).toBe(500 - price);
    // No spearman yet this turn …
    const spearmen = () => s.units.filter((u) => u.owner === HUMAN && u.type === UnitTypeId.Spearman).length;
    expect(spearmen()).toBe(0);
    endTurn(s);
    // … but after the turn change.
    expect(spearmen()).toBe(1);
  });

  it('once bought, the item can neither be bought again nor swapped that turn', () => {
    const { s, c } = setup();
    c.prodStored = 5;
    applyCommand(s, HUMAN, { type: 'buy', city: c.id });
    expect(buyBlocker(s, c)?.key).toBe('blocker.buyDone');
    expect(() => applyCommand(s, HUMAN, { type: 'build', city: c.id, item: { kind: 'building', id: BuildingId.Monument }, append: false })).toThrow();
    expect(() => applyCommand(s, HUMAN, { type: 'unqueue', city: c.id, index: 0 })).toThrow();
    // Appending is fine.
    applyCommand(s, HUMAN, { type: 'build', city: c.id, item: { kind: 'building', id: BuildingId.Monument }, append: true });
    expect(c.queue).toHaveLength(2);
  });

  it('not enough gold, wonders and settlers in a size-1 city are refused', () => {
    const { s, c } = setup();
    s.players[HUMAN].gold = 3;
    expect(buyBlocker(s, c)?.key).toBe('blocker.buyGold');
    s.players[HUMAN].gold = 500;
    c.queue = [{ kind: 'unit', id: UnitTypeId.Settler }];
    c.size = 1;
    expect(buyBlocker(s, c)?.key).toBe('blocker.buySize');
    c.queue = [{ kind: 'building', id: BuildingId.EternalFlame }];
    expect(buyBlocker(s, c)?.key).toBe('blocker.buyWonder');
  });
});
