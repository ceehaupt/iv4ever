import { type Msg, msg } from '../i18n/msg';
import { religionEffect, stateReligion } from './religion';
import type { GameState } from './game';
import { forEachNeighbor, tileDistance, tilesAround } from './hex';
import { hasFreshWater, type GameMap, type Knows, resourceActive, tileYields, touchesRiver } from './map';
import { cityName } from './names';
import { BUILDINGS, BuildingId } from './rules/buildings';
import { RESOURCES, ResourceKind } from './rules/resources';
import { TechId } from './rules/techs';
import { IMPROVEMENTS, RESOURCE_IMPROVEMENT } from './rules/improvements';
import { Feature, isWater, Relief, Terrain, type Yields } from './rules/terrain';
import { PROCESSES } from './rules/processes';
import { UNIT_TYPES } from './rules/units';
import { AI_BONUS, peopleOf, playerTraits, unitForPeople } from './rules/leaders';
import { NO_TRAITS, type TraitFx } from './rules/traits';
import { type DoctrineEffects, sumEffects } from './rules/doctrines';
import { bestSuccessor, isOutdated } from './upgrade';

/**
 * Cities. Rules (our own design, see docs/RULES.md):
 * - Borders/work radius grow with culture: 1 ring → 2 rings (15 culture) → 3 rings (150 culture).
 * - Every citizen eats 2 food and works a tile; without a worthwhile tile they become a specialist (+2 trade).
 * - Mood: citizens above the contentment limit are unhappy: −10% production and trade each;
 *   if at least half are unhappy, there is unrest (no production, no trade).
 * - Supply: citizens above the supply limit eat 1 extra food each.
 * - Trade network: roads, rivers and own cities connect; with Seafaring coastal cities are connected to each other too.
 *   Cities connected to the palace get +2 trade; luxury goods only count when improved and connected.
 */

/** Build order: unit, building or conversion of the production (rules/processes.ts – never finishes, always last). */
export type BuildItem = { kind: 'unit' | 'building' | 'process'; id: number };

export interface City {
  id: number;
  owner: number;
  name: string;
  tile: number;
  size: number;
  foodStored: number;
  prodStored: number;
  culture: number;
  founded: number;
  queue: BuildItem[];
  buildings: number[];
  /** Worked tiles (excluding the city tile). */
  worked: number[];
  /** Tiles locked by the player – not changed by the automation. */
  locked: number[];
  /** Religion the city follows (ID in state.religions). */
  religion?: number;
  /** Turn in which the current item was bought with gold (the item can then no longer be changed that turn). */
  bought?: number;
  /** Religious pressure per religion. */
  pressure?: Record<number, number>;
}

export interface CityReport {
  yields: Yields;
  research: number;
  gold: number;
  culture: number;
  foodUpkeep: number;
  surplus: number;
  foodToGrow: number;
  specialists: number;
  moodLimit: number;
  unhappy: number;
  unrest: boolean;
  supplyLimit: number;
  supplyDeficit: number;
  /** Factor on production and trade due to unhappiness (0–1). */
  efficiency: number;
  radius: number;
  /** Connected to the palace (trade network). */
  connected: boolean;
  coastal: boolean;
}

export interface TurnEvent {
  player: number;
  /** Message in the reader's language (rendered by the browser, i18n/render.ts). */
  msg: Msg;
  tile: number;
  city?: number;
  /** Set when a civilization was eliminated: its player ID (the UI shows the leader's farewell). */
  eliminated?: number;
  /** Who took the last city (missing when the civilization died out otherwise, e.g. its last settler fell). */
  by?: number;
}

/** A recipient-specific event retained for the lifetime of a saved game. */
export interface HistoryEvent extends TurnEvent { turn: number }

/** Everything a city's accounting needs to know about its player (computed once per turn). */
export interface PlayerContext {
  knows: Knows;
  /** Available strategic resources (keys): improved, in own territory, connected. */
  strategic: Set<string>;
  rate: number;
  capital: number;
  connected: Set<number>;
  luxuries: number;
  all: { mood: number; supply: number; specialistTrade: number; coastalTrade: number };
  /** Yield factor from the difficulty level (computer players only, otherwise 1). */
  bonus: number;
  /** Sum of the doctrine effects. */
  doctrine: Required<DoctrineEffects>;
  /** At war with any civilization (for war weariness). */
  atWar: boolean;
  /** Upheaval after a doctrine change: no research, no gold. */
  upheaval: boolean;
  /** Trade from trade routes per city ID. */
  routeTrade: Map<number, number>;
  /** Traits of the civilization. */
  traits: TraitFx;
}

