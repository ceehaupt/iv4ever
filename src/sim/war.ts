import { playerTraits } from './rules/leaders';
import { assignTiles, type City, cityAt, recomputeOwnership, type TurnEvent } from './city';
import { type Battlefield, bestDefender, type Fighter, isRough, resolveCombat } from './combat';
import { cargoOf, CommandError, type GameState, isFortified, Orders, refreshVision, type Unit } from './game';
import { tileDistance } from './hex';
import { isWater } from './rules/terrain';
import { cutWarRoutes, isHostile, relation } from './diplomacy';
import { BUILDINGS, BuildingId } from './rules/buildings';
import { UNIT_TYPES, UnitTypeId } from './rules/units';
import { AwardId, AWARDS } from './rules/veterancy';
import { addDeed, gainXp, rankOf, recordCombat } from './veterancy';

/** Gold for destroying a raider camp. */
export const CAMP_REWARD = 25;
export const XP_WIN = 3;
export const XP_RANGED = 1;
export const XP_SURVIVE = 2;
const HEAL_FIELD = 10;
const HEAL_TERRITORY = 15;
const HEAL_CITY = 25;

export interface CombatEvent {
  attacker: number;
  attackerOwner: number;
  attackerType: number;
  defender: number | null;
  defenderOwner: number;
  defenderType: number | null;
  from: number;
  tile: number;
  ranged: boolean;
  dmgAtt: number;
  dmgDef: number;
  attackerDied: boolean;
  defenderDied: boolean;
  capturedCity?: string;
  destroyedCamp?: boolean;
  capturedUnits?: number;
}

export function fighterOf(u: Unit): Fighter {
  return { type: u.type, hp: u.hp, rank: rankOf(u), awards: u.awards, fortified: isFortified(u) };
}

/** A city's defense bonus in % (buildings + owner's wonders), null = no city. */
export function cityDefenseAt(state: GameState, tile: number): number | null {
  const c = cityAt(state, tile);
  if (!c) return null;
  let pct = playerTraits(state.players[c.owner]).cityDefensePct;
  for (const b of c.buildings) pct += BUILDINGS[b].defense;
  for (const other of state.cities) {
    if (other.owner !== c.owner) continue;
    for (const b of other.buildings) pct += BUILDINGS[b].all?.defense ?? 0;
  }
  return pct;
}

/** Name from the recipient's view: "You" only for the human recipient themselves (text per recipient). */
function playerName(state: GameState, id: number, recipient: number, object = false): string {
  const p = state.players[id];
  return p.barbarian ? 'Raiders' : p.human && id === recipient ? (object ? 'you' : 'You') : p.name;
}

/** Verb ending for the subject `id` from the recipient's view: "You attack" vs. "Rome attacks". */
const verbS = (state: GameState, id: number, recipient: number) =>
  state.players[id].barbarian || (state.players[id].human && id === recipient) ? '' : 's';

/**
 * Foreign units on the target tile that defend against or can be attacked by this attacker:
 * same sphere only (land/sea), no aircraft on the ground. Loaded units only count in port
 * (land tile = city) – at sea the ship defends for its cargo.
 */
export function defendersAt(state: GameState, target: number, attacker: Unit): Unit[] {
  const naval = !!UNIT_TYPES[attacker.type].naval;
  const atSea = isWater(state.map.terrain[target]);
  return state.units.filter((o) => o.tile === target && o.owner !== attacker.owner && !!UNIT_TYPES[o.type].naval === naval &&
    !UNIT_TYPES[o.type].air && (!o.carriedBy || !atSea));
}

/** Reason why the unit cannot attack this target – or null. */
export function attackBlocker(state: GameState, u: Unit, target: number): string | null {
  const t = UNIT_TYPES[u.type];
  if (t.strength <= 0 && t.ranged <= 0) return 'This unit cannot attack';
  if (u.moves <= 0) return 'No movement left';
  if (!state.players[u.owner].visible[target]) return 'Target is not visible';
  if (u.carriedBy) return 'Cannot attack from aboard a ship';
  if (t.air) return 'Aircraft fly air strikes (right-click the target)';
  const dist = tileDistance(state.map, u.tile, target);
  const water = isWater(state.map.terrain[target]);
  if (t.naval && !water) return 'Ships only attack ships at sea';
  if (!t.naval && water) return 'Ships at sea can only attack ships';
    // Aircraft on the ground do not defend and are no target for ground/naval attacks.
  const enemies = defendersAt(state, target, u);
  const city = cityAt(state, target);
  const enemyCity = city && city.owner !== u.owner ? city : null;
  const camp = state.camps.some((c) => c.tile === target);
  if (!enemies.length && !enemyCity && !camp) return 'No enemy on this tile';
  const owners = new Set([...enemies.map((o) => o.owner), ...(enemyCity ? [enemyCity.owner] : [])]);
  for (const o of owners) {
    if (!isHostile(state, u.owner, o)) {
      return relation(state, u.owner, o).met ? `Not at war with ${state.players[o].name} – declare war first` : 'Unknown civilization';
    }
  }
  if (t.ranged > 0) {
    if (dist < 1 || dist > t.range) return `Out of range (${t.range} tiles)`;
    if (!enemies.some((o) => UNIT_TYPES[o.type].strength > 0)) return 'No target for ranged attack – a melee unit is needed';
    return null;
  }
  if (dist !== 1) return 'Only adjacent tiles can be attacked';
  return null;
}

