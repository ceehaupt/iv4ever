import { isMajor } from './players';
import { cityStates, influenceOf } from './cityStates';
import { type CityStateKind, GIFT_AMOUNTS, giftInfluence, INFLUENCE_ALLY, INFLUENCE_FRIEND } from './rules/cityStates';
import { relation } from './diplomacy';
import { availableItems, type BuildItem, type City, cityAt, cityRadius, cityReport, foundingBlocker, playerContext, type PlayerContext } from './city';
import { predictCombat } from './combat';
import { economy, type GameState, Orders, type Player, ROUTE_MIN_DISTANCE, ROUTES_PER_CITY, type Unit } from './game';
import { freeSiteScore, isMilitary, landmasses, moveTo, type Out, power, run } from './aiCommon';
import { bestOverseasScore, canShipSettlers, navalTurn, SEA_SCOUT_TURN } from './aiNaval';
import { cityPollution } from './environment';
import { FAITH_BUILDINGS, foundBlocker, maxReligions, stateReligion, type TenetKey } from './religion';
import { airBuildWish, airTurn } from './aiAir';
import { forEachNeighbor, tileDistance, tilesAround } from './hex';
import { siteScore } from './gen/starts';
import { findPath, landCost } from './path';
import { BUILDINGS, BuildingId } from './rules/buildings';
import { AI_TACTICS, type Persona, type Tactics } from './rules/leaders';
import { nearVictory } from './victory';
import { isWater, Relief } from './rules/terrain';
import { TECHS, TechId } from './rules/techs';
import { isNaval, MOVE_SCALE, UNIT_TYPES, UnitTypeId } from './rules/units';
import { ProcessId } from './rules/processes';
import { pillageBlocker } from './pillage';
import { upgradeOption, type UpgradeOption } from './upgrade';
import { awardChoices } from './veterancy';
import { cityDefenseAt, fighterOf } from './war';
import { chooseWorkerTask, claimedWorkTiles, desiredRoads, type RoadPlan } from './autoWork';
import { isHostile, mayEnterTerritory } from './diplomacy';
import { DOCTRINES } from './rules/doctrines';
import { RESOURCE_IMPROVEMENT } from './rules/improvements';
import { RESOURCES } from './rules/resources';
import { knownVillages } from './villages';
import { BUY_TECH, buyBlocker, buyPrice } from './purchase';

/**
 * Computer player. Uses the same command interface as the human (all rules are checked)
 * and works with complete knowledge of its own, but without cheat vision: targets must be explored.
 * Difficulty acts via yield bonuses (see city.ts), not via special privileges.
 */

/** Hostility comes from diplomacy (war or raiders). */
let hostile = (_a: number, _b: number) => true;

// --- Research ---------------------------------------------------------------------

const T = TechId;
const RESEARCH_BASE: number[] = [T.Agriculture, T.Mining, T.Wheel, T.Pottery, T.BronzeWorking, T.Writing, T.Mysticism, T.AnimalHusbandry,
  T.Hunting, T.Masonry, T.Calendar, T.Currency, T.IronWorking, T.Mathematics, T.Fishing, T.Sailing, T.Philosophy, T.Law];
const RESEARCH_WAR: number[] = [T.BronzeWorking, T.Hunting, T.AnimalHusbandry, T.IronWorking, T.Mathematics, T.Architecture, T.Feudalism,
  T.Fortification];
const RESEARCH_SCIENCE: number[] = [T.Writing, T.Currency, T.Philosophy, T.Astronomy, T.Scholarship, T.Banking];

function chooseResearch(state: GameState, p: Player, out: Out): void {
  if (p.goal >= 0 && !p.techs[p.goal]) return;
  const persona = p.persona!;
  // From the mid game on, research-oriented leaders head for the project victory (prerequisites follow automatically).
  const known = p.techs.reduce((a, b) => a + b, 0);
  if (persona.science >= 0.5 && known >= TECHS.length * 0.55 && !p.techs[T.Spaceflight]) {
    run(state, p.id, { type: 'research', tech: T.Spaceflight }, out);
    return;
  }
  const lists = [RESEARCH_BASE];
  if (persona.aggression > 0.6) lists.unshift(RESEARCH_WAR);
  if (persona.science > 0.6) lists.unshift(RESEARCH_SCIENCE);
  for (const list of lists) {
    const t = list.find((id) => !p.techs[id]);
    if (t !== undefined) {
      run(state, p.id, { type: 'research', tech: t }, out);
      return;
    }
  }
  // Everything from the lists known: cheapest technology still unknown.
  const rest = TECHS.map((t, id) => ({ t, id })).filter(({ id }) => !p.techs[id]).sort((a, b) => a.t.tier - b.t.tier);
  if (rest.length) run(state, p.id, { type: 'research', tech: rest[0].id }, out);
}

// --- Cities ------------------------------------------------------------------------

interface Situation {
  cities: City[];
  military: Unit[];
  workers: number;
  settlers: number;
  queuedSettlers: number;
  queuedWorkers: number;
  /** Work boats (on the way or in production). */
  boats: number;
  merchants: number;
  queuedMerchants: number;
  /** Missionaries (on the way or in production). */
  missionaries: number;
  /** Extra settlers beyond the expansion goal if good overseas sites are known and reachable. */
  overseasSettlers: number;
  enemiesNear: (tile: number, radius: number) => number;
}