export const CITY_MIN_DISTANCE = 3;
export const FOOD_PER_CITIZEN = 2;
export const SPECIALIST_TRADE = 2;
export const BASE_MOOD = 4;
export const BASE_SUPPLY = 4;
export const FRESH_WATER_SUPPLY = 2;
export const BASE_CULTURE = 1;
export const CONNECTION_TRADE = 2;
const BORDER_STEPS = [0, 15, 150];
const CENTER_MIN: Yields = { food: 2, prod: 1, trade: 1 };

export function foodToGrow(size: number): number {
  return 14 + 6 * size;
}

export function cityRadius(c: City): number {
  let r = 0;
  for (const step of BORDER_STEPS) if (c.culture >= step) r++;
  return r;
}

/** Culture until the next border growth, null = maximum reached. */
export function cultureToNextRadius(c: City): number | null {
  const next = BORDER_STEPS.find((s) => s > c.culture);
  return next === undefined ? null : next - c.culture;
}

/** Production cost; `fx` = traits of the civilization (discounts on settlers, ships, harbors, wonders, fortifications). */
export function buildCost(item: BuildItem, fx: TraitFx = NO_TRAITS): number {
  let base: number;
  let discount = 0;
  // Conversions have no cost: they never finish.
  if (item.kind === 'process') return 0;
  if (item.kind === 'unit') {
    const u = UNIT_TYPES[item.id];
    base = u.cost;
    if (u.canFound) discount = fx.settlerDiscount;
    else if (u.naval) discount = fx.navalDiscount;
  } else {
    const b = BUILDINGS[item.id];
    base = b.cost;
    if (b.wonder) discount = fx.wonderDiscount;
    else if (item.id === BuildingId.Harbor) discount = fx.navalDiscount;
    else if (item.id === BuildingId.Palisade || item.id === BuildingId.Castle) discount = fx.wallsDiscount;
  }
  return discount ? Math.floor((base * (100 - discount) + 50) / 100) : base;
}



export function buildName(item: BuildItem): string {
  return item.kind === 'unit' ? UNIT_TYPES[item.id].name : item.kind === 'process' ? PROCESSES[item.id].name : BUILDINGS[item.id].name;
}

export function sameItem(a: BuildItem, b: BuildItem): boolean {
  return a.kind === b.kind && a.id === b.id;
}

export function isCoastal(map: GameMap, tile: number): boolean {
  let coast = false;
  forEachNeighbor(map, tile, (n) => {
    if (map.terrain[n] === Terrain.Coast || map.terrain[n] === Terrain.Ocean) coast = true;
  });
  return coast;
}

/** Borders a lake (work boats can be built here). */
export function touchesLake(map: GameMap, tile: number): boolean {
  let lake = false;
  forEachNeighbor(map, tile, (n) => {
    if (map.terrain[n] === Terrain.Lake) lake = true;
  });
  return lake;
}

export function knowsFn(state: GameState, owner: number): Knows {
  const techs = state.players[owner].techs;
  return (t) => techs[t] === 1;
}

/** World wonders already standing somewhere. */
export function builtWonders(state: GameState): Set<number> {
  const out = new Set<number>();
  for (const c of state.cities) for (const b of c.buildings) if (BUILDINGS[b].wonder) out.add(b);
  return out;
}