/** Carry out an attack. Precondition: attackBlocker(...) === null. */
export function performAttack(state: GameState, u: Unit, target: number, events: TurnEvent[]): CombatEvent {
  const blocker = attackBlocker(state, u, target);
  if (blocker) throw new CommandError(blocker);
  const t = UNIT_TYPES[u.type];
  const ranged = t.ranged > 0;
  const bf: Battlefield = { map: state.map, attackerTile: u.tile, defenderTile: target, cityDefense: cityDefenseAt(state, target) };
  const enemies = defendersAt(state, target, u);
  const att = fighterOf(u);
  const k = bestDefender(enemies.map(fighterOf), att, bf, ranged);
  const city = cityAt(state, target);
  const ev: CombatEvent = {
    attacker: u.id,
    attackerOwner: u.owner,
    attackerType: u.type,
    defender: null,
    defenderOwner: k >= 0 ? enemies[k].owner : city ? city.owner : state.barbarian,
    defenderType: null,
    from: u.tile,
    tile: target,
    ranged,
    dmgAtt: 0,
    dmgDef: 0,
    attackerDied: false,
    defenderDied: false,
  };
  u.moves = 0;
  u.acted = true;
  u.orders = Orders.None;
  u.path = null;
  u.job = null;

  let tileCleared = k < 0;
  if (k >= 0) {
    const d = enemies[k];
    ev.defender = d.id;
    ev.defenderType = d.type;
    const df = fighterOf(d);
    const o = resolveCombat(att, df, bf, ranged, state.rng);
    ev.dmgAtt = o.dmgAtt;
    ev.dmgDef = o.dmgDef;
    u.hp -= o.dmgAtt;
    d.hp -= o.dmgDef;
    d.acted = true;
    ev.attackerDied = o.attackerDies;
    ev.defenderDied = o.defenderDies;
    const an = UNIT_TYPES[u.type].name;
    const dn = UNIT_TYPES[d.type].name;
    recordCombat(u, d, {
      ranged, city: bf.cityDefense !== null, rough: isRough(state.map, target), fortified: df.fortified,
      attackerDied: o.attackerDies, defenderDied: o.defenderDies,
    });
    const xp = (x: Unit, n: number) => gainXp(x, n, events, state.players[x.owner].barbarian === true);
    if (o.defenderDies) {
      // A sunk ship takes its cargo down with it.
      state.units = state.units.filter((x) => x !== d && x.carriedBy !== d.id);
      xp(u, ranged ? XP_RANGED + 1 : XP_WIN);
    } else {
      xp(d, XP_SURVIVE);
      if (ranged) xp(u, XP_RANGED);
    }
    if (o.attackerDies) {
      state.units = state.units.filter((x) => x !== u && x.carriedBy !== u.id);
      xp(d, XP_WIN);
    }
    const verdict = o.defenderDies ? `${dn} defeated` : o.attackerDies ? `${an} fell` : `${dn} −${o.dmgDef} HP`;
    for (const p of new Set([u.owner, d.owner])) {
      const text = `${playerName(state, u.owner, p)} (${an}) attack${verbS(state, u.owner, p)} ${playerName(state, d.owner, p, true)} (${dn}): ${verdict}`;
      events.push({ player: p, text, tile: target });
    }
    // The tile is free if no further defender remains under the same rules as above.
    tileCleared = !ranged && o.defenderDies && !o.attackerDies &&
      !defendersAt(state, target, u).some((x) => UNIT_TYPES[x.type].strength > 0);
  }

  if (tileCleared && !ranged) {
    occupyTile(state, u, target, ev, events);
  }
  refreshVision(state, u.owner);
  if (ev.defenderOwner >= 0) refreshVision(state, ev.defenderOwner);
  return ev;
}

/** Destroy a camp on the tile (reward, except for raiders themselves). true if there was one. */
export function razeCamp(state: GameState, owner: number, tile: number, events: TurnEvent[]): boolean {
  const idx = state.camps.findIndex((c) => c.tile === tile);
  if (idx < 0) return false;
  state.camps.splice(idx, 1);
  if (!state.players[owner].barbarian) {
    state.players[owner].gold += CAMP_REWARD;
    events.push({ player: owner, text: `Raider camp destroyed: +${CAMP_REWARD} gold`, tile });
  }
  return true;
}

