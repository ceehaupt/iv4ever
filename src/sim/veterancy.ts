import { msg } from '../i18n/msg';
import type { TurnEvent } from './city';
import type { Unit } from './game';
import { AWARD_OFFER, AwardId, AWARDS, type AwardType, levelForXp, RANKS, rankOfLevel } from './rules/veterancy';
import { UNIT_TYPES } from './rules/units';

/** Hit points healed by a level-up. */
export const LEVEL_HEAL = 25;
/** Below this HP a survived fight counts as "badly wounded". */
const WOUNDED_HP = 35;

export function rankOf(u: Pick<Unit, 'level'>): number {
  return rankOfLevel(u.level);
}

/** Deed counters (per award) – older units/saves may have lists that are too short. */
function deeds(u: Unit): number[] {
  while (u.deeds.length < AWARDS.length) u.deeds.push(0);
  return u.deeds;
}

export function addDeed(u: Unit, award: number, n = 1): void {
  if (UNIT_TYPES[u.type].strength <= 0) return;
  deeds(u)[award] += n;
}

export function awardFits(type: number, a: AwardType): boolean {
  return a.classes.length === 0 || a.classes.includes(UNIT_TYPES[type].cls);
}

/**
 * Selectable awards: only with a free pick (level-up) and only earned ones,
 * the most over-fulfilled first (at most AWARD_OFFER).
 */
export function awardChoices(u: Unit): number[] {
  if (u.picks <= 0 || UNIT_TYPES[u.type].strength <= 0) return [];
  const d = deeds(u);
  return AWARDS.map((a, id) => ({ a, id }))
    .filter(({ a, id }) => !u.awards.includes(id) && awardFits(u.type, a) && d[id] >= a.need)
    .sort((x, y) => d[y.id] / y.a.need - d[x.id] / x.a.need || x.id - y.id)
    .slice(0, AWARD_OFFER)
    .map(({ id }) => id);
}

/** Progress towards matching awards not yet received (for display). */
export function awardProgress(u: Unit): { award: number; have: number; need: number }[] {
  if (UNIT_TYPES[u.type].strength <= 0) return [];
  const d = deeds(u);
  return AWARDS.map((a, id) => ({ a, id }))
    .filter(({ a, id }) => !u.awards.includes(id) && awardFits(u.type, a) && d[id] > 0)
    .map(({ a, id }) => ({ award: id, have: Math.min(d[id], a.need), need: a.need }));
}

/** Grant experience; a level-up heals, grants a pick and reports a new rank. */
export function gainXp(u: Unit, xp: number, events?: TurnEvent[], playerIsBarbarian = false): void {
  u.xp += xp;
  const level = levelForXp(u.xp);
  if (level <= u.level) return;
  const oldRank = rankOf(u);
  u.picks += level - u.level;
  u.hp = Math.min(100, u.hp + LEVEL_HEAL * (level - u.level));
  u.level = level;
  const rank = rankOf(u);
  if (events && !playerIsBarbarian) {
    const m = rank > oldRank
      ? msg('event.rankUp', { unit: { unit: u.type }, rank: { rank }, icon: RANKS[rank].icon })
      : msg('event.awardReady', { unit: { unit: u.type } });
    events.push({ player: u.owner, msg: m, tile: u.tile });
  }
}

export interface CombatFacts {
  ranged: boolean;
  /** Target tile is a city. */
  city: boolean;
  /** Target tile is hills, forest or jungle. */
  rough: boolean;
  /** Defender was fortified. */
  fortified: boolean;
  attackerDied: boolean;
  defenderDied: boolean;
}

/** Record deeds from a fight (call after hit points have been deducted). */
export function recordCombat(att: Unit, def: Unit, f: CombatFacts): void {
  const attMounted = UNIT_TYPES[att.type].cls === 'mounted';
  const defMounted = UNIT_TYPES[def.type].cls === 'mounted';
  if (!f.attackerDied) {
    if (f.ranged) addDeed(att, AwardId.Marksman);
    else if (f.city) addDeed(att, AwardId.Breacher);
    if (f.rough && f.defenderDied) addDeed(att, AwardId.Woodsman);
    if (defMounted && f.defenderDied) addDeed(att, AwardId.HorseBane);
    if (att.hp < WOUNDED_HP) addDeed(att, AwardId.Tenacious);
  }
  // Defender: counts only against melee attacks – sitting out bombardment is no deed.
  if (!f.defenderDied && !f.ranged) {
    if (f.city) addDeed(def, AwardId.Warden);
    else if (f.fortified) addDeed(def, AwardId.Bulwark);
    if (f.rough) addDeed(def, AwardId.Woodsman);
    if (attMounted) addDeed(def, AwardId.HorseBane);
    if (def.hp < WOUNDED_HP) addDeed(def, AwardId.Tenacious);
  }
}

/** Sum of an award value. */
export function awardSum(awards: readonly number[], key: keyof AwardType): number {
  let sum = 0;
  for (const a of awards) sum += (AWARDS[a][key] as number | undefined) ?? 0;
  return sum;
}

/** New unit: level from starting experience, one free pick per level. */
export function initVeterancy(u: Unit): void {
  u.level = levelForXp(u.xp);
  u.picks = u.level;
  deeds(u);
}

/** For save games up to format 8: roughly map old promotions to awards. */
const LEGACY_PROMOTION_AWARD: readonly (number | null)[] = [
  null, null, null, // Combat I–III → covered by rank
  AwardId.Woodsman, AwardId.Breacher, null, AwardId.Warden, null, AwardId.HorseBane, AwardId.ForcedMarch, AwardId.Tenacious,
];

export function migrateLegacyUnit(u: Unit & { promotions?: number[] }): void {
  const old = u.promotions ?? [];
  delete u.promotions;
  u.awards = [...new Set(old.map((p) => LEGACY_PROMOTION_AWARD[p] ?? null).filter((a): a is number => a !== null))];
  u.deeds = AWARDS.map(() => 0);
  u.level = levelForXp(u.xp ?? 0);
  // Free picks: what the level allows, minus the awards carried over.
  u.picks = Math.max(0, u.level - u.awards.length);
}