/** What can this city build now? Units need the technology and connected strategic resources. */
export function availableItems(state: GameState, c: City, ctx: PlayerContext = playerContext(state, c.owner)): BuildItem[] {
  const knows = ctx.knows;
  const items: BuildItem[] = [];
  const coastalCity = isCoastal(state.map, c.tile);
  const onLake = touchesLake(state.map, c.tile);
  UNIT_TYPES.forEach((u, id) => {
    if (u.tech !== null && !knows(u.tech)) return;
    // Unique units are not in the list: the civilization builds the standard unit and receives its own.
    if (u.replaces !== undefined) return;
    // Missionaries spread the state religion – without one there are none.
    if (u.missionary && stateReligion(state, c.owner) === undefined) return;
    if (u.naval && !coastalCity && !(u.lakes && onLake)) return;
    if (u.resources.some((r) => !ctx.strategic.has(r))) return;
    // Outdated: a successor in its line can be built (sim/upgrade.ts).
    if (isOutdated(ctx, id)) return;
    items.push({ kind: 'unit', id });
  });
  const wonders = builtWonders(state);
  const coastal = isCoastal(state.map, c.tile);
  BUILDINGS.forEach((b, id) => {
    if (!b.buildable || c.buildings.includes(id) || c.queue.some((q) => q.kind === 'building' && q.id === id)) return;
    if (b.tech !== null && !knows(b.tech)) return;
    if (b.requires !== undefined && !c.buildings.includes(b.requires)) return;
    if (b.coastal && !coastal) return;
    if (b.wonder && wonders.has(id)) return;
    // Grand project parts only once per player.
    if (b.project && state.cities.some((o) => o.owner === c.owner && (o.buildings.includes(id) || o.queue.some((q) => q.kind === 'building' && q.id === id)))) return;
    items.push({ kind: 'building', id });
  });
  PROCESSES.forEach((p, id) => {
    if (knows(p.tech) && !c.queue.some((q) => q.kind === 'process' && q.id === id)) items.push({ kind: 'process', id });
  });
  return items;
}

/**
 * Units whose technology is known but which fail due to missing strategic resources –
 * with a hint what to do (for the greyed-out display in the build list).
 */
export function lockedUnits(state: GameState, c: City, ctx: PlayerContext = playerContext(state, c.owner)): { id: number; reason: Msg }[] {
  const out: { id: number; reason: Msg }[] = [];
  const coastal = isCoastal(state.map, c.tile);
  UNIT_TYPES.forEach((u, id) => {
    if (u.replaces !== undefined || (u.tech !== null && !ctx.knows(u.tech)) || isOutdated(ctx, id)) return;
    if (u.missionary && stateReligion(state, c.owner) === undefined) return;
    if (u.naval && !coastal && !(u.lakes && touchesLake(state.map, c.tile))) return;
    const missing = u.resources.filter((r) => !ctx.strategic.has(r));
    if (missing.length) {
      // Several missing resources: "A · B" (nested messages).
      const reason = missing.map((k) => resourceHint(state, c.owner, k, ctx)).reduce((a, b) => msg('blocker.list', { a: { msg: a }, b: { msg: b } }));
      out.push({ id, reason });
    }
  });
  return out;
}

/** What is missing for a strategic resource to count (deposit, improvement, connection). */
function resourceHint(state: GameState, owner: number, key: string, ctx: PlayerContext): Msg {
  const resId = RESOURCES.findIndex((r) => r?.key === key);
  const res = RESOURCES[resId]!;
  const impId = RESOURCE_IMPROVEMENT[key];
  const imp = IMPROVEMENTS[impId];
  const missing = (fix: Msg) => msg('blocker.resourceMissing', { icon: res.icon, resource: { resource: resId }, fix: { msg: fix } });
  let deposit = false;
  let improved = false;
  for (let i = 0; i < state.tileOwner.length; i++) {
    if (state.tileOwner[i] !== owner || state.map.resource[i] !== resId) continue;
    deposit = true;
    if (resourceActive(state.map, i, ctx.knows)) improved = true;
  }
  if (!deposit) return missing(msg('blocker.resourceNoDeposit'));
  if (!improved) {
    return missing(imp && !ctx.knows(imp.tech)
      ? msg('blocker.resourceImproveTech', { improvement: { improvement: impId }, tech: { tech: imp.tech } })
      : msg('blocker.resourceImprove', { improvement: { improvement: impId } }));
  }
  return missing(msg('blocker.resourceConnect'));
}

export function cityAt(state: GameState, tile: number): City | undefined {
  return state.cities.find((c) => c.tile === tile);
}

/**
 * Reason why no city can be founded here – or null.
 * Purely from the map, known cities and tile ownership so the UI can use the same check.
 */
export function foundingBlockerAt(
  map: GameMap, cityTiles: readonly number[], tileOwner: ArrayLike<number>, owner: number, tile: number,
): Msg | null {
  if (isWater(map.terrain[tile]) || map.relief[tile] === Relief.Mountain || map.feature[tile] === Feature.Ice) {
    return msg('blocker.noCityHere');
  }
  if (cityTiles.some((t) => tileDistance(map, t, tile) < CITY_MIN_DISTANCE)) {
    return msg('blocker.cityTooClose', { min: CITY_MIN_DISTANCE });
  }
  const o = tileOwner[tile];
  if (o >= 0 && o !== owner) return msg('blocker.foreignTerritory');
  return null;
}