function situation(state: GameState, pid: number): Situation {
  const own = state.units.filter((u) => u.owner === pid);
  const cities = state.cities.filter((c) => c.owner === pid);
  const enemyUnits = state.units.filter((u) => u.owner !== pid && isMilitary(u.type) && state.players[pid].visible[u.tile]);
  return {
    cities,
    military: own.filter((u) => isMilitary(u.type)),
    workers: own.filter((u) => UNIT_TYPES[u.type].canWork && !UNIT_TYPES[u.type].naval).length,
    boats: own.filter((u) => UNIT_TYPES[u.type].canWork && UNIT_TYPES[u.type].naval).length +
      cities.filter((c) => c.queue.some((q) => q.kind === 'unit' && q.id === UnitTypeId.WorkBoat)).length,
    settlers: own.filter((u) => u.type === UnitTypeId.Settler).length,
    queuedSettlers: cities.filter((c) => c.queue.some((q) => q.kind === 'unit' && q.id === UnitTypeId.Settler)).length,
    queuedWorkers: cities.filter((c) => c.queue.some((q) => q.kind === 'unit' && q.id === UnitTypeId.Worker)).length,
    merchants: own.filter((u) => UNIT_TYPES[u.type].trade && !UNIT_TYPES[u.type].naval).length,
    queuedMerchants: cities.filter((c) => c.queue.some((q) => q.kind === 'unit' && UNIT_TYPES[q.id].trade)).length,
    missionaries: own.filter((u) => UNIT_TYPES[u.type].missionary).length +
      cities.filter((c) => c.queue.some((q) => q.kind === 'unit' && UNIT_TYPES[q.id].missionary)).length,
    overseasSettlers: 0,
    enemiesNear: (tile, radius) =>
      enemyUnits.filter((u) => hostile(pid, u.owner) && tileDistance(state.map, u.tile, tile) <= radius).length,
  };
}

function defendersIn(state: GameState, c: City): number {
  return state.units.filter((u) => u.owner === c.owner && u.tile === c.tile && isMilitary(u.type)).length;
}

function defendersNeeded(_state: GameState, c: City, sit: Situation): number {
  const capital = c.buildings.includes(BuildingId.Palace);
  return 1 + (capital ? 1 : 0) + (sit.enemiesNear(c.tile, 5) > 0 ? 1 : 0) + (c.size >= 8 ? 1 : 0);
}

function bestUnit(items: BuildItem[], score: (type: number) => number): BuildItem | null {
  let best: BuildItem | null = null;
  let bestScore = -Infinity;
  for (const i of items) {
    if (i.kind !== 'unit') continue;
    const s = score(i.id);
    if (s > bestScore) {
      bestScore = s;
      best = i;
    }
  }
  return best;
}

/** Building value from the AI's point of view. */
function buildingValue(id: number, c: City, persona: Persona, ctx: PlayerContext, state: GameState): number {
  const b = BUILDINGS[id];
  const rep = { size: c.size };
  let v = 0;
  v += b.culture * (1 + persona.builder) * (c.culture < 15 ? 3 : 1);
  v += b.mood * (rep.size >= 4 ? 3 : 1);
  v += b.supply * (rep.size >= 4 ? 2.5 : 0.5);
  v += (b.researchPct ?? 0) * 0.08 * (1 + persona.science) * Math.max(1, c.size / 3);
  v += (b.goldPct ?? 0) * 0.06 * Math.max(1, c.size / 3);
  v += (b.prodPct ?? 0) * 0.1 * Math.max(1, c.size / 3);
  v += b.keepFood * 10;
  v += b.defense * 0.04 * (1 + persona.aggression);
  if (b.wonder) v = v * 0.6 + persona.builder * 10 + (state.rng.next() < 0.3 ? 4 : 0);
  if (b.noUpkeep) v += ctx.connected.size > 3 ? 5 : 1;
  if (b.project) v += 40 * (0.5 + persona.science);
  // Faith buildings: valuable as long as a religion remains to be founded.
  const faith = FAITH_BUILDINGS[id] ?? 0;
  if (faith) v += faith * (state.religions.length < maxReligions(state) && !state.religions.some((r) => r.founder === c.owner) ? 6 : 1);
  // Barracks: veteran recruits and upgrading outdated units (sim/upgrade.ts) – in about every third city.
  if (id === BuildingId.Barracks) {
    const own = state.cities.filter((o) => o.owner === c.owner);
    if (own.filter((o) => o.buildings.includes(id)).length < Math.ceil(own.length / 3)) v += 4 + 6 * persona.aggression;
  }
  // Recycling Center: the more the city pollutes, the more it pays off.
  if ((b.pollution ?? 0) < 0) v += Math.min(-(b.pollution ?? 0), cityPollution(c)) * 12;
  return v / Math.max(20, b.cost) * 40;
}

/** Does a water resource in the city's area still lack its improvement (fishing boats)? */
function untappedWater(state: GameState, c: City): boolean {
  const m = state.map;
  for (const t of tilesAround(m, c.tile, cityRadius(c))) {
    if (state.tileCity[t] !== c.id || !isWater(m.terrain[t]) || !m.resource[t]) continue;
    const imp = RESOURCE_IMPROVEMENT[RESOURCES[m.resource[t]]!.key];
    if (imp !== undefined && m.improvement[t] !== imp) return true;
  }
  return false;
}

/** Nothing worth building: convert the production – gold when the treasury shrinks, otherwise research. */
function conversion(state: GameState, c: City, ctx: PlayerContext, broke: boolean): BuildItem | null {
  const items = availableItems(state, c, ctx).filter((i) => i.kind === 'process');
  const want = broke ? ProcessId.Wealth : ProcessId.Research;
  return items.find((i) => i.id === want) ?? items.find((i) => i.id === ProcessId.Wealth) ?? null;
}

