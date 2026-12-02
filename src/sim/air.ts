// Aviation (our own design, see docs/RULES.md):
// - Aircraft are based in an own city or on an own carrier; they do not move across the map.
// - One mission per turn: air strike on a target within the operational radius, or rebase (up to double the radius).
// - Before every air strike, enemy fighters (radius) and anti-air (surroundings) intercept – each once per turn.
// - Aircraft do not defend tiles; they are lost in captured cities or with sunk carriers.
import { cityAt, type TurnEvent } from './city';
import { type Battlefield, bestDefender, resolveAirDuel, resolveCombat } from './combat';
import { cargoOf, CommandError, type GameState, Orders, refreshVision, type Unit } from './game';
import { tileDistance } from './hex';
import { isHostile, relation } from './diplomacy';
import { isWater } from './rules/terrain';
import { isAir, UNIT_TYPES } from './rules/units';
import { type CombatEvent, cityDefenseAt, fighterOf, XP_RANGED, XP_SURVIVE } from './war';
import { gainXp, recordCombat } from './veterancy';

/** Units fighting on the ground or at sea (aircraft do not defend tiles). */
export const isSurfaceFighter = (u: Unit) => UNIT_TYPES[u.type].strength > 0 && !isAir(u.type);

/** Targets of an air strike: combat units; at sea only the ship, not its cargo (as in ground combat). */
function airTargets(state: GameState, u: Unit, target: number): Unit[] {
  const atSea = isWater(state.map.terrain[target]);
  return state.units.filter((o) => o.tile === target && o.owner !== u.owner && isSurfaceFighter(o) && !(atSea && o.carriedBy));
}

/** Free aircraft slots of a carrier. */
export function airSlots(state: GameState, carrier: Unit): number {
  return (UNIT_TYPES[carrier.type].airCargo ?? 0) - cargoOf(state, carrier).filter((c) => isAir(c.type)).length;
}

/** Reason why this air strike is not possible – or null. */
export function airStrikeBlocker(state: GameState, u: Unit, target: number): string | null {
  const t = UNIT_TYPES[u.type];
  if (!t.air) return 'Only aircraft fly air strikes';
  if (u.moves <= 0) return 'This aircraft has already flown a mission this turn';
  if (!state.players[u.owner].visible[target]) return 'Target is not visible';
  if (tileDistance(state.map, u.tile, target) > t.range) return `Out of range (operational radius ${t.range} tiles)`;
  const enemies = airTargets(state, u, target);
  if (!enemies.length) return 'No target – air strikes hit units (including in cities and at sea)';
  for (const o of new Set(enemies.map((e) => e.owner))) {
    if (!isHostile(state, u.owner, o)) {
      return relation(state, u.owner, o).met ? `Not at war with ${state.players[o].name} – declare war first` : 'Unknown civilization';
    }
  }
  return null;
}

/** Interception: enemy fighters within radius and anti-air around the target, each once per turn. */
function intercept(state: GameState, u: Unit, target: number, events: TurnEvent[], combats: CombatEvent[]): boolean {
  const hostile = (o: Unit) => o.owner !== u.owner && isHostile(state, u.owner, o.owner);
  const defenders = state.units.filter((o) => hostile(o) && o.interceptedTurn !== state.turn && (
    (UNIT_TYPES[o.type].interceptor && tileDistance(state.map, o.tile, target) <= UNIT_TYPES[o.type].range) ||
    (UNIT_TYPES[o.type].antiAir && !o.carriedBy && tileDistance(state.map, o.tile, target) <= UNIT_TYPES[o.type].antiAir!)
  ));
  // Strongest defense first; fighters before anti-air.
  defenders.sort((a, b) => Number(!!UNIT_TYPES[b.type].interceptor) - Number(!!UNIT_TYPES[a.type].interceptor) || b.hp - a.hp || a.id - b.id);
  for (const d of defenders) {
    if (!state.units.includes(d) || d.hp <= 0) continue;
    d.interceptedTurn = state.turn;
    const jet = !!UNIT_TYPES[d.type].interceptor;
    // Interceptor: dogfight (both take damage). Anti-air: only shoots.
    const o = resolveAirDuel(fighterOf(d), fighterOf(u), !jet, state.rng);
    d.hp -= o.dmgAtt;
    u.hp -= o.dmgDef;
    const name = UNIT_TYPES[d.type].name;
    combats.push({
      attacker: d.id, attackerOwner: d.owner, attackerType: d.type, defender: u.id, defenderOwner: u.owner, defenderType: u.type,
      from: d.tile, tile: u.tile, ranged: !jet, dmgAtt: o.dmgAtt, dmgDef: o.dmgDef, attackerDied: o.attackerDies, defenderDied: o.defenderDies,
    });
    if (o.attackerDies) state.units = state.units.filter((x) => x !== d);
    if (o.defenderDies) {
      state.units = state.units.filter((x) => x !== u);
      for (const p of [u.owner, d.owner]) events.push({ player: p, text: `${name} shoots down ${UNIT_TYPES[u.type].name}`, tile: target });
      return false;
    }
    for (const p of [u.owner, d.owner]) events.push({ player: p, text: `${name} intercepts ${UNIT_TYPES[u.type].name} (−${o.dmgDef} HP)`, tile: target });
  }
  return true;
}