export function foundingBlocker(state: GameState, owner: number, tile: number): Msg | null {
  return foundingBlockerAt(state.map, state.cities.map((c) => c.tile), state.tileOwner, owner, tile);
}

export function foundCity(state: GameState, owner: number, tile: number): City {
  const taken = new Set(state.cities.map((c) => c.name));
  const ownCount = state.cities.filter((c) => c.owner === owner).length;
  const city: City = {
    id: state.nextCityId++,
    owner,
    name: peopleOf(state.players[owner])?.cities.find((n) => !taken.has(n)) ?? cityName(state.map.seed, owner, ownCount, taken),
    tile,
    size: 1,
    foodStored: 0,
    prodStored: 0,
    culture: 0,
    founded: state.turn,
    queue: [],
    buildings: ownCount === 0 ? [BuildingId.Palace] : [],
    worked: [],
    locked: [],
  };
  state.cities.push(city);
  state.players[owner].foundedCity = true;
  // Cities count as road nodes; an improvement under the city is removed.
  state.map.road[tile] = 1;
  state.map.improvement[tile] = 0;
  recomputeOwnership(state);
  assignTiles(state, city);
  return city;
}

/**
 * Tile ownership: every city claims the tiles within its radius; on overlap the closer city wins,
 * on a tie the older one. City tiles always belong to their city.
 */
export function recomputeOwnership(state: GameState): void {
  const m = state.map;
  state.tileOwner.fill(-1);
  state.tileCity.fill(-1);
  const best = new Int32Array(m.width * m.height).fill(1 << 30);
  const cities = [...state.cities].sort((a, b) => a.id - b.id);
  for (const c of cities) {
    best[c.tile] = -1;
    state.tileOwner[c.tile] = c.owner;
    state.tileCity[c.tile] = c.id;
  }
  for (const c of cities) {
    for (const t of tilesAround(m, c.tile, cityRadius(c))) {
      const d = tileDistance(m, c.tile, t);
      if (d < best[t]) {
        best[t] = d;
        state.tileOwner[t] = c.owner;
        state.tileCity[t] = c.id;
      }
    }
  }
  for (const c of cities) {
    c.worked = c.worked.filter((t) => state.tileCity[t] === c.id);
    c.locked = c.locked.filter((t) => state.tileCity[t] === c.id);
  }
}

/** Tiles this city may work. */
export function workableTiles(state: GameState, c: City): number[] {
  return tilesAround(state.map, c.tile, cityRadius(c)).filter((t) => t !== c.tile && state.tileCity[t] === c.id);
}

/**
 * A player's trade network: cities connected to the palace.
 * Nodes are tiles with a road or river (not in foreign territory); with Seafaring
 * all own coastal cities are additionally connected to each other.
 */
export function tradeNetwork(state: GameState, owner: number, knows: Knows): { capital: number; connected: Set<number> } {
  const own = state.cities.filter((c) => c.owner === owner);
  const capital = own.find((c) => c.buildings.includes(BuildingId.Palace));
  const connected = new Set<number>();
  if (!capital) return { capital: -1, connected };
  const m = state.map;
  const node = (t: number) =>
    (m.road[t] === 1 || touchesRiver(m, t)) && (state.tileOwner[t] < 0 || state.tileOwner[t] === owner);
  const cityByTile = new Map(own.map((c) => [c.tile, c]));
  const seafaring = knows(TechId.Seafaring);
  const seen = new Uint8Array(m.width * m.height);
  const queue = [capital.tile];
  seen[capital.tile] = 1;
  let coastLinked = false;
  while (queue.length) {
    const t = queue.pop()!;
    const city = cityByTile.get(t);
    if (city) {
      connected.add(city.id);
      if (seafaring && !coastLinked && isCoastal(m, t)) {
        coastLinked = true;
        for (const c of own) {
          if (!seen[c.tile] && isCoastal(m, c.tile)) {
            seen[c.tile] = 1;
            queue.push(c.tile);
          }
        }
      }
    }
    forEachNeighbor(m, t, (n) => {
      if (!seen[n] && (node(n) || cityByTile.has(n))) {
        seen[n] = 1;
        queue.push(n);
      }
    });
  }
  return { capital: capital.id, connected };
}