function chooseBuild(state: GameState, c: City, persona: Persona, sit: Situation, ctx: PlayerContext): BuildItem | null {
  const items = availableItems(state, c, ctx);
  const landMil = (type: number) => isMilitary(type) ? 1 : 0;
  // 1. Defense
  if (defendersIn(state, c) < defendersNeeded(state, c, sit)) {
    const u = bestUnit(items, (t) => landMil(t) ? UNIT_TYPES[t].strength + (UNIT_TYPES[t].cityDefense ?? 0) / 25 - UNIT_TYPES[t].cost / 100 : -Infinity);
    if (u) return u;
  }
  // 2. Settlers while there is room
  const target = Math.round(3 + 7 * persona.expansion) + sit.overseasSettlers;
  if (c.size >= 2 && sit.cities.length + sit.settlers + sit.queuedSettlers < target && sit.settlers + sit.queuedSettlers < 2 &&
    sit.enemiesNear(c.tile, 4) === 0) {
    const s = items.find((i) => i.kind === 'unit' && i.id === UnitTypeId.Settler);
    if (s) return s;
  }
  // 3. Workers
  if (sit.workers + sit.queuedWorkers < Math.ceil(sit.cities.length * 0.8)) {
    const w = items.find((i) => i.kind === 'unit' && i.id === UnitTypeId.Worker);
    if (w) return w;
  }
  // 3b. Work boat: this city has an untapped water resource (fish, pearls), at most one boat per three cities.
  if (sit.boats < Math.ceil(sit.cities.length / 3) && untappedWater(state, c)) {
    const b = items.find((i) => i.kind === 'unit' && i.id === UnitTypeId.WorkBoat);
    if (b) return b;
  }
  // 4a. Merchants while route slots are free (one on the way at a time)
  if (sit.cities.length >= 2 && sit.merchants + sit.queuedMerchants === 0 && freeRouteSlots(state, c.owner) > 0 &&
    state.rng.next() < 0.25 + persona.builder * 0.25) {
    const m = items.find((i) => i.kind === 'unit' && UNIT_TYPES[i.id].trade);
    if (m) return m;
  }
  // 4d. Missionary if there are cities to convert (one at a time)
  if (sit.missionaries === 0 && missionTarget(state, c.owner, c.tile) && state.rng.next() < 0.2 + persona.builder * 0.2) {
    const m = items.find((i) => i.kind === 'unit' && UNIT_TYPES[i.id].missionary);
    if (m) return m;
  }
  // 4c. Air force (at war): fighters for defense, bombers for attacks, anti-air against enemy aircraft
  const air = airBuildWish(state, state.players[c.owner], c.tile, sit.cities.length, persona.aggression > 0.5);
  if (air && !sit.cities.some((o) => o.queue.some((q) => q.kind === 'unit' && UNIT_TYPES[q.id].key === air))) {
    const item = items.find((i) => i.kind === 'unit' && UNIT_TYPES[i.id].key === air);
    if (item && state.rng.next() < 0.5) return item;
  }
  // 4. Military for attacks by warlike leaders
  const tactics = AI_TACTICS[state.options.difficulty ?? 'normal'];
  const threatened = state.players.some((o) => o.id !== c.owner && o.alive && isMajor(o) && hostile(c.owner, o.id) && nearVictory(state, o.id));
  const wantArmy = Math.round(sit.cities.length * (1 + 2 * persona.aggression) * tactics.armyFactor * (threatened ? 1.5 : 1));
  if (sit.military.length < wantArmy && state.rng.next() < 0.35 + persona.aggression * 0.4) {
    const u = bestUnit(items, (t) => landMil(t) ? power(t) * (UNIT_TYPES[t].cls === 'mounted' ? 1.2 : 1) - UNIT_TYPES[t].cost / 60 : -Infinity);
    if (u) return u;
  }
  // 4b. Grand project: parts in the most productive city (only one city per part at a time)
  const project = items.find((i) => i.kind === 'building' && BUILDINGS[i.id].project &&
    !sit.cities.some((o) => o !== c && o.queue.some((q) => q.kind === 'building' && q.id === i.id)));
  if (project && c === [...sit.cities].sort((a, b) => cityReport(state, b, ctx).yields.prod - cityReport(state, a, ctx).yields.prod)[0]) return project;
  // 5. Best building
  let best: BuildItem | null = null;
  let bestV = 0.5;
  for (const i of items) {
    if (i.kind !== 'building') continue;
    const v = buildingValue(i.id, c, persona, ctx, state);
    if (v > bestV) {
      bestV = v;
      best = i;
    }
  }
  if (best) return best;
  return bestUnit(items, (t) => landMil(t) ? power(t) : -Infinity);
}

function manageCities(state: GameState, p: Player, sit: Situation, out: Out): void {
  const ctx = playerContext(state, p.id);
  const broke = economy(state, p.id).net < 0;
  for (const c of sit.cities) {
    // A conversion alone never finishes: such cities are re-planned every turn (a real order replaces it).
    const converting = c.queue.length === 1 && c.queue[0].kind === 'process';
    if (c.queue.length && !converting) continue;
    const item = chooseBuild(state, c, p.persona!, sit, ctx) ?? (converting ? null : conversion(state, c, ctx, broke));
    if (item) {
      run(state, p.id, { type: 'build', city: c.id, item, append: false }, out);
      if (item.kind === 'unit' && item.id === UnitTypeId.Settler) sit.queuedSettlers++;
      if (item.kind === 'unit' && item.id === UnitTypeId.Worker) sit.queuedWorkers++;
      if (item.kind === 'unit' && item.id === UnitTypeId.WorkBoat) sit.boats++;
      if (item.kind === 'unit' && UNIT_TYPES[item.id].trade) sit.queuedMerchants++;
    }
  }
  buyWithGold(state, p, sit, out);
  // Tax rate: lower only with a negative balance and low funds, raise with a full treasury.
  const e = economy(state, p.id);
  if (e.net < 0 && p.gold + e.net * 5 < 0 && p.rate > 20) run(state, p.id, { type: 'setRate', rate: p.rate - 10 }, out);
  else if ((p.gold > 120 || e.net > 4) && p.rate < 80) run(state, p.id, { type: 'setRate', rate: p.rate + 10 }, out);
}

/** Gold the AI keeps back before buying anything that isn't urgent. */
const BUY_RESERVE = 120;
const BUY_RESERVE_PER_CITY = 10;

/**
 * Buying with gold: first defenders for threatened cities short of them (whatever it costs), otherwise – with a full
 * treasury – at most one item per turn that has already been started, the cheapest first.
 */
function buyWithGold(state: GameState, p: Player, sit: Situation, out: Out): void {
  if (!p.techs[BUY_TECH]) return;
  for (const c of sit.cities) {
    const item = c.queue[0];
    if (!item || item.kind !== 'unit' || !isMilitary(item.id)) continue;
    if (sit.enemiesNear(c.tile, 3) === 0 || defendersIn(state, c) >= defendersNeeded(state, c, sit)) continue;
    if (!buyBlocker(state, c)) run(state, p.id, { type: 'buy', city: c.id }, out);
  }
  const reserve = BUY_RESERVE + BUY_RESERVE_PER_CITY * sit.cities.length;
  let best: City | null = null;
  let bestPrice = Infinity;
  for (const c of sit.cities) {
    if (c.prodStored <= 0 || buyBlocker(state, c)) continue;
    const price = buyPrice(state, c)!;
    if (price < bestPrice && p.gold - price >= reserve) {
      best = c;
      bestPrice = price;
    }
  }
  if (best) run(state, p.id, { type: 'buy', city: best.id }, out);
}

