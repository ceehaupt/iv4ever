// Buying with gold: a city completes its current unit or building at the next turn change.
import { msg, type Msg } from '../i18n/msg';
import { buildCost, type City } from './city';
import type { GameState } from './game';
import { BUILDINGS } from './rules/buildings';
import { playerTraits } from './rules/leaders';
import { TechId } from './rules/techs';
import { UNIT_TYPES } from './rules/units';

/** Buying becomes possible with this technology. */
export const BUY_TECH = TechId.Currency;
/** Gold per missing production point. */
export const BUY_GOLD_PER_PROD = 2;
/** Nothing produced yet (stored production 0): the price doubles – no buying right from the start. */
export const BUY_FRESH_FACTOR = 2;

/** Price of the city's current item, or null if there is nothing to buy (nothing queued, already paid). */
export function buyPrice(state: GameState, c: City): number | null {
  const item = c.queue[0];
  if (!item) return null;
  const missing = buildCost(item, playerTraits(state.players[c.owner])) - c.prodStored;
  if (missing <= 0) return null;
  return missing * BUY_GOLD_PER_PROD * (c.prodStored <= 0 ? BUY_FRESH_FACTOR : 1);
}

/** Why the current item cannot be bought now – null if it can. */
export function buyBlocker(state: GameState, c: City): Msg | null {
  const p = state.players[c.owner];
  if (!p.techs[BUY_TECH]) return msg('blocker.requiresTech', { tech: { tech: BUY_TECH } });
  const item = c.queue[0];
  if (!item) return msg('blocker.buyNothing');
  if (c.bought === state.turn) return msg('blocker.buyDone');
  if (item.kind === 'building' && BUILDINGS[item.id].wonder) return msg('blocker.buyWonder');
  const unit = item.kind === 'unit' ? UNIT_TYPES[item.id] : null;
  if (unit && unit.popCost > 0 && c.size <= unit.popCost) return msg('blocker.buySize', { size: unit.popCost + 1 });
  const price = buyPrice(state, c);
  if (price === null) return msg('blocker.buyDone');
  if (p.gold < price) return msg('blocker.buyGold', { need: price, have: p.gold });
  return null;
}

/** Buy the current item: pay and top up the stored production; it is finished at the next turn change. */
export function buy(state: GameState, c: City): number {
  const price = buyPrice(state, c)!;
  state.players[c.owner].gold -= price;
  c.prodStored = buildCost(c.queue[0], playerTraits(state.players[c.owner]));
  c.bought = state.turn;
  return price;
}