export function playerContext(state: GameState, owner: number): PlayerContext {
  const knows = knowsFn(state, owner);
  const { capital, connected } = tradeNetwork(state, owner, knows);
  // Luxury goods: improved, in own territory and connected via the tile's city.
  const lux = new Set<number>();
  const strategic = new Set<string>();
  const m = state.map;
  for (let i = 0; i < state.tileOwner.length; i++) {
    if (state.tileOwner[i] !== owner) continue;
    const r = RESOURCES[m.resource[i]];
    if (!r || r.kind === ResourceKind.Bonus || !resourceActive(m, i, knows)) continue;
    if (!connected.has(state.tileCity[i])) continue;
    if (r.kind === ResourceKind.Luxury) lux.add(m.resource[i]);
    else strategic.add(r.key);
  }
  const all = { mood: 0, supply: 0, specialistTrade: 0, coastalTrade: 0 };
  for (const c of state.cities) {
    if (c.owner !== owner) continue;
    for (const b of c.buildings) {
      const a = BUILDINGS[b].all;
      if (!a) continue;
      all.mood += a.mood ?? 0;
      all.supply += a.supply ?? 0;
      all.specialistTrade += a.specialistTrade ?? 0;
      all.coastalTrade += a.coastalTrade ?? 0;
    }
  }
  const pl = state.players[owner];
  const bonus = pl.human || pl.barbarian || pl.cityState ? 1 : AI_BONUS[state.options.difficulty ?? 'normal'];
  const traits = playerTraits(pl);
  const doctrine = sumEffects(pl.doctrines ?? []);
  doctrine.researchPct += traits.researchPct;
  const atWar = Object.entries(state.diplomacy?.relations ?? {}).some(([k, r]) => r.war && k.split(':').map(Number).includes(owner));
  // Trade routes: base value 2 + 1 per 8 tiles of distance, +1 abroad; the destination city gets 1.
  const routeTrade = new Map<number, number>();
  for (const r of state.routes ?? []) {
    const from = state.cities.find((c) => c.id === r.from);
    const to = state.cities.find((c) => c.id === r.to);
    if (!from || !to) continue;
    if (from.owner === owner) {
      const v = 2 + Math.floor(tileDistance(state.map, from.tile, to.tile) / 8) + (to.owner !== owner ? 1 : 0) + doctrine.routeTrade +
        (knows(TechId.Globalization) ? 1 : 0);
      const withTraits = Math.floor((v * (100 + traits.routePct)) / 100);
      routeTrade.set(from.id, (routeTrade.get(from.id) ?? 0) + withTraits);
    }
    if (to.owner === owner) routeTrade.set(to.id, (routeTrade.get(to.id) ?? 0) + 1);
  }
  return {
    knows, strategic, rate: pl.rate, capital, connected, luxuries: lux.size, all, bonus, doctrine, atWar,
    upheaval: (pl.upheaval ?? 0) > 0, routeTrade, traits,
  };
}

function centerYields(state: GameState, c: City, knows: Knows): Yields {
  const y = tileYields(state.map, c.tile, knows);
  return {
    food: Math.max(y.food, CENTER_MIN.food),
    prod: Math.max(y.prod, CENTER_MIN.prod),
    trade: Math.max(y.trade, CENTER_MIN.trade),
  };
}

function workedYields(state: GameState, c: City, t: number, knows: Knows): Yields {
  const y = tileYields(state.map, t, knows);
  if (isWater(state.map.terrain[t])) for (const b of c.buildings) y.food += BUILDINGS[b].waterFood ?? 0;
  return y;
}

/** Distinct active, connected luxury goods of a player. */
export function luxuryCount(state: GameState, owner: number): number {
  return playerContext(state, owner).luxuries;
}

/**
 * Distribute citizens over tiles. Locked tiles stay; the rest is chosen by value,
 * with priority for food while food is scarce. Whoever finds no worthwhile tile becomes a specialist.
 */