/** Carry out an air strike (including interception). */
export function airStrike(state: GameState, u: Unit, target: number, events: TurnEvent[]): CombatEvent[] {
  const blocker = airStrikeBlocker(state, u, target);
  if (blocker) throw new CommandError(blocker);
  u.moves = 0;
  u.acted = true;
  u.orders = Orders.None;
  const combats: CombatEvent[] = [];
  if (!intercept(state, u, target, events, combats)) return combats;
  const bf: Battlefield = { map: state.map, attackerTile: u.tile, defenderTile: target, cityDefense: cityDefenseAt(state, target) };
  const enemies = airTargets(state, u, target);
  const att = fighterOf(u);
  const k = bestDefender(enemies.map(fighterOf), att, bf, true);
  if (k < 0) return combats;
  const d = enemies[k];
  const o = resolveCombat(att, fighterOf(d), bf, true, state.rng);
  d.hp -= o.dmgDef;
  d.acted = true;
  recordCombat(u, d, { ranged: true, city: bf.cityDefense !== null, rough: false, fortified: false, attackerDied: false, defenderDied: o.defenderDies });
  gainXp(u, XP_RANGED, events);
  if (!o.defenderDies) gainXp(d, XP_SURVIVE, events);
  combats.push({
    attacker: u.id, attackerOwner: u.owner, attackerType: u.type, defender: d.id, defenderOwner: d.owner, defenderType: d.type,
    from: u.tile, tile: target, ranged: true, dmgAtt: 0, dmgDef: o.dmgDef, attackerDied: false, defenderDied: o.defenderDies,
  });
  const an = UNIT_TYPES[u.type].name;
  const dn = UNIT_TYPES[d.type].name;
  if (o.defenderDies) {
    // Sunk ships take their cargo (including aircraft) down with them.
    state.units = state.units.filter((x) => x !== d && x.carriedBy !== d.id);
    gainXp(u, XP_RANGED, events);
    for (const p of [u.owner, d.owner]) events.push({ player: p, text: `${an} destroys ${dn}`, tile: target });
  } else {
    for (const p of [u.owner, d.owner]) events.push({ player: p, text: `${an} hits ${dn} (−${o.dmgDef} HP)`, tile: target });
  }
  refreshVision(state, u.owner);
  return combats;
}

/** Reason why the aircraft cannot rebase there – or null. */
export function rebaseBlocker(state: GameState, u: Unit, target: number): string | null {
  const t = UNIT_TYPES[u.type];
  if (!t.air) return 'Only aircraft can rebase';
  if (u.moves <= 0) return 'This aircraft has already flown a mission this turn';
  if (target === u.tile) return 'The aircraft is already there';
  if (tileDistance(state.map, u.tile, target) > t.range * 2) return `Too far (rebase up to ${t.range * 2} tiles)`;
  const city = cityAt(state, target);
  if (city?.owner === u.owner) return null;
  const carrier = state.units.find((o) => o.tile === target && o.owner === u.owner && (UNIT_TYPES[o.type].airCargo ?? 0) > 0 && airSlots(state, o) > 0);
  return carrier ? null : 'Target must be an own city or an own carrier with a free slot';
}

export function rebase(state: GameState, u: Unit, target: number): void {
  const blocker = rebaseBlocker(state, u, target);
  if (blocker) throw new CommandError(blocker);
  const city = cityAt(state, target);
  const carrier = city?.owner === u.owner ? undefined
    : state.units.find((o) => o.tile === target && o.owner === u.owner && (UNIT_TYPES[o.type].airCargo ?? 0) > 0 && airSlots(state, o) > 0);
  u.tile = target;
  u.carriedBy = carrier ? carrier.id : null;
  u.moves = 0;
  u.acted = true;
  u.orders = Orders.None;
  u.path = null;
  refreshVision(state, u.owner);
}