// --- Units ---------------------------------------------------------------------

/** The best site at home must reach at least this share of the best overseas site, otherwise it's off across the sea. */
const OVERSEAS_RATIO = 0.6;
/** From this site value (`freeSiteScore`) on, extra settlers for overseas are worthwhile. */
const GOOD_OVERSEAS_SITE = 90;

/** Best known free building site on a landmass with an own city (`freeSiteScore`). */
function bestHomeScore(state: GameState, p: Player, mass: Int32Array): number {
  const home = new Set(state.cities.filter((c) => c.owner === p.id).map((c) => mass[c.tile]));
  let best = -Infinity;
  for (let t = 0; t < mass.length; t++) {
    if (!p.explored[t] || !home.has(mass[t]) || siteScore(state.map, t) <= best || foundingBlocker(state, p.id, t)) continue;
    best = Math.max(best, freeSiteScore(state, t));
  }
  return best;
}

function knownLandCost(state: GameState, pid: number) {
  const p = state.players[pid];
  const occupied = new Set<number>();
  for (const u of state.units) if (u.owner !== pid && p.visible[u.tile]) occupied.add(u.tile);
  for (const c of state.cities) if (c.owner !== pid) occupied.add(c.tile);
  return landCost(state.map, (i) => p.explored[i] === 1, (i) => occupied.has(i) || !mayEnterTerritory(state, pid, state.tileOwner[i]));
}

/** Returns true if the settler cannot reach a building site on land (then seafaring takes over, aiNaval.ts). */
function settle(state: GameState, u: Unit, out: Out, claimed: Set<number>, mass: Int32Array, overseas: () => number): boolean {
  // Target on another landmass (planned by seafaring): do nothing here.
  if (u.aiTarget !== undefined && mass[u.aiTarget] !== mass[u.tile] && !foundingBlocker(state, u.owner, u.aiTarget)) return true;
  if (u.orders === Orders.Goto && u.aiTarget !== undefined && !foundingBlocker(state, u.owner, u.aiTarget)) return false;
  if (u.aiTarget === undefined || foundingBlocker(state, u.owner, u.aiTarget)) {
    const p = state.players[u.owner];
    const cost = knownLandCost(state, u.owner);
    let best = -1;
    let bestScore = -Infinity;
    for (const t of tilesAround(state.map, u.tile, 9)) {
      // Own landmass only – seafaring handles other islands.
      if (!p.explored[t] || mass[t] !== mass[u.tile] || claimed.has(t) || foundingBlocker(state, u.owner, t)) continue;
      const d = tileDistance(state.map, u.tile, t);
      const score = freeSiteScore(state, t) - d * 3;
      if (score > bestScore) {
        bestScore = score;
        best = t;
      }
    }
    // If land at home is hardly worth it any more (compared to the best overseas site), seafaring takes over.
    if (best >= 0 && freeSiteScore(state, best) < OVERSEAS_RATIO * overseas()) return true;
    if (best < 0) {
      if (u.orders === Orders.None) run(state, u.owner, { type: 'fortify', unit: u.id }, out);
      return true;
    }
    if (best !== u.tile && !findPath({ map: state.map, from: u.tile, to: best, maxMoves: MOVE_SCALE, movesLeft: u.moves, cost, limit: 2500 })) {
      claimed.add(best);
      return false;
    }
    u.aiTarget = best;
  }
  claimed.add(u.aiTarget);
  if (u.tile === u.aiTarget) {
    run(state, u.owner, { type: 'found', unit: u.id }, out);
    return false;
  }
  if (!moveTo(state, u, u.aiTarget, out)) u.aiTarget = undefined;
  else if (u.tile === u.aiTarget && u.moves > 0) run(state, u.owner, { type: 'found', unit: u.id }, out);
  return false;
}

// --- Religion ----------------------------------------------------------------------

function tenetFor(persona: Persona): TenetKey {
  if (persona.builder >= 0.6) return 'pilgrimage';
  if (persona.science >= 0.6) return 'scholars';
  if (persona.aggression >= 0.6) return 'tithe';
  return persona.expansion >= 0.6 ? 'fellowship' : 'charity';
}

/** Next city a missionary should convert: own ones first, then friendly foreign ones nearby. */
function missionTarget(state: GameState, pid: number, from: number): City | undefined {
  const religion = stateReligion(state, pid);
  if (religion === undefined) return undefined;
  const holy = new Set(state.religions.map((r) => r.holyCity));
  const p = state.players[pid];
  const ok = (c: City) => c.religion !== religion && !holy.has(c.id) && p.explored[c.tile] &&
    (c.owner === pid || (!hostile(pid, c.owner) && tileDistance(state.map, from, c.tile) <= 12));
  const list = state.cities.filter(ok).sort((a, b) =>
    Number(a.owner !== pid) - Number(b.owner !== pid) || tileDistance(state.map, from, a.tile) - tileDistance(state.map, from, b.tile));
  return list[0];
}

function mission(state: GameState, u: Unit, out: Out): void {
  if (run(state, u.owner, { type: 'spreadReligion', unit: u.id }, out)) return;
  const target = missionTarget(state, u.owner, u.tile);
  if (!target) {
    run(state, u.owner, { type: 'fortify', unit: u.id }, out);
    return;
  }
  const dest = target.owner === u.owner ? target.tile : tilesAround(state.map, target.tile, 1)
    .filter((t) => t !== target.tile && !isWater(state.map.terrain[t]) && state.map.relief[t] !== Relief.Mountain && !state.units.some((o) => o.tile === t && o.owner !== u.owner))
    .sort((a, b) => tileDistance(state.map, u.tile, a) - tileDistance(state.map, u.tile, b))[0];
  if (dest === undefined) return;
  if (moveTo(state, u, dest, out) && u.tile === dest) run(state, u.owner, { type: 'spreadReligion', unit: u.id }, out);
}

// --- Merchants -----------------------------------------------------------------------