export function assignTiles(state: GameState, c: City): void {
  const knows = knowsFn(state, c.owner);
  const workable = new Set(workableTiles(state, c));
  c.locked = c.locked.filter((t) => workable.has(t)).slice(0, c.size);
  c.worked = [...c.locked];
  const center = centerYields(state, c, knows);
  let food = center.food;
  for (const t of c.worked) food += workedYields(state, c, t, knows).food;
  const free = [...workable].filter((t) => !c.worked.includes(t)).map((t) => ({ t, y: workedYields(state, c, t, knows) }));
  while (c.worked.length < c.size && free.length) {
    const need = (c.worked.length + 1) * FOOD_PER_CITIZEN + 2; // +2 surplus as the target
    const foodWeight = food < need ? 3 : 1.6;
    let bestIdx = -1;
    let bestScore = SPECIALIST_TRADE * 1.0;
    free.forEach((f, k) => {
      const s = f.y.food * foodWeight + f.y.prod * 1.7 + f.y.trade * 1.0 + f.t * 1e-9;
      if (s > bestScore) {
        bestScore = s;
        bestIdx = k;
      }
    });
    if (bestIdx < 0) break;
    const [pick] = free.splice(bestIdx, 1);
    c.worked.push(pick.t);
    food += pick.y.food;
  }
}

export function cityReport(state: GameState, c: City, ctx: PlayerContext = playerContext(state, c.owner)): CityReport {
  const m = state.map;
  const y = centerYields(state, c, ctx.knows);
  for (const t of c.worked) {
    const ty = workedYields(state, c, t, ctx.knows);
    y.food += ty.food;
    y.prod += ty.prod;
    y.trade += ty.trade;
  }
  const specialists = Math.max(0, c.size - c.worked.length);
  y.trade += specialists * (SPECIALIST_TRADE + ctx.all.specialistTrade);
  const connected = ctx.connected.has(c.id);
  const coastal = isCoastal(m, c.tile);
  if (connected && c.id !== ctx.capital) y.trade += CONNECTION_TRADE;
  if (coastal) y.trade += ctx.all.coastalTrade;
  y.trade += ctx.routeTrade.get(c.id) ?? 0;
  y.trade += ctx.traits.cityTrade;

  let culture = BASE_CULTURE;
  const d = ctx.doctrine;
  let mood = BASE_MOOD + ctx.luxuries + ctx.all.mood + d.mood + (ctx.atWar ? d.warMood : 0);
  let supply = BASE_SUPPLY + (hasFreshWater(m, c.tile) ? FRESH_WATER_SUPPLY : 0) + ctx.all.supply + d.supply;
  let researchPct = d.researchPct;
  let goldPct = d.goldPct;
  let prodPct = d.prodPct;
  let flatResearch = 0;
  for (const id of c.buildings) {
    const b = BUILDINGS[id];
    culture += b.culture;
    mood += b.mood;
    supply += b.supply;
    researchPct += b.researchPct ?? 0;
    goldPct += b.goldPct ?? 0;
    prodPct += b.prodPct ?? 0;
    flatResearch += b.research ?? 0;
    y.trade += b.trade ?? 0;
  }
  // Tenet of the religion the city follows.
  const rel = religionEffect(state, c);
  culture += rel.culture;
  mood += rel.mood;
  supply += rel.supply;
  researchPct += rel.researchPct;
  const unhappy = Math.max(0, c.size - mood);
  const unrest = unhappy > 0 && unhappy * 2 >= c.size;
  const efficiency = unrest ? 0 : Math.max(0, 1 - 0.1 * unhappy);
  const supplyDeficit = Math.max(0, c.size - supply);
  const foodUpkeep = c.size * FOOD_PER_CITIZEN + supplyDeficit;
  const trade = Math.floor(y.trade * efficiency);
  const prod = Math.floor(Math.floor(y.prod * efficiency) * (1 + prodPct / 100));
  const baseResearch = Math.floor((trade * ctx.rate) / 100);
  const research = unrest || ctx.upheaval ? 0 : Math.floor(baseResearch * (1 + researchPct / 100)) + flatResearch;
  const gold = ctx.upheaval ? 0 : Math.floor((trade - baseResearch) * (1 + goldPct / 100));
  culture = Math.floor(culture * (1 + d.culturePct / 100));
  return {
    yields: { food: y.food, prod, trade },
    research,
    gold,
    culture: unrest ? 0 : culture,
    foodUpkeep,
    surplus: y.food - foodUpkeep,
    foodToGrow: foodToGrow(c.size),
    specialists,
    moodLimit: mood,
    unhappy,
    unrest,
    supplyLimit: supply,
    supplyDeficit,
    efficiency,
    radius: cityRadius(c),
    connected,
    coastal,
  };
}