/** Take a tile without defenders: capture civilians, conquer a city, destroy a camp, move in. */
function occupyTile(state: GameState, u: Unit, target: number, ev: CombatEvent, events: TurnEvent[]): void {
  const barb = state.players[u.owner].barbarian;
  const civilians = state.units.filter((x) => x.tile === target && x.owner !== u.owner);
  for (const c of civilians) {
    if (barb || UNIT_TYPES[c.type].naval || UNIT_TYPES[c.type].air) {
      // Raiders take no prisoners; ships and aircraft in a captured city are lost.
      state.units = state.units.filter((x) => x !== c);
    } else {
      c.owner = u.owner;
      c.carriedBy = null; // the ship in port is lost (see above)
      if (c.type === UnitTypeId.Settler) c.type = UnitTypeId.Worker;
      c.orders = Orders.None;
      c.path = null;
      c.job = null;
      c.moves = 0;
    }
  }
  if (civilians.length) ev.capturedUnits = civilians.length;
  if (razeCamp(state, u.owner, target, events)) ev.destroyedCamp = true;
  u.tile = target;
  // A ship moving in takes its cargo along.
  for (const c of cargoOf(state, u)) c.tile = target;
  const city = cityAt(state, target);
  if (city && city.owner !== u.owner) {
    ev.capturedCity = city.name;
    addDeed(u, AwardId.Breacher);
    captureCity(state, city, u.owner, events);
  }
}

/** City changes owner: −1 size, build queue cleared, palace moves to the oldest remaining city. */
export function captureCity(state: GameState, city: City, newOwner: number, events: TurnEvent[]): void {
  const old = city.owner;
  city.owner = newOwner;
  state.players[newOwner].foundedCity = true;
  city.size = Math.max(1, city.size - 1);
  city.queue = [];
  city.prodStored = 0;
  city.locked = [];
  const hadPalace = city.buildings.includes(BuildingId.Palace);
  city.buildings = city.buildings.filter((b) => b !== BuildingId.Palace);
  if (hadPalace) {
    const next = state.cities.filter((c) => c.owner === old).sort((a, b) => a.id - b.id)[0];
    if (next) next.buildings.push(BuildingId.Palace);
  }
  for (const p of new Set([old, newOwner])) {
    events.push({ player: p, text: `${playerName(state, newOwner, p)} capture${verbS(state, newOwner, p)} ${city.name}`, tile: city.tile, city: city.id });
  }
  recomputeOwnership(state);
  for (const c of state.cities) assignTiles(state, c);
  for (const p of [old, newOwner]) refreshVision(state, p);
  cutWarRoutes(state, events);
  checkEliminations(state, events, newOwner);
}

/**
 * Civilizations without a city are eliminated (game option elimination = 'cities', default). Before the first founding
 * a settler counts as a city-to-be. With 'units' a civilization is only eliminated once it has neither cities nor units.
 * The eliminated player's remaining units and open offers disappear. `by` = the player who just captured a city.
 */
export function checkEliminations(state: GameState, events: TurnEvent[], by?: number): void {
  const untilLastUnit = state.options.elimination === 'units';
  for (const p of state.players) {
    if (p.barbarian || !p.alive || state.cities.some((c) => c.owner === p.id)) continue;
    if (untilLastUnit && state.units.some((x) => x.owner === p.id)) continue;
    if (!p.foundedCity && state.units.some((x) => x.owner === p.id && x.type === UnitTypeId.Settler)) continue;
    p.alive = false;
    state.units = state.units.filter((x) => x.owner !== p.id);
    state.diplomacy.pending = state.diplomacy.pending.filter((x) => x.from !== p.id && x.to !== p.id);
    const conqueror = by !== undefined && by !== p.id ? by : undefined;
    for (const o of state.players) {
      events.push({ player: o.id, text: `${p.name} has been destroyed`, tile: -1, eliminated: p.id, ...(conqueror !== undefined ? { by: conqueror } : {}) });
    }
  }
}

/** Healing at the start of the turn for units that neither fought nor moved last turn. */
export function healUnits(state: GameState): void {
  for (const u of state.units) {
    if (u.hp < 100) {
      let heal = 0;
      for (const a of u.awards) heal += AWARDS[a].selfHeal ?? 0;
      if (!u.acted) {
        const city = cityAt(state, u.tile);
        heal += city && city.owner === u.owner ? HEAL_CITY : state.tileOwner[u.tile] === u.owner ? HEAL_TERRITORY : HEAL_FIELD;
      }
      u.hp = Math.min(100, u.hp + heal);
    }
    u.acted = false;
  }
}