/** Free route slots of own cities. */
function freeRouteSlots(state: GameState, pid: number): number {
  return state.cities.filter((c) => c.owner === pid).reduce((n, c) => n + Math.max(0, ROUTES_PER_CITY - state.routes.filter((r) => r.from === c.id).length), 0);
}

/** Merchant: find the most worthwhile reachable city (distance, abroad) and establish the route there. */
function trade(state: GameState, u: Unit, out: Out): void {
  const pid = u.owner;
  const p = state.players[pid];
  if (run(state, pid, { type: 'establishRoute', unit: u.id }, out)) return;
  if (u.orders === Orders.Goto && u.aiTarget !== undefined) return;
  const own = state.cities.filter((c) => c.owner === pid);
  const candidates = state.cities
    .filter((c) => p.explored[c.tile] && !hostile(pid, c.owner) && c.tile !== u.tile)
    .map((c) => {
      const home = own.filter((h) => h.id !== c.id).sort((a, b) => tileDistance(state.map, a.tile, c.tile) - tileDistance(state.map, b.tile, c.tile))[0];
      if (!home) return null;
      const d = tileDistance(state.map, home.tile, c.tile);
      if (d < ROUTE_MIN_DISTANCE) return null;
      if (state.routes.filter((r) => r.from === home.id).length >= ROUTES_PER_CITY || state.routes.some((r) => r.from === home.id && r.to === c.id)) return null;
      return { c, v: 2 + Math.floor(d / 8) + (c.owner !== pid ? 1 : 0) - tileDistance(state.map, u.tile, c.tile) / 6 };
    })
    .filter((x): x is { c: City; v: number } => x !== null)
    .sort((a, b) => b.v - a.v);
  for (const { c } of candidates.slice(0, 4)) {
    // Enter own cities, only move next to foreign cities (neighbor tile).
    const dest = c.owner === pid ? c.tile : tilesAround(state.map, c.tile, 1)
      .filter((t) => t !== c.tile && !isWater(state.map.terrain[t]) && state.map.relief[t] !== Relief.Mountain && !state.units.some((o) => o.tile === t && o.owner !== pid))
      .sort((a, b) => tileDistance(state.map, u.tile, a) - tileDistance(state.map, u.tile, b))[0];
    if (dest === undefined) continue;
    if (moveTo(state, u, dest, out)) {
      u.aiTarget = dest;
      if (u.tile === dest) run(state, pid, { type: 'establishRoute', unit: u.id }, out);
      return;
    }
  }
  run(state, pid, { type: 'fortify', unit: u.id }, out);
}

/** Worker: next job from the shared selection (autoWork.ts). */
function work(state: GameState, u: Unit, out: Out, roads: RoadPlan, claimed: Set<number>): void {
  if (u.orders === Orders.Work || (u.orders === Orders.Goto && u.aiTarget !== undefined)) return;
  const pid = u.owner;
  // Shared selection with the human's automation mode (autoWork.ts); avoid tiles already assigned this turn.
  const taken = claimedWorkTiles(state, u);
  for (const t of claimed) taken.add(t);
  const best = chooseWorkerTask(state, u, roads, taken);
  if (!best) {
    run(state, pid, { type: 'skip', unit: u.id }, out);
    return;
  }
  claimed.add(best.tile);
  if (u.tile !== best.tile) {
    u.aiTarget = best.tile;
    if (!moveTo(state, u, best.tile, out)) return;
  }
  if (u.tile === best.tile) {
    u.aiTarget = undefined;
    run(state, pid, { type: 'work', unit: u.id, job: best.job }, out);
  }
}

/** Scouts head for known tribal villages up to this distance. */
const AI_VILLAGE_RANGE = 10;

/** Next tile at the edge of the known area (for scouts). */
function frontier(state: GameState, u: Unit): number {
  const p = state.players[u.owner];
  const m = state.map;
  const seen = new Set([u.tile]);
  const queue = [u.tile];
  while (queue.length && seen.size < 1500) {
    const t = queue.shift()!;
    let edge = false;
    // Only unknown land counts – a scout cannot walk into the sea.
    forEachNeighbor(m, t, (n) => {
      if (!p.explored[n] && !isWater(m.terrain[n])) edge = true;
    });
    if (edge && t !== u.tile) return t;
    forEachNeighbor(m, t, (n) => {
      if (seen.has(n) || !p.explored[n] || isWater(m.terrain[n]) || m.relief[n] === Relief.Mountain) return;
      seen.add(n);
      queue.push(n);
    });
  }
  return -1;
}

/** Known tribal village worth a detour for this scout, or -1. */
function nearVillage(state: GameState, u: Unit): number {
  const p = state.players[u.owner];
  let best = -1;
  let bestDist = AI_VILLAGE_RANGE + 1;
  for (const t of knownVillages(state, u.owner)) {
    const d = tileDistance(state.map, u.tile, t);
    if (d < bestDist && mayEnterTerritory(state, p.id, state.tileOwner[t])) {
      best = t;
      bestDist = d;
    }
  }
  return best;
}

function explore(state: GameState, u: Unit, out: Out): void {
  const village = nearVillage(state, u);
  // A village beats the current exploration target (even mid-way).
  if (village >= 0 && u.path?.[u.path.length - 1] !== village && moveTo(state, u, village, out)) return;
  if (u.orders === Orders.Goto) return;
  const t = frontier(state, u);
  if (t < 0 || !moveTo(state, u, t, out)) run(state, u.owner, { type: 'fortify', unit: u.id }, out);
}

export function attackOdds(state: GameState, u: Unit, target: number): number {
  const defenders = state.units.filter((o) => o.tile === target && o.owner !== u.owner && UNIT_TYPES[o.type].strength > 0 && !isNaval(o.type) && !UNIT_TYPES[o.type].air);
  if (!defenders.length) return 1;
  const bf = { map: state.map, attackerTile: u.tile, defenderTile: target, cityDefense: cityDefenseAt(state, target) };
  const ranged = UNIT_TYPES[u.type].ranged > 0;
  let worst = 1;
  for (const d of defenders) {
    const pr = predictCombat(fighterOf(u), fighterOf(d), bf, ranged);
    const dealt = (pr.dmgDef[0] + pr.dmgDef[1]) / 2;
    const taken = (pr.dmgAtt[0] + pr.dmgAtt[1]) / 2;
    worst = Math.min(worst, ranged ? Math.min(1, dealt / 25) : Math.max(pr.win, taken < dealt * 0.6 && pr.loss < 0.1 ? 0.6 : 0));
  }
  return worst;
}