export interface CityTurnResult {
  research: number;
  gold: number;
  /** New units (type) appearing on the city tile. */
  newUnits: number[];
  radiusChanged: boolean;
  /** Completed world wonder (building ID). */
  wonder?: number;
}

/**
 * Conversions only ever stand at the end of the build list, at most one: they never finish, everything behind
 * them would wait forever. Keeps the last conversion and moves it behind the other orders.
 */
export function normalizeQueue(c: City): void {
  const process = c.queue.filter((q) => q.kind === 'process').pop();
  if (!process) return;
  c.queue = [...c.queue.filter((q) => q.kind !== 'process'), process];
}

/** One turn for a city: food, production, culture. */
export function processCity(state: GameState, c: City, events: TurnEvent[], ctx: PlayerContext): CityTurnResult {
  assignTiles(state, c);
  const rep = cityReport(state, c, ctx);
  const res: CityTurnResult = {
    research: Math.floor(rep.research * ctx.bonus), gold: rep.gold, newUnits: [], radiusChanged: false,
  };
  const ev = (m: Msg) => events.push({ player: c.owner, msg: m, tile: c.tile, city: c.id });
  const city = c.name;
  // Outdated units in the queue become their successor (the stored production stays).
  c.queue = c.queue.map((q) => {
    const next = q.kind === 'unit' ? bestSuccessor(ctx, q.id) : null;
    if (next === null) return q;
    ev(msg('event.queueUpgraded', { city, from: { unit: q.id }, to: { unit: next } }));
    return { kind: 'unit', id: next };
  });

  // Food (the difficulty bonus only applies to the surplus)
  c.foodStored += rep.surplus > 0 ? Math.floor(rep.surplus * ctx.bonus) : rep.surplus;
  if (c.foodStored >= rep.foodToGrow) {
    const keep = Math.max(0, ...c.buildings.map((b) => BUILDINGS[b].keepFood));
    c.foodStored = c.foodStored - rep.foodToGrow + Math.floor(rep.foodToGrow * keep);
    c.size++;
    ev(msg('event.cityGrows', { city, size: c.size }));
  } else if (c.foodStored < 0) {
    c.foodStored = 0;
    if (c.size > 1) {
      c.size--;
      ev(msg('event.cityFamine', { city, size: c.size }));
    }
  }

  // Production (at most one finished item per turn)
  const made = Math.floor(rep.yields.prod * ctx.bonus);
  const item = c.queue[0];
  let converted = 0;
  if (item?.kind === 'process') {
    // Conversion: this turn's production becomes research, gold or culture; stored production waits for the next order.
    const out = PROCESSES[item.id].output;
    if (out === 'research') res.research += made;
    else if (out === 'gold') res.gold += made;
    else converted = made;
  } else if (!item) {
    // Without an order the production is not lost: it goes into gold (like the Wealth conversion, even without its technology).
    res.gold += made;
  } else c.prodStored += made;
  if (!item) {
    ev(msg('event.cityIdle', { city, gold: made }));
  } else if (item.kind === 'process') {
    // Conversions never finish.
  } else if (item.kind === 'building' && BUILDINGS[item.id].wonder && builtWonders(state).has(item.id)) {
    c.queue.shift();
    ev(msg('event.cityWonderLost', { city, building: { building: item.id } }));
  } else if (c.prodStored >= buildCost(item, ctx.traits)) {
    const unit = item.kind === 'unit' ? UNIT_TYPES[item.id] : null;
    if (unit && unit.popCost > 0 && c.size <= unit.popCost) {
      ev(msg('event.cityNeedsSize', { city, unit: { unit: item.id }, size: unit.popCost + 1 }));
    } else {
      c.prodStored -= buildCost(item, ctx.traits);
      c.queue.shift();
      if (unit) {
        c.size -= unit.popCost;
        res.newUnits.push(unitForPeople(peopleOf(state.players[c.owner]), item.id));
      } else {
        c.buildings.push(item.id);
        if (BUILDINGS[item.id].wonder) res.wonder = item.id;
      }
      ev(item.kind === 'unit' ? msg('event.cityUnitDone', { city, unit: { unit: item.id } }) : msg('event.cityBuildingDone', { city, building: { building: item.id } }));
    }
  }

  // Culture
  const before = cityRadius(c);
  c.culture += rep.culture + converted;
  if (cityRadius(c) !== before) {
    res.radiusChanged = true;
    ev(msg('event.cityBorders', { city }));
  }
  assignTiles(state, c);
  return res;
}
