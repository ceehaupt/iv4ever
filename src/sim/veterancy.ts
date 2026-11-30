import type { TurnEvent } from './city';
import type { Unit } from './game';
import { AWARD_OFFER, AwardId, AWARDS, type AwardType, levelForXp, RANKS, rankOfLevel } from './rules/veterancy';
import { UNIT_TYPES } from './rules/units';

/** Lebenspunkte, die ein Stufenaufstieg heilt. */
export const LEVEL_HEAL = 25;
/** Unter dieser LP-Zahl gilt ein überlebter Kampf als „schwer verwundet“. */
const WOUNDED_HP = 35;

export function rankOf(u: Pick<Unit, 'level'>): number {
  return rankOfLevel(u.level);
}

/** Taten-Zähler (je Auszeichnung) – ältere Einheiten/Stände haben eventuell zu kurze Listen. */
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
 * Wählbare Auszeichnungen: nur mit freier Wahl (Stufenaufstieg) und nur verdiente,
 * die am weitesten übererfüllten zuerst (höchstens AWARD_OFFER).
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

/** Fortschritt zu noch nicht erhaltenen, passenden Auszeichnungen (für die Anzeige). */
export function awardProgress(u: Unit): { award: number; have: number; need: number }[] {
  if (UNIT_TYPES[u.type].strength <= 0) return [];
  const d = deeds(u);
  return AWARDS.map((a, id) => ({ a, id }))
    .filter(({ a, id }) => !u.awards.includes(id) && awardFits(u.type, a) && d[id] > 0)
    .map(({ a, id }) => ({ award: id, have: Math.min(d[id], a.need), need: a.need }));
}

/** Erfahrung gutschreiben; Stufenaufstieg heilt, gibt eine Wahl und meldet einen neuen Rang. */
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
    const name = UNIT_TYPES[u.type].name;
    const text = rank > oldRank ? `${name} ist jetzt ${RANKS[rank].name} ${RANKS[rank].icon}` : `${name} kann eine weitere Auszeichnung erhalten`;
    events.push({ player: u.owner, text, tile: u.tile });
  }
}

export interface CombatFacts {
  ranged: boolean;
  /** Zielfeld ist eine Stadt. */
  city: boolean;
  /** Zielfeld ist Hügel, Wald oder Dschungel. */
  rough: boolean;
  /** Verteidiger war verschanzt. */
  fortified: boolean;
  attackerDied: boolean;
  defenderDied: boolean;
}

/** Taten aus einem Kampf verbuchen (nach dem Abzug der Lebenspunkte aufrufen). */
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
  // Verteidiger: zählt nur gegen Nahangriffe – Beschuss auszusitzen ist keine Tat.
  if (!f.defenderDied && !f.ranged) {
    if (f.city) addDeed(def, AwardId.Warden);
    else if (f.fortified) addDeed(def, AwardId.Bulwark);
    if (f.rough) addDeed(def, AwardId.Woodsman);
    if (attMounted) addDeed(def, AwardId.HorseBane);
    if (def.hp < WOUNDED_HP) addDeed(def, AwardId.Tenacious);
  }
}

/** Summe eines Auszeichnungswerts. */
export function awardSum(awards: readonly number[], key: keyof AwardType): number {
  let sum = 0;
  for (const a of awards) sum += (AWARDS[a][key] as number | undefined) ?? 0;
  return sum;
}

/** Neue Einheit: Stufe aus der Starterfahrung, je Stufe eine freie Wahl. */
export function initVeterancy(u: Unit): void {
  u.level = levelForXp(u.xp);
  u.picks = u.level;
  deeds(u);
}

/** Für Speicherstände bis Format 8: alte Beförderungen grob auf Auszeichnungen abbilden. */
const LEGACY_PROMOTION_AWARD: readonly (number | null)[] = [
  null, null, null, // Kampferprobt I–III → steckt im Rang
  AwardId.Woodsman, AwardId.Breacher, null, AwardId.Warden, null, AwardId.HorseBane, AwardId.ForcedMarch, AwardId.Tenacious,
];

export function migrateLegacyUnit(u: Unit & { promotions?: number[] }): void {
  const old = u.promotions ?? [];
  delete u.promotions;
  u.awards = [...new Set(old.map((p) => LEGACY_PROMOTION_AWARD[p] ?? null).filter((a): a is number => a !== null))];
  u.deeds = AWARDS.map(() => 0);
  u.level = levelForXp(u.xp ?? 0);
  // Freie Wahlen: was die Stufe hergibt, abzüglich der übernommenen Auszeichnungen.
  u.picks = Math.max(0, u.level - u.awards.length);
}