/** Enemy targets the AI knows: units (visible), cities and camps (explored). */
function knownTargets(state: GameState, pid: number): number[] {
  const p = state.players[pid];
  const out = new Set<number>();
  for (const u of state.units) {
    if (u.owner !== pid && p.visible[u.tile] && hostile(pid, u.owner) && !isWater(state.map.terrain[u.tile])) out.add(u.tile);
  }
  for (const c of state.cities) if (c.owner !== pid && p.explored[c.tile] && hostile(pid, c.owner)) out.add(c.tile);
  for (const c of state.camps) if (p.explored[c.tile]) out.add(c.tile);
  return [...out];
}

/** Garrison units (stay in the city), per city up to the need. */
function garrisonOf(state: GameState, p: Player, sit: Situation): Set<number> {
  const g = new Set<number>();
  for (const c of sit.cities) {
    const inside = state.units.filter((u) => u.owner === p.id && u.tile === c.tile && isMilitary(u.type));
    for (const u of inside.slice(0, defendersNeeded(state, c, sit))) g.add(u.id);
  }
  return g;
}

/**
 * Ready for attacks on foreign cities (not just defense)? Warlike leaders and anyone facing a player close to victory
 * once the army is big enough; every leader at war with a civilization strikes back as well (counter-offensive).
 */
export function isOffensive(state: GameState, p: Player, sit: Pick<Situation, 'cities' | 'military'>): boolean {
  if (state.turn <= 40) return false;
  const enemies = state.players.filter((o) => o.id !== p.id && o.alive && isMajor(o) && isHostile(state, p.id, o.id));
  if ((p.persona!.aggression > 0.5 || enemies.some((o) => nearVictory(state, o.id))) && sit.military.length >= sit.cities.length * 2 + 2) return true;
  return enemies.length > 0 && sit.military.length >= sit.cities.length * 2;
}

/** Hostile land targets this unit can attack from where it stands (ranged: within range, melee: adjacent). */
function strikeTargets(state: GameState, u: Unit): number[] {
  const reach = Math.max(1, UNIT_TYPES[u.type].range);
  const out = new Set<number>();
  for (const e of state.units) {
    if (e.owner === u.owner || !hostile(u.owner, e.owner) || !state.players[u.owner].visible[e.tile]) continue;
    if (isWater(state.map.terrain[e.tile]) || tileDistance(state.map, u.tile, e.tile) > reach) continue;
    out.add(e.tile);
  }
  return [...out];
}

/**
 * Opportunistic strikes before anything else: every combat unit – garrisons included – attacks an enemy within reach
 * if the odds are good. Ranged units first (they weaken the target without moving). A melee unit leaves a city only if
 * another defender stays behind (a winner moves onto the emptied tile).
 */
function strikeTurn(state: GameState, p: Player, sit: Situation, out: Out, reserved: Set<number>, minOdds: number): void {
  const units = sit.military
    .filter((u) => !reserved.has(u.id) && u.moves > 0 && !u.carriedBy)
    .sort((a, b) => UNIT_TYPES[b.type].ranged - UNIT_TYPES[a.type].ranged);
  for (const u of units) {
    if (!state.units.includes(u) || u.moves <= 0) continue;
    const ranged = UNIT_TYPES[u.type].ranged > 0;
    if (!ranged && cityAt(state, u.tile)?.owner === p.id &&
      state.units.filter((o) => o.owner === p.id && o.tile === u.tile && o !== u && isMilitary(o.type)).length === 0) continue;
    const best = strikeTargets(state, u)
      .map((t) => ({ t, odds: attackOdds(state, u, t) }))
      .sort((a, b) => b.odds - a.odds)[0];
    if (best && best.odds >= minOdds) run(state, p.id, { type: 'attack', unit: u.id, target: best.t }, out);
  }
}

