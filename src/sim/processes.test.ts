import { describe, expect, it } from 'vitest';
import { availableItems, cityReport, normalizeQueue, playerContext, processCity, type TurnEvent } from './city';
import { applyCommand, CommandError, createGame, type GameState, HUMAN } from './game';
import { generateWorld } from './mapgen';
import { BuildingId } from './rules/buildings';
import { ProcessId } from './rules/processes';
import { TechId } from './rules/techs';
import { UnitTypeId } from './rules/units';

const opts = { width: 64, height: 40, seed: 321, players: 4, script: 'continents' as const };

function gameWithCity(): { s: GameState; cityId: number } {
  const s = createGame(generateWorld(opts), opts);
  const settler = s.units.find((u) => u.owner === HUMAN && u.type === UnitTypeId.Settler)!;
  const res = applyCommand(s, HUMAN, { type: 'found', unit: settler.id });
  return { s, cityId: res.foundedCity! };
}

const city = (s: GameState, id: number) => s.cities.find((c) => c.id === id)!;
const research = { kind: 'process' as const, id: ProcessId.Research };
const wealth = { kind: 'process' as const, id: ProcessId.Wealth };

describe('conversions (production → research, gold, culture)', () => {
  it('need their technology', () => {
    const { s, cityId } = gameWithCity();
    const c = city(s, cityId);
    expect(availableItems(s, c).some((i) => i.kind === 'process')).toBe(false);
    expect(() => applyCommand(s, HUMAN, { type: 'build', city: c.id, item: research, append: false })).toThrow(CommandError);
    s.players[HUMAN].techs[TechId.Writing] = 1;
    expect(availableItems(s, c)).toContainEqual(research);
    expect(availableItems(s, c)).not.toContainEqual(wealth);
  });

  it('turn the production 1 : 1 into research, gold or culture and never finish', () => {
    const { s, cityId } = gameWithCity();
    const c = city(s, cityId);
    for (const t of [TechId.Writing, TechId.Currency, TechId.Drama]) s.players[HUMAN].techs[t] = 1;
    const ctx = playerContext(s, HUMAN);
    const prod = cityReport(s, c, ctx).yields.prod;
    expect(prod).toBeGreaterThan(0);
    const run = (id: number) => {
      c.queue = [{ kind: 'process', id }];
      c.prodStored = 5;
      const base = { research: cityReport(s, c, ctx).research, gold: cityReport(s, c, ctx).gold, culture: cityReport(s, c, ctx).culture };
      const before = c.culture;
      const events: TurnEvent[] = [];
      const res = processCity(s, c, events, ctx);
      // Stored production waits for the next real order; the conversion stays in the list.
      expect(c.prodStored).toBe(5);
      expect(c.queue).toEqual([{ kind: 'process', id }]);
      return { research: res.research - Math.floor(base.research * ctx.bonus), gold: res.gold - base.gold, culture: c.culture - before - base.culture };
    };
    const made = Math.floor(prod * ctx.bonus);
    expect(run(ProcessId.Research)).toEqual({ research: made, gold: 0, culture: 0 });
    expect(run(ProcessId.Wealth)).toEqual({ research: 0, gold: made, culture: 0 });
    expect(run(ProcessId.Festivals)).toEqual({ research: 0, gold: 0, culture: made });
  });

  it('a city without any order turns its production into gold (even without Currency)', () => {
    const { s, cityId } = gameWithCity();
    const c = city(s, cityId);
    const ctx = playerContext(s, HUMAN);
    c.queue = [];
    c.prodStored = 3;
    const rep = cityReport(s, c, ctx);
    const res = processCity(s, c, [], ctx);
    expect(res.gold - rep.gold).toBe(Math.floor(rep.yields.prod * ctx.bonus));
    expect(c.prodStored).toBe(3);
  });

  it('always stand last in the build list, at most one', () => {
    const { s, cityId } = gameWithCity();
    const c = city(s, cityId);
    s.players[HUMAN].techs[TechId.Writing] = 1;
    s.players[HUMAN].techs[TechId.Currency] = 1;
    applyCommand(s, HUMAN, { type: 'build', city: c.id, item: research, append: false });
    applyCommand(s, HUMAN, { type: 'build', city: c.id, item: { kind: 'unit', id: UnitTypeId.Warrior }, append: true });
    expect(c.queue).toEqual([{ kind: 'unit', id: UnitTypeId.Warrior }, research]);
    applyCommand(s, HUMAN, { type: 'build', city: c.id, item: wealth, append: true });
    expect(c.queue).toEqual([{ kind: 'unit', id: UnitTypeId.Warrior }, wealth]);
    c.queue = [wealth, { kind: 'building', id: BuildingId.Monument }, research];
    normalizeQueue(c);
    expect(c.queue).toEqual([{ kind: 'building', id: BuildingId.Monument }, research]);
  });
});
