import { detPow } from './detmath';
import { neighborOf } from './hex';
import { type GameMap, hasRiver } from './map';
import type { Rng } from './rng';
import { Feature, Relief, RIVER_DEFENSE, tileDefense } from './rules/terrain';
import { UNIT_TYPES } from './rules/units';
import { AWARDS, type AwardType, RANKS } from './rules/veterancy';

/**
 * Combat rules (our own design, see docs/RULES.md):
 * - Every unit has 100 hit points; wounded units fight weaker (50% + 50% × HP share).
 * - Damage per side = 28 × (own strength / enemy strength)^1.3 × random (0.8–1.2).
 * - Melee: both sides take damage. Ranged: only the defender.
 * - If both drop to 0, the side with the smaller deficit survives with 1 HP (tie: defender).
 */

export interface Fighter {
  type: number;
  hp: number;
  /** Rank 0–3 (rules/veterancy.ts). */
  rank: number;
  awards: readonly number[];
  fortified: boolean;
}

export interface Battlefield {
  map: GameMap;
  attackerTile: number;
  defenderTile: number;
  /** Additional defense bonus of the city on the target tile in % (null = no city). */
  cityDefense: number | null;
}

export const MAX_HP = 100;
export const BASE_CITY_DEFENSE = 25;
export const FORTIFY_BONUS = 25;
const BASE_DAMAGE = 28;
const EXPONENT = 1.3;
const ROLL_MIN = 0.8;
const ROLL_MAX = 1.2;

function award(f: Fighter, key: keyof AwardType): number {
  let sum = 0;
  for (const a of f.awards) sum += (AWARDS[a][key] as number | undefined) ?? 0;
  return sum;
}

function rankBonus(f: Fighter): number {
  return RANKS[f.rank]?.strength ?? 0;
}

function hpFactor(hp: number): number {
  return 0.5 + (0.5 * Math.max(0, hp)) / MAX_HP;
}

export function isRough(map: GameMap, tile: number): boolean {
  const f = map.feature[tile];
  return map.relief[tile] === Relief.Hill || f === Feature.Forest || f === Feature.Jungle;
}

/** Is there a river between two neighboring tiles? */
export function riverBetween(map: GameMap, a: number, b: number): boolean {
  for (let d = 0; d < 6; d++) if (neighborOf(map, a, d) === b) return hasRiver(map, a, d);
  return false;
}

export function attackPower(att: Fighter, def: Fighter, bf: Battlefield, ranged: boolean): number {
  const t = UNIT_TYPES[att.type];
  const dt = UNIT_TYPES[def.type];
  const base = ranged ? t.ranged : t.strength;
  let pct = rankBonus(att);
  pct += t.vs?.[dt.cls] ?? 0;
  if (ranged) pct += award(att, 'rangedPct');
  if (dt.cls === 'mounted') pct += award(att, 'vsMounted');
  if (bf.cityDefense !== null) pct += (t.vsCity ?? 0) + award(att, 'vsCity');
  if (isRough(bf.map, bf.defenderTile)) pct += award(att, 'rough');
  return base * (1 + pct / 100) * hpFactor(att.hp);
}

export function defensePower(def: Fighter, att: Fighter, bf: Battlefield, ranged: boolean): number {
  const t = UNIT_TYPES[def.type];
  const at = UNIT_TYPES[att.type];
  const m = bf.map;
  let pct = rankBonus(def);
  pct += tileDefense(m.relief[bf.defenderTile], m.feature[bf.defenderTile]);
  if (!ranged && riverBetween(m, bf.attackerTile, bf.defenderTile)) pct += RIVER_DEFENSE;
  if (def.fortified) pct += FORTIFY_BONUS + award(def, 'fortified');
  if (bf.cityDefense !== null) pct += BASE_CITY_DEFENSE + bf.cityDefense + (t.cityDefense ?? 0) + award(def, 'cityDefense');
  if (isRough(m, bf.defenderTile)) pct += award(def, 'rough');
  pct += t.vs?.[at.cls] ?? 0;
  if (at.cls === 'mounted') pct += award(def, 'vsMounted');
  return t.strength * (1 + pct / 100) * hpFactor(def.hp);
}

/** Bounds of the strength ratio – real fights lie well within; protects against 0 and ∞ (e.g. attacker without strength). */
const RATIO_MIN = 1e-3;
const RATIO_MAX = 1e3;

function damage(ratio: number, roll: number): number {
  const r = ratio > RATIO_MAX ? RATIO_MAX : ratio < RATIO_MIN ? RATIO_MIN : ratio;
  return Math.max(1, Math.min(MAX_HP, Math.round(BASE_DAMAGE * detPow(r, EXPONENT) * roll)));
}