function militaryTurn(state: GameState, p: Player, sit: Situation, out: Out, reserved: Set<number>, mass: Int32Array): void {
  const busy = new Set<number>(reserved);
  const tactics: Tactics = AI_TACTICS[state.options.difficulty ?? 'normal'];
  // 0. Strike at enemies within reach (garrisons too)
  strikeTurn(state, p, sit, out, reserved, tactics.attackOdds);
  // 1. Fill up garrisons
  for (const c of sit.cities) {
    const need = defendersNeeded(state, c, sit);
    // Existing defenders (up to the need) stay fortified in the city.
    const inside = state.units.filter((u) => u.owner === p.id && u.tile === c.tile && isMilitary(u.type));
    for (const u of inside.slice(0, need)) {
      busy.add(u.id);
      if (u.orders !== Orders.Fortify) run(state, p.id, { type: 'fortify', unit: u.id }, out);
    }
    const have = inside.length;
    if (have >= need) continue;
    const free = sit.military
      .filter((u) => !busy.has(u.id) && state.units.includes(u) && u.tile !== c.tile)
      .sort((a, b) => tileDistance(state.map, a.tile, c.tile) - tileDistance(state.map, b.tile, c.tile));
    for (const u of free.slice(0, need - have)) {
      busy.add(u.id);
      u.aiTarget = c.tile;
      if (u.orders !== Orders.Goto) moveTo(state, u, c.tile, out);
    }
  }
  // 2. Remaining units: threats and camps nearby; on the offensive a joint campaign against a city.
  const targets = knownTargets(state, p.id);
  const homeTargets = targets.filter((t) => sit.cities.some((c) => tileDistance(state.map, c.tile, t) <= 8));
  const campaign = isOffensive(state, p, sit) ? campaignTarget(state, p, sit, mass) : -1;
  const staging = campaign >= 0
    ? sit.cities.filter((c) => mass[c.tile] === mass[campaign]).sort((a, b) => tileDistance(state.map, a.tile, campaign) - tileDistance(state.map, b.tile, campaign))[0]
    : undefined;
  // Ranged and siege units first so they weaken the defenders.
  const free = sit.military
    .filter((u) => !busy.has(u.id) && state.units.includes(u) && u.moves > 0)
    .sort((a, b) => UNIT_TYPES[b.type].ranged - UNIT_TYPES[a.type].ranged);
  const army = staging ? free.filter((u) => mass[u.tile] === mass[campaign]) : [];
  const atFront = (u: Unit) => tileDistance(state.map, u.tile, campaign) <= 3;
  const gathered = army.filter((u) => staging && (tileDistance(state.map, u.tile, staging.tile) <= 1 || atFront(u))).length;
  const marching = army.length >= tactics.armySize && gathered >= tactics.armySize;
  for (const u of free) {
    if (!state.units.includes(u) || u.moves <= 0) continue;
    const inArmy = army.includes(u);
    // Targets near home, around the unit itself (raiders roaming the land), and – on the march – around the campaign target.
    const nearby = targets.filter((t) => tileDistance(state.map, u.tile, t) <= 3);
    const pool = inArmy && (marching || atFront(u))
      ? [...homeTargets, ...nearby, ...targets.filter((t) => tileDistance(state.map, t, campaign) <= 2)]
      : [...homeTargets, ...nearby];
    // Attack a reachable target?
    const inRange = pool
      .filter((t) => tileDistance(state.map, u.tile, t) <= Math.max(1, UNIT_TYPES[u.type].range))
      .sort((a, b) => attackOdds(state, u, b) - attackOdds(state, u, a));
    if (inRange.length && attackOdds(state, u, inRange[0]) >= tactics.attackOdds) {
      run(state, p.id, { type: 'attack', unit: u.id, target: inRange[0] }, out);
      continue;
    }
    // Pillage enemy improvements on the way – not while marching on a city, unless wounded (pillage heals).
    if ((!(inArmy && marching) || u.hp < 60) && pillageBlocker(state, u) === null) {
      run(state, p.id, { type: 'pillage', unit: u.id }, out);
      continue;
    }
    let goal: number | undefined;
    if (inArmy && staging) {
      if (marching) goal = campaign;
      else if (!atFront(u) && tileDistance(state.map, u.tile, staging.tile) > 1) {
        // Gather in the city closest to the target.
        moveTo(state, u, staging.tile, out);
        continue;
      } else {
        if (u.orders === Orders.None) run(state, p.id, { type: 'fortify', unit: u.id }, out);
        continue;
      }
    } else {
      goal = homeTargets.sort((a, b) => tileDistance(state.map, u.tile, a) - tileDistance(state.map, u.tile, b))[0];
    }
    if (goal === undefined) {
      if (u.orders === Orders.None) run(state, p.id, { type: 'fortify', unit: u.id }, out);
      continue;
    }
    // Move next to the target (ranged units keep their distance).
    const keep = UNIT_TYPES[u.type].ranged > 0 ? Math.min(2, UNIT_TYPES[u.type].range) : 1;
    const next = tilesAround(state.map, goal, keep)
      .filter((t) => t !== goal && tileDistance(state.map, t, goal) === keep && !isWater(state.map.terrain[t]) &&
        state.map.relief[t] !== Relief.Mountain && !state.units.some((o) => o.tile === t && o.owner !== p.id) && !cityAt(state, t))
      .sort((a, b) => tileDistance(state.map, u.tile, a) - tileDistance(state.map, u.tile, b))[0];
    if (next !== undefined) moveTo(state, u, next, out);
  }
}

/** Campaign target: cities of players close to victory first, otherwise the nearest enemy city on the own landmass. */
function campaignTarget(state: GameState, p: Player, sit: Situation, mass: Int32Array): number {
  const home = new Set(sit.cities.map((c) => mass[c.tile]));
  const origin = sit.cities.find((c) => c.buildings.includes(BuildingId.Palace))?.tile ?? sit.cities[0]?.tile;
  if (origin === undefined) return -1;
  const candidates = state.cities.filter((c) => c.owner !== p.id && p.explored[c.tile] && hostile(p.id, c.owner) && home.has(mass[c.tile]));
  const score = (c: City) => tileDistance(state.map, origin, c.tile) - (nearVictory(state, c.owner) ? 30 : 0) + c.size;
  return candidates.sort((a, b) => score(a) - score(b))[0]?.tile ?? -1;
}

/** Check doctrines every 10 turns and pick the best one each (at most one change). */
function chooseDoctrines(state: GameState, p: Player, out: Out): void {
  if (state.turn % 10 !== 0 || p.upheaval > 0) return;
  const persona = p.persona!;
  const score = (id: number) => {
    const e = DOCTRINES[id].effects;
    return (e.prodPct ?? 0) * 0.6 + (e.researchPct ?? 0) * (0.4 + persona.science) + (e.goldPct ?? 0) * 0.5 +
      (e.culturePct ?? 0) * 0.3 * (0.5 + persona.builder) + (e.mood ?? 0) * 4 + (e.supply ?? 0) * 2 +
      (e.freeUnits ?? 0) * 3 * (0.5 + persona.aggression) + (e.xp ?? 0) * persona.aggression +
      (e.warMood ?? 0) * 3 * (0.5 + persona.aggression) + (e.routeTrade ?? 0);
  };
  for (const [slot, cat] of (['gov', 'econ', 'society'] as const).entries()) {
    const options = DOCTRINES.map((d, id) => ({ d, id })).filter(({ d }) => d.category === cat && (d.tech === null || p.techs[d.tech]));
    const best = options.sort((a, b) => score(b.id) - score(a.id))[0];
    if (best && best.id !== p.doctrines[slot] && score(best.id) > score(p.doctrines[slot]) + 5) {
      run(state, p.id, { type: 'setDoctrine', doctrine: best.id }, out);
      return;
    }
  }
}

/**
 * Upgrading outdated units that stand in a city with barracks (ships: harbor) – only from gold above the buying reserve,
 * the biggest gain in strength per gold first. Units in threatened cities go first anyway: they stand where they fight.
 */
