import type { UnitClass } from './units';

/**
 * Ranks and awards (our own design, replacing the promotion tree since save format 9):
 * - Experience automatically grants ranks (Recruit → Veteran → Elite → Legend) with a flat strength bonus.
 * - Every level-up grants a free award. Awards are not picked from a tree but earned through deeds:
 *   only once the unit has done the matching thing often enough is the award offered.
 */

export interface RankType {
  name: string;
  icon: string;
  /** Strength bonus in % (applies to attack, defense and ranged combat). */
  strength: number;
}

export const RANKS: readonly RankType[] = [
  { name: 'Recruit', icon: '', strength: 0 },
  { name: 'Veteran', icon: '🎖️', strength: 10 },
  { name: 'Elite', icon: '🏅', strength: 20 },
  { name: 'Legend', icon: '👑', strength: 30 },
];

/** Experience for levels 1–3 (Veteran, Elite, Legend); after that one more level every +25 XP (award only). */
export const LEVEL_XP = [5, 15, 30] as const;
const LEVEL_XP_AFTER = 25;

/** Experience at which level n is reached (level 0 = Recruit). */
export function xpForLevel(level: number): number {
  if (level <= 0) return 0;
  if (level <= LEVEL_XP.length) return LEVEL_XP[level - 1];
  return LEVEL_XP[LEVEL_XP.length - 1] + (level - LEVEL_XP.length) * LEVEL_XP_AFTER;
}

export function levelForXp(xp: number): number {
  let n = 0;
  while (xp >= xpForLevel(n + 1)) n++;
  return n;
}

export function rankOfLevel(level: number): number {
  return Math.min(RANKS.length - 1, Math.max(0, level));
}

export const AwardId = {
  Woodsman: 0,
  Breacher: 1,
  Warden: 2,
  HorseBane: 3,
  ForcedMarch: 4,
  Tenacious: 5,
  Marksman: 6,
  Bulwark: 7,
} as const;

export interface AwardType {
  key: string;
  name: string;
  icon: string;
  /** How often the deed is required before the award is offered. */
  need: number;
  /** How it is earned (display). */
  deed: string;
  /** Which classes (empty = all combat units). */
  classes: readonly UnitClass[];
  /** Bonus in hills/forest/jungle (attacking into and defending there). */
  rough?: number;
  vsCity?: number;
  cityDefense?: number;
  vsMounted?: number;
  /** Bonus on ranged attacks. */
  rangedPct?: number;
  /** Defense bonus when fortified. */
  fortified?: number;
  moves?: number;
  /** Heals itself every turn, even after combat or movement. */
  selfHeal?: number;
  description: string;
}

const LAND: readonly UnitClass[] = ['recon', 'melee', 'ranged', 'mounted', 'siege'];

// Only append indices at the end – they are stored in save games.
export const AWARDS: readonly AwardType[] = [
  { key: 'woodsman', name: 'Woodsman', icon: '🌲', need: 2, deed: 'victories or survived attacks in hills, forest or jungle',
    classes: ['recon', 'melee', 'ranged'], rough: 25, description: '+25% in hills, forest and jungle' },
  { key: 'breacher', name: 'Breacher', icon: '🧱', need: 2, deed: 'survived attacks on cities (a capture counts double)',
    classes: ['melee', 'mounted', 'siege'], vsCity: 25, description: '+25% when attacking cities' },
  { key: 'warden', name: 'Warden', icon: '🏰', need: 2, deed: 'repelled melee attacks in a city',
    classes: ['melee', 'ranged'], cityDefense: 25, description: '+25% defense in cities' },
  { key: 'horse_bane', name: 'Horse Bane', icon: '🐴', need: 2, deed: 'defeated or repelled mounted units',
    classes: ['melee', 'mounted', 'ranged'], vsMounted: 40, description: '+40% against mounted units' },
  { key: 'forced_march', name: 'Forced March', icon: '🥾', need: 10, deed: 'tiles traveled in foreign territory',
    classes: LAND, moves: 1, description: '+1 movement' },
  { key: 'tenacious', name: 'Tenacious', icon: '💪', need: 2, deed: 'fights survived badly wounded (below 35 HP)',
    classes: [], selfHeal: 10, description: '+10 HP healing per turn, even after combat or movement' },
  { key: 'marksman', name: 'Marksman', icon: '🎯', need: 4, deed: 'ranged attacks',
    classes: ['ranged', 'siege', 'naval', 'air'], rangedPct: 20, description: '+20% ranged combat' },
  { key: 'bulwark', name: 'Bulwark', icon: '🛡️', need: 2, deed: 'repelled melee attacks while fortified outside cities',
    classes: ['melee', 'ranged', 'siege'], fortified: 25, description: '+25% defense when fortified' },
];

/** Maximum number of awards offered to choose from. */
export const AWARD_OFFER = 2;
