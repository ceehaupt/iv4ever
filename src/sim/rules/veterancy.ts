import type { UnitClass } from './units';

/**
 * Ränge und Auszeichnungen (eigener Entwurf, ersetzt seit Speicherformat 9 den Beförderungsbaum):
 * - Erfahrung bringt automatisch Ränge (Rekrut → Veteran → Elite → Legende) mit pauschalem Stärkebonus.
 * - Jeder Stufenaufstieg gibt eine freie Auszeichnung. Auszeichnungen werden nicht aus einem Baum gewählt,
 *   sondern durch Taten verdient: Erst wenn die Einheit oft genug das Passende getan hat, wird sie angeboten.
 */

export interface RankType {
  name: string;
  icon: string;
  /** Stärkebonus in % (gilt für Angriff, Verteidigung und Fernkampf). */
  strength: number;
}

export const RANKS: readonly RankType[] = [
  { name: 'Rekrut', icon: '', strength: 0 },
  { name: 'Veteran', icon: '🎖️', strength: 10 },
  { name: 'Elite', icon: '🏅', strength: 20 },
  { name: 'Legende', icon: '👑', strength: 30 },
];

/** Erfahrung für Stufe 1–3 (Veteran, Elite, Legende); danach alle +25 EP eine weitere Stufe (nur Auszeichnung). */
export const LEVEL_XP = [5, 15, 30] as const;
const LEVEL_XP_AFTER = 25;

/** Erfahrung, ab der Stufe n erreicht ist (Stufe 0 = Rekrut). */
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
  /** Wie oft die Tat nötig ist, bevor die Auszeichnung angeboten wird. */
  need: number;
  /** Womit sie verdient wird (Anzeige). */
  deed: string;
  /** Für welche Klassen (leer = alle Kampfeinheiten). */
  classes: readonly UnitClass[];
  /** Bonus in Hügeln/Wald/Dschungel (Angriff dorthin und Verteidigung dort). */
  rough?: number;
  vsCity?: number;
  cityDefense?: number;
  vsMounted?: number;
  /** Bonus auf Fernangriffe. */
  rangedPct?: number;
  /** Verteidigungsbonus, wenn verschanzt. */
  fortified?: number;
  moves?: number;
  /** Heilt sich selbst jede Runde, auch nach Kampf oder Bewegung. */
  selfHeal?: number;
  description: string;
}

const LAND: readonly UnitClass[] = ['recon', 'melee', 'ranged', 'mounted', 'siege'];

// Indizes nur hinten anhängen – sie stehen in Speicherständen.
export const AWARDS: readonly AwardType[] = [
  { key: 'woodsman', name: 'Waldkämpfer', icon: '🌲', need: 2, deed: 'Siege oder überstandene Angriffe in Hügeln, Wald oder Dschungel',
    classes: ['recon', 'melee', 'ranged'], rough: 25, description: '+25 % in Hügeln, Wald und Dschungel' },
  { key: 'breacher', name: 'Mauerbrecher', icon: '🧱', need: 2, deed: 'überlebte Angriffe auf Städte (Eroberung zählt doppelt)',
    classes: ['melee', 'mounted', 'siege'], vsCity: 25, description: '+25 % beim Angriff auf Städte' },
  { key: 'warden', name: 'Stadthüter', icon: '🏰', need: 2, deed: 'abgewehrte Nahangriffe in einer Stadt',
    classes: ['melee', 'ranged'], cityDefense: 25, description: '+25 % Verteidigung in Städten' },
  { key: 'horse_bane', name: 'Reiterschreck', icon: '🐴', need: 2, deed: 'besiegte oder abgewehrte Berittene',
    classes: ['melee', 'mounted', 'ranged'], vsMounted: 40, description: '+40 % gegen Berittene' },
  { key: 'forced_march', name: 'Gewaltmarsch', icon: '🥾', need: 10, deed: 'Felder in fremdem Staatsgebiet zurückgelegt',
    classes: LAND, moves: 1, description: '+1 Bewegung' },
  { key: 'tenacious', name: 'Unverwüstlich', icon: '💪', need: 2, deed: 'Kämpfe schwer verwundet (unter 35 LP) überlebt',
    classes: [], selfHeal: 10, description: '+10 LP Heilung je Runde, auch nach Kampf oder Bewegung' },
  { key: 'marksman', name: 'Scharfschütze', icon: '🎯', need: 4, deed: 'Fernangriffe',
    classes: ['ranged', 'siege', 'naval', 'air'], rangedPct: 20, description: '+20 % Fernkampf' },
  { key: 'bulwark', name: 'Bollwerk', icon: '🛡️', need: 2, deed: 'abgewehrte Nahangriffe verschanzt außerhalb von Städten',
    classes: ['melee', 'ranged', 'siege'], fortified: 25, description: '+25 % Verteidigung, wenn verschanzt' },
];

/** Wie viele Auszeichnungen höchstens zur Wahl stehen. */
export const AWARD_OFFER = 2;
