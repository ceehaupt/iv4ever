import { type Msg, msg } from '../i18n/msg';
import type { TurnEvent } from './city';
import type { GameState, Unit } from './game';
import { BuildingId } from './rules/buildings';
import { peopleOf, unitForPeople } from './rules/leaders';
import { UNIT_TYPES, upgradeOf } from './rules/units';

/**
 * Outdated units and upgrades. A unit is outdated once a successor in its line (rules/units.ts, `upgradeOf`) can be
 * built – technology known and strategic resources available. Outdated units are no longer in the build list; existing
 * ones can be upgraded for gold in an own city: land units need barracks, ships a harbor.
 */
export const UPGRADE_GOLD_FACTOR = 2;
export const UPGRADE_MIN_GOLD = 10;

/** What a player can build: known technologies and available strategic resources (PlayerContext fits). */
export interface UpgradeContext {
  knows: (tech: number) => boolean;
  strategic: ReadonlySet<string>;
}

function buildable(ctx: UpgradeContext, type: number): boolean {
  const u = UNIT_TYPES[type];
  return (u.tech === null || ctx.knows(u.tech)) && u.resources.every((r) => ctx.strategic.has(r));
}

/**
 * The most advanced successor of a standard unit type the player can build (steps that cannot be built, e.g. for lack
 * of iron, are skipped) – as a standard unit type, or null.
 */
export function bestSuccessor(ctx: UpgradeContext, type: number): number | null {
  let best: number | null = null;
  for (let next = upgradeOf(type); next !== undefined; next = upgradeOf(next)) if (buildable(ctx, next)) best = next;
  return best;
}

/** Outdated: a successor can be built, so the unit is no longer offered. */
export function isOutdated(ctx: UpgradeContext, type: number): boolean {
  return bestSuccessor(ctx, type) !== null;
}

/** Gold for upgrading `from` to `to`. */
export function upgradeCost(from: number, to: number): number {
  return Math.max(UPGRADE_MIN_GOLD, UPGRADE_GOLD_FACTOR * (UNIT_TYPES[to].cost - UNIT_TYPES[from].cost));
}

/** Upgrade of a unit: target type (the civilization's unique unit where it has one), price and why it is not possible now. */
export interface UpgradeOption {
  to: number;
  cost: number;
  blocker: Msg | null;
}

/** Upgrade option of a unit, or null if its line has no buildable successor. */
export function upgradeOption(state: GameState, u: Unit, ctx: UpgradeContext): UpgradeOption | null {
  const next = bestSuccessor(ctx, u.type);
  if (next === null) return null;
  const to = unitForPeople(peopleOf(state.players[u.owner]), next);
  const cost = upgradeCost(u.type, to);
  return { to, cost, blocker: upgradeBlocker(state, u, cost) };
}

function upgradeBlocker(state: GameState, u: Unit, cost: number): Msg | null {
  const naval = UNIT_TYPES[u.type].naval === true;
  const city = state.cities.find((c) => c.tile === u.tile);
  if (!city || city.owner !== u.owner) return msg(naval ? 'blocker.upgradeHarbor' : 'blocker.upgradeBarracks');
  if (!city.buildings.includes(naval ? BuildingId.Harbor : BuildingId.Barracks)) {
    return msg(naval ? 'blocker.upgradeHarbor' : 'blocker.upgradeBarracks');
  }
  if (u.moves <= 0) return msg('blocker.noMoves');
  if (state.units.some((x) => x.carriedBy === u.id)) return msg('blocker.upgradeCargo');
  const gold = state.players[u.owner].gold;
  if (gold < cost) return msg('blocker.buyGold', { need: cost, have: Math.floor(gold) });
  return null;
}

/** Upgrade the unit. Precondition: option.blocker === null. Keeps health, experience and awards; uses the rest of the turn. */
export function performUpgrade(state: GameState, u: Unit, option: UpgradeOption, events: TurnEvent[]): void {
  const from = u.type;
  state.players[u.owner].gold -= option.cost;
  u.type = option.to;
  for (const a of UNIT_TYPES[option.to].startAwards ?? []) if (!u.awards.includes(a)) u.awards.push(a);
  u.moves = 0;
  u.acted = true;
  u.path = null;
  events.push({ player: u.owner, tile: u.tile, msg: msg('event.unitUpgraded', { from: { unit: from }, to: { unit: option.to }, gold: option.cost }) });
}