function upgradeUnits(state: GameState, p: Player, sit: Situation, out: Out): void {
  const reserve = BUY_RESERVE + BUY_RESERVE_PER_CITY * sit.cities.length;
  if (p.gold <= reserve) return;
  const ctx = playerContext(state, p.id);
  const options = state.units
    .filter((u) => u.owner === p.id)
    .map((u) => ({ u, o: upgradeOption(state, u, ctx) }))
    .filter((x): x is { u: Unit; o: UpgradeOption } => x.o !== null && x.o.blocker === null)
    .sort((a, b) => gain(b.u, b.o) - gain(a.u, a.o));
  for (const { u, o } of options) {
    if (p.gold - o.cost < reserve) continue;
    run(state, p.id, { type: 'upgrade', unit: u.id }, out);
  }
}

const gain = (u: Unit, o: UpgradeOption) => (UNIT_TYPES[o.to].strength + UNIT_TYPES[o.to].ranged - UNIT_TYPES[u.type].strength - UNIT_TYPES[u.type].ranged) / o.cost;

function promote(state: GameState, p: Player, out: Out): void {
  for (const u of state.units) {
    if (u.owner !== p.id) continue;
    // What the unit has done most is offered first – that fits its role.
    const choices = awardChoices(u);
    if (!choices.length) continue;
    run(state, p.id, { type: 'award', unit: u.id, award: choices[0] }, out);
  }
}

/** Weight of a city-state kind for a leader (what its bonus is worth to them). */
function kindWeight(kind: CityStateKind, persona: Persona): number {
  switch (kind) {
    case 'seafaring': return 0.6 + persona.expansion * 0.6;
    case 'artisan': return 0.5 + persona.builder;
    case 'martial': return 0.4 + persona.aggression;
    case 'merchant': return 0.8;
  }
}

/**
 * Gold gifts to city-states (every third turn): only from what is above a reserve, and only where the gift wins a
 * friendship or the alliance, or keeps one that is about to slip.
 */
function courtCityStates(state: GameState, p: Player, sit: Situation, out: Out): void {
  if ((state.turn + p.id) % 3 !== 0) return;
  const reserve = 150 + 15 * sit.cities.length;
  if (p.gold < reserve + GIFT_AMOUNTS[0]) return;
  let best: { cs: number; gold: number } | null = null;
  let bestV = 0;
  for (const cs of cityStates(state)) {
    const r = relation(state, p.id, cs.id);
    if (!r.met || r.war) continue;
    const d = cs.cityState!;
    const infl = influenceOf(state, cs.id, p.id);
    const allyNeed = d.ally >= 0 && d.ally !== p.id ? Math.max(INFLUENCE_ALLY, (d.influence[d.ally] ?? 0) + 1) : INFLUENCE_ALLY;
    for (const gold of GIFT_AMOUNTS) {
      if (p.gold - gold < reserve) continue;
      const gain = giftInfluence(gold, state.turn);
      let value = 0;
      if (infl < INFLUENCE_FRIEND && infl + gain >= INFLUENCE_FRIEND) value += 1;
      if (d.ally !== p.id && infl + gain >= allyNeed && allyNeed - infl <= 80) value += 1.5;
      if (d.ally === p.id && infl < INFLUENCE_ALLY + 8) value += 0.6;
      else if (d.ally !== p.id && infl >= INFLUENCE_FRIEND && infl < INFLUENCE_FRIEND + 6) value += 0.4;
      const v = (value * kindWeight(d.kind, p.persona!) * 100) / gold;
      if (v > bestV) {
        bestV = v;
        best = { cs: cs.id, gold };
      }
    }
  }
  if (best && state.rng.next() < 0.6) run(state, p.id, { type: 'giftGold', target: best.cs, amount: best.gold }, out);
}

/** One turn of all computer players. */
export function aiTurn(state: GameState, out: Out): void {
  hostile = (a, b) => isHostile(state, a, b);
  const mass = landmasses(state.map);
  for (const p of state.players) {
    if (p.human || p.barbarian || !p.alive || !p.persona) continue;
    chooseResearch(state, p, out);
    if (!foundBlocker(state, p.id)) run(state, p.id, { type: 'foundReligion', tenet: tenetFor(p.persona) }, out);
    chooseDoctrines(state, p, out);
    const sit = situation(state, p.id);
    // No worthwhile site left at home, but good overseas sites known and reachable:
    // two settlers more than the expansion goal (they sail across the sea, see settle/aiNaval).
    let overseasScore: number | undefined;
    const overseas = () => (overseasScore ??= state.turn >= SEA_SCOUT_TURN && canShipSettlers(state, p.id) ? bestOverseasScore(state, p, mass) : -Infinity);
    if (state.turn >= SEA_SCOUT_TURN && sit.cities.length >= 2) {
      const os = overseas();
      if (os >= GOOD_OVERSEAS_SITE && bestHomeScore(state, p, mass) < OVERSEAS_RATIO * os) sit.overseasSettlers = 2;
    }
    manageCities(state, p, sit, out);
    courtCityStates(state, p, sit, out);
    promote(state, p, out);
    upgradeUnits(state, p, sit, out);
    const claimedSites = new Set<number>();
    const claimedJobs = new Set<number>();
    const roads = desiredRoads(state, p.id);
    const stranded: Unit[] = [];
    for (const u of state.units.filter((x) => x.owner === p.id)) {
      if (!state.units.includes(u) || u.carriedBy) continue;
      if (u.type === UnitTypeId.Settler) {
        if (settle(state, u, out, claimedSites, mass, overseas)) stranded.push(u);
      } else if (UNIT_TYPES[u.type].canWork) work(state, u, out, roads, claimedJobs);
      // Scouts including unique units replacing them (Bandeirante); merchant ships fight with the fleet.
      else if ((UNIT_TYPES[u.type].replaces ?? u.type) === UnitTypeId.Scout) explore(state, u, out);
      else if (UNIT_TYPES[u.type].trade && !UNIT_TYPES[u.type].naval) trade(state, u, out);
      else if (UNIT_TYPES[u.type].missionary) mission(state, u, out);
    }
    const sit2 = situation(state, p.id);
    const reserved = navalTurn(state, p, out, stranded, garrisonOf(state, p, sit2), isOffensive(state, p, sit2));
    airTurn(state, p, out, isOffensive(state, p, sit2) ? campaignTarget(state, p, sit2, mass) : -1);
    militaryTurn(state, p, situation(state, p.id), out, reserved, mass);
  }
}