export interface CombatOutcome {
  dmgDef: number;
  dmgAtt: number;
  attackerDies: boolean;
  defenderDies: boolean;
}

function outcome(att: Fighter, def: Fighter, A: number, D: number, ranged: boolean, r1: number, r2: number): CombatOutcome {
  const ratio = A / Math.max(0.01, D);
  const dmgDef = damage(ratio, r1);
  const dmgAtt = ranged ? 0 : damage(1 / ratio, r2);
  const attLeft = att.hp - dmgAtt;
  const defLeft = def.hp - dmgDef;
  let attackerDies = attLeft <= 0;
  let defenderDies = defLeft <= 0;
  let finalDef = Math.min(dmgDef, def.hp);
  let finalAtt = Math.min(dmgAtt, att.hp);
  if (attackerDies && defenderDies) {
    // Both would be dead: the smaller deficit survives with 1 HP, on a tie the defender.
    if (attLeft > defLeft) {
      attackerDies = false;
      finalAtt = att.hp - 1;
    } else {
      defenderDies = false;
      finalDef = def.hp - 1;
    }
  }
  return { dmgDef: finalDef, dmgAtt: finalAtt, attackerDies, defenderDies };
}

/** Resolve combat with randomness (deterministic via the game RNG). */
export function resolveCombat(att: Fighter, def: Fighter, bf: Battlefield, ranged: boolean, rng: Rng): CombatOutcome {
  const A = attackPower(att, def, bf, ranged);
  const D = defensePower(def, att, bf, ranged);
  return outcome(att, def, A, D, ranged, rng.range(ROLL_MIN, ROLL_MAX), rng.range(ROLL_MIN, ROLL_MAX));
}

export interface Prediction {
  attack: number;
  defense: number;
  /** Probability that the defender dies and the attacker survives. */
  win: number;
  /** Probability that the attacker dies. */
  loss: number;
  dmgDef: [number, number];
  dmgAtt: [number, number];
}

/**
 * Air combat without terrain: interceptor vs. aircraft (both take damage) or anti-air vs. aircraft
 * (`ranged`: only the aircraft). Strengths are the pure combat values; hit points and rank count.
 */
export function resolveAirDuel(att: Fighter, def: Fighter, ranged: boolean, rng: Rng): CombatOutcome {
  const A = UNIT_TYPES[att.type].strength * (1 + rankBonus(att) / 100) * hpFactor(att.hp);
  const D = UNIT_TYPES[def.type].strength * (1 + rankBonus(def) / 100) * hpFactor(def.hp);
  return outcome(att, def, A, D, ranged, rng.range(ROLL_MIN, ROLL_MAX), rng.range(ROLL_MIN, ROLL_MAX));
}

/** Prediction over a grid of random values (same rules as resolveCombat). */
export function predictCombat(att: Fighter, def: Fighter, bf: Battlefield, ranged: boolean): Prediction {
  const A = attackPower(att, def, bf, ranged);
  const D = defensePower(def, att, bf, ranged);
  const steps = 11;
  let win = 0;
  let loss = 0;
  let n = 0;
  const dd: number[] = [];
  const da: number[] = [];
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < steps; j++) {
      const r1 = ROLL_MIN + ((ROLL_MAX - ROLL_MIN) * i) / (steps - 1);
      const r2 = ROLL_MIN + ((ROLL_MAX - ROLL_MIN) * j) / (steps - 1);
      const o = outcome(att, def, A, D, ranged, r1, r2);
      if (o.defenderDies && !o.attackerDies) win++;
      if (o.attackerDies) loss++;
      dd.push(o.dmgDef);
      da.push(o.dmgAtt);
      n++;
    }
  }
  return {
    attack: A,
    defense: D,
    win: win / n,
    loss: loss / n,
    dmgDef: [Math.min(...dd), Math.max(...dd)],
    dmgAtt: [Math.min(...da), Math.max(...da)],
  };
}

/** Best defender of a stack against this attacker (index), -1 = none can fight. */
export function bestDefender(defenders: readonly Fighter[], att: Fighter, bf: Battlefield, ranged: boolean): number {
  let best = -1;
  let bestPower = -1;
  defenders.forEach((d, k) => {
    if (UNIT_TYPES[d.type].strength <= 0) return;
    const p = defensePower(d, att, bf, ranged);
    if (p > bestPower) {
      bestPower = p;
      best = k;
    }
  });
  return best;
}
