import { performPillage, pillageBlocker } from './pillage';
import { performUpgrade, upgradeOption } from './upgrade';
import { type Msg, msg } from '../i18n/msg';
import { foundBlocker, foundReligion, missionize, type Religion, religionTurn, stateReligion, TENETS, type TenetKey } from './religion';
import { createMemory, type PlayerMemory, rememberTiles } from './memory';
import { environmentTurn } from './environment';
import { frontierTiles, hasUnexplored } from './explore';
import { airStrike, rebase } from './air';
import {
  assignTiles, availableItems, normalizeQueue, type BuildItem, type City, cityAt, cityReport, foundCity, foundingBlocker, knowsFn,
  playerContext, processCity, recomputeOwnership, sameItem, type HistoryEvent, type TurnEvent, workableTiles,
} from './city';
import { tilesAround } from './hex';
import type { GameMap } from './map';
import type { GeneratedWorld, MapGenOptions } from './mapgen';
import { findPath, roadStepCost, stepCost } from './path';
import { Rng } from './rng';
import { BUILDINGS, BuildingId } from './rules/buildings';
import type { JobKind } from './rules/improvements';
import { canResearch, nextStepTowards, TECHS, TechId, techCost } from './rules/techs';
import { isWater, tileMoveCost } from './rules/terrain';
import { MOVE_SCALE, START_UNITS, UNIT_TYPES, unitMaxMoves } from './rules/units';
import { AWARDS, AwardId, xpForLevel } from './rules/veterancy';
import { addDeed, awardChoices, initVeterancy } from './veterancy';
import { markVisible } from './vision';
import { DEFAULT_DOCTRINES, DOCTRINES } from './rules/doctrines';
import { tileDistance } from './hex';
import { randomEvents } from './events';
import { assignColors, assignSlots, cleanName, peopleOf, type Persona, PERSONAS, personaFor, personaOf, playerTraits, rulerFor, type SeatChoice, slotFor, unitForPeople } from './rules/leaders';
import { applyJob, jobBlocker, jobsFor, jobTurns } from './work';
import { chooseWorkerTask, claimedWorkTiles, desiredRoads } from './autoWork';
import { buy, buyBlocker } from './purchase';
import { sailable, unitCost } from './naval';
import { aiTurn } from './ai';
import {
  aiDiplomacy, alliesOf, asDeal, cancelAlliance, counterOffer, createDiplomacy, cutWarRoutes, dealBlocker, declareWar, rejected, type Diplomacy, evaluate, execute, mayEnterTerritory, type Proposal, relation,
  updateContacts,
} from './diplomacy';
import { checkVictory, type Victory } from './victory';
import { barbarianTurn, type Camp } from './barbarians';
import { checkEliminations, type CombatEvent, healUnits, performAttack, razeCamp } from './war';
import { enterVillage, knownVillages, placeVillages } from './villages';
import { type CityStateData, cityStatesTurn, giftGold, onRouteEstablished, placeCityStates } from './cityStates';
import { isCityState } from './players';
import { giftInfluence, MIN_GIFT } from './rules/cityStates';

export const Orders = {
  None: 0,
  /** Fortified (combat units) or sleeping – stays until woken up. */
  Fortify: 1,
  /** Do nothing this turn. */
  Skip: 2,
  /** On the way to a target (remaining path in path). */
  Goto: 3,
  /** Worker at work (job in job). */
  Work: 4,
  /** Explores on its own until nothing is reachable any more or enemies appear. */
  Explore: 5,
  /** Sentry: like fortified, but wakes up as soon as a new enemy comes into sight. */
  Sentry: 6,
} as const;

/** Defends dug in (fortify or sentry): +defense. */
export function isFortified(u: { orders: number }): boolean {
  return u.orders === Orders.Fortify || u.orders === Orders.Sentry;
}

export interface Unit {
  id: number;
  type: number;
  owner: number;
  tile: number;
  /** Remaining movement points (scaled by MOVE_SCALE). */
  moves: number;
  orders: number;
  path: number[] | null;
  /** Current worker job. */
  job?: JobKind | null;
  /** Hit points 0–100. */
  hp: number;
  xp: number;
  /** Level reached (0 = Recruit; rank = min(level, 3), see rules/veterancy.ts). */
  level: number;
  /** Award picks still open (one per level-up). */
  picks: number;
  awards: number[];
  /** Deed counter per award. */
  deeds: number[];
  /** Moved or fought this turn (no healing). */
  acted: boolean;
  /** Aboard this ship (unit ID). */
  carriedBy?: number | null;
  /** AI memory: target tile or task. */
  aiTarget?: number;
  /** Turn in which this unit last intercepted an air strike (fighter, anti-air). */
  interceptedTurn?: number;
  /** Explore: foreign units this unit already has in view (only new ones make it stop). */
  exploreSeen?: number[];
  /** Worker in automation mode (human): picks tiles and jobs itself; target in aiTarget. */
  auto?: boolean;
}

export interface Player {
  id: number;
  name: string;
  human: boolean;
  alive: boolean;
  /** 1 = tile has been seen before. */
  explored: Uint8Array;
  /** 1 = tile is currently visible (derived, not saved). */
  visible: Uint8Array;
  gold: number;
  /** Research progress (for the current technology, or saved up while none is chosen). */
  research: number;
  /** Share of trade going to research in percent (rest = gold), steps of 10. */
  rate: number;
  /** 1 = technology known (index = tech ID). */
  techs: Uint8Array;
  /** Research goal (-1 = none); the next step towards it is researched. */
  goal: number;
  /** Neutral raider faction. */
  barbarian?: boolean;
  /** AI personality (computer players only). */
  persona?: Persona;
  /** Active doctrines [government, economy, society]. */
  doctrines: number[];
  /** Remaining turns of upheaval after a doctrine change. */
  upheaval: number;
  /** Accumulated faith (to found a religion). */
  faith?: number;
  /** Slot in PERSONAS: determines the civilization (unique unit, cities) and color (missing in older save games → color by ID). */
  slot?: number;
  /** Leader within the civilization (index in PERSONAS[slot].leaders), determines the traits; missing in older save games → first. */
  ruler?: number;
  /** Color (slot in the player palette); missing in older save games → slot. */
  color?: number;
  /** Custom leader name (humans only). */
  leaderName?: string;
  /** Name of the human playing (online / named hotseat seats) – the browser composes the display name from these parts. */
  user?: string;
  /** Custom name of the civilization (humans only). */
  peopleName?: string;
  /** Hotseat seat without a name: shown as "Player N (civilization)". */
  numbered?: boolean;
  /** The AI plays this human's civilization (handOverToAi). */
  aiTakeover?: boolean;
  /** Has had a city before (after that the civilization is eliminated without cities, see checkEliminations). */
  foundedCity?: boolean;
  /** Last seen state in the fog (humans only, only for the view – see memory.ts). */
  memory?: PlayerMemory;
  /** City-state (one city, influence, quests – see cityStates.ts); missing for civilizations and raiders. */
  cityState?: CityStateData;
}

/** A player's economic balance per turn. */
export interface Economy {
  trade: number;
  research: number;
  goldIncome: number;
  cityUpkeep: number;
  unitUpkeep: number;
  freeUnits: number;
  net: number;
}

export interface GameState {
  history: HistoryEvent[];
  turn: number;
  map: GameMap;
  options: MapGenOptions;
  starts: number[];
  players: Player[];
  units: Unit[];
  nextUnitId: number;
  cities: City[];
  nextCityId: number;
  /** Derived (recomputeOwnership): owner or city per tile, -1 = nobody. */
  tileOwner: Int16Array;
  tileCity: Int32Array;
  /** Progress of running worker jobs: key "tile:job" → turns. */
  jobs: Record<string, number>;
  /** Player ID of the raiders (last entry in players). */
  barbarian: number;
  camps: Camp[];
  /** Tribal villages not yet visited (tiles), see villages.ts. */
  villages: number[];
  diplomacy: Diplomacy;
  /** Winner (as soon as a victory condition is met). */
  winner: Victory | null;
  /** Trade routes between cities. */
  routes: TradeRoute[];
  /** Founded religions. */
  religions: Religion[];
  rng: Rng;
}

export interface TradeRoute {
  from: number;
  to: number;
}

/** Minimum distance for a trade route; maximum number per home city. */
export const ROUTE_MIN_DISTANCE = 6;
export const ROUTES_PER_CITY = 2;

export type Command =
  | { type: 'move'; unit: number; target: number }
  | { type: 'fortify'; unit: number }
  | { type: 'skip'; unit: number }
  | { type: 'sentry'; unit: number }
  | { type: 'wake'; unit: number }
  | { type: 'explore'; unit: number }
  | { type: 'automate'; unit: number }
  | { type: 'disband'; unit: number }
  | { type: 'found'; unit: number }
  | { type: 'build'; city: number; item: BuildItem; append: boolean }
  | { type: 'unqueue'; city: number; index: number }
  | { type: 'buy'; city: number }
  | { type: 'toggleTile'; city: number; tile: number }
  | { type: 'setRate'; rate: number }
  | { type: 'work'; unit: number; job: JobKind }
  | { type: 'research'; tech: number }
  | { type: 'attack'; unit: number; target: number }
  | { type: 'award'; unit: number; award: number }
  | { type: 'load'; unit: number }
  | { type: 'declareWar'; target: number }
  | { type: 'propose'; target: number; proposal: Proposal }
  /** Answer an offer; `counter` = reject it and propose this instead (to the sender). */
  | { type: 'respond'; proposal: number; accept: boolean; counter?: Proposal }
  | { type: 'cancelAlliance'; target: number }
  /** Gold gift to a city-state (influence). */
  | { type: 'giftGold'; target: number; amount: number }
  | { type: 'airStrike'; unit: number; target: number }
  | { type: 'spreadReligion'; unit: number }
  | { type: 'foundReligion'; tenet: TenetKey }
  | { type: 'rebase'; unit: number; target: number }
  | { type: 'setDoctrine'; doctrine: number }
  | { type: 'establishRoute'; unit: number }
  | { type: 'pillage'; unit: number }
  /** Upgrade an outdated unit to the best successor of its line (sim/upgrade.ts). */
  | { type: 'upgrade'; unit: number };

export interface MoveEvent {
  unit: number;
  owner: number;
  /** Start tile + tiles entered. */
  steps: number[];
}

/**
 * A human's offer to an AI: accepted → carried out; rejected → an ultimatum means war (declared by the proposer),
 * otherwise the AI may answer with a counter-proposal (a pending offer back to the human).
 */
function proposeToAi(state: GameState, player: number, ai: number, p: Proposal, events: TurnEvent[]): { accept: boolean; reason: Msg } {
  // A new proposal restarts the negotiation: the AI's previous answer (counter-proposal) is void.
  state.diplomacy.pending = state.diplomacy.pending.filter((x) => !(x.from === ai && x.to === player && x.counter));
  const verdict = evaluate(state, ai, player, p);
  if (verdict.accept) execute(state, player, ai, p, events);
  events.push({ player, msg: msg('event.aiReply', { ai: { player: ai }, reason: { msg: verdict.reason }, accepted: verdict.accept }), tile: -1 });
  if (verdict.accept) return verdict;
  const d = asDeal(p);
  if (d.ultimatum) declareWar(state, player, ai, events);
  else {
    const counter = counterOffer(state, ai, player, p);
    if (counter) {
      state.diplomacy.pending.push({ id: state.diplomacy.nextProposalId++, from: ai, to: player, proposal: counter, turn: state.turn, counter: true });
      events.push({ player, msg: msg('event.counterOffer', { from: { player: ai } }), tile: -1 });
    }
  }
  return verdict;
}

/** A command that is not allowed; `msg` is shown to the player in their language. */
export class CommandError extends Error {
  constructor(readonly msg: Msg) {
    super(msg.key);
  }
}

export const HUMAN = 0;
/** Radius around the start tile that is known at the start of the game. */
export const START_KNOWN_RADIUS = 3;
export const DEFAULT_RATE = 60;
/** A city's sight (additionally the own territory is visible). */
export const CITY_SIGHT = 2;

export function newPlayer(id: number, n: number, name: string, human: boolean): Player {
  return {
    id,
    name,
    human,
    alive: true,
    explored: new Uint8Array(n),
    visible: new Uint8Array(n),
    gold: 0,
    research: 0,
    rate: DEFAULT_RATE,
    techs: new Uint8Array(TECHS.length),
    goal: -1,
    doctrines: [DEFAULT_DOCTRINES.gov, DEFAULT_DOCTRINES.econ, DEFAULT_DOCTRINES.society],
    upheaval: 0,
  };
}

export function createGame(world: GeneratedWorld, options: MapGenOptions): GameState {
  const n = world.map.width * world.map.height;
  // humans: 0 = pure AI game (automated test games), otherwise at least one human.
  const humans = options.humans === 0 ? 0 : Math.max(1, Math.min(world.starts.length, options.humans ?? 1));
  // Assign civilizations: humans may choose theirs (online per seat: options.seats, otherwise the first: options.leader),
  // everyone else gets one by seed.
  const isHuman = world.starts.map((_, id) => id < humans);
  const seats: SeatChoice[] = options.seats ??
    [{ leader: options.leader, ruler: options.ruler, color: options.color, leaderName: options.leaderName, peopleName: options.peopleName }];
  const slots = humans === 0
    ? world.starts.map((_, id) => slotFor(options.seed, id))
    : assignSlots(options.seed, isHuman, seats.map((x) => x.leader));
  const colors = assignColors(slots, humans > 0 ? seats.map((x) => x.color) : []);
  // Leader: each human seat picks one for the chosen civilization, everyone else (and "random") by seed.
  const chosenRuler = (id: number, slot: number) => {
    const seat = id < humans ? seats[id] : undefined;
    const r = seat?.ruler;
    return seat && slot === seat.leader && r !== undefined && Number.isInteger(r) && r >= 0 && r < PERSONAS[slot].leaders.length ? r : undefined;
  };
  const rulers = slots.map((slot, id) => chosenRuler(id, slot) ?? rulerFor(options.seed, slot));
  const players: Player[] = world.starts.map((_, id) => {
    const persona = personaOf(slots[id], rulers[id]);
    if (id < humans) {
      // Custom names apply to the seat that chose them (like the civilization choice).
      const seat = seats[id];
      const peopleName = cleanName(seat?.peopleName);
      const people = peopleName ?? persona.people;
      const leaderName = cleanName(seat?.leaderName);
      const user = cleanName(seat?.user);
      const numbered = !user && humans > 1;
      // English composition (logs, tools); the browser composes the name in its language from the parts.
      const name = user ? `${user} (${people})` : numbered ? `Player ${id + 1} (${people})` : people;
      return {
        ...newPlayer(id, n, name, true), slot: slots[id], ruler: rulers[id], color: colors[id],
        ...(leaderName ? { leaderName } : {}), ...(user ? { user } : {}), ...(peopleName ? { peopleName } : {}), ...(numbered ? { numbered } : {}),
      };
    }
    return { ...newPlayer(id, n, persona.people, false), persona, slot: slots[id], ruler: rulers[id], color: colors[id] };
  });
  const barbarian = players.length;
  players.push({ ...newPlayer(barbarian, n, 'Raiders', false), barbarian: true });
  const state: GameState = {
    history: players.filter((p) => !p.barbarian).map((p) => ({ turn: 1, player: p.id, tile: -1, msg: msg('event.gameStarted') })),
    turn: 1,
    map: world.map,
    options,
    starts: world.starts,
    barbarian,
    camps: [],
    villages: [],
    diplomacy: createDiplomacy(),
    winner: null,
    routes: [],
    religions: [],
    players,
    units: [],
    nextUnitId: 1,
    cities: [],
    nextCityId: 1,
    tileOwner: new Int16Array(n).fill(-1),
    tileCity: new Int32Array(n).fill(-1),
    jobs: {},
    rng: new Rng(options.seed ^ 0x5eed),
  };
  world.starts.forEach((tile, owner) => {
    const people = peopleOf(state.players[owner]);
    for (const type of START_UNITS) addUnit(state, owner, unitForPeople(people, type), tile);
    // One knows one's own homeland: the surroundings of the start tile count as explored.
    for (const t of tilesAround(state.map, tile, START_KNOWN_RADIUS)) state.players[owner].explored[t] = 1;
  });
  placeVillages(state);
  placeCityStates(state, world.cityStateSites ?? []);
  for (const p of state.players) refreshVision(state, p.id);
  return state;
}

/**
 * A human leaves the online game: the AI takes over their civilization (with its own personality).
 */
export function handOverToAi(state: GameState, id: number): void {
  const p = state.players[id];
  if (!p || !p.human) return;
  p.human = false;
  // The memory goes stale while the AI plays; on return it is recreated from the explored tiles.
  delete p.memory;
  // The AI continues the civilization with its own personality (older saves without a slot: by seed).
  p.persona = p.slot !== undefined ? personaOf(p.slot, p.ruler ?? 0) : personaFor(state.options.seed, id - 1 + state.players.length);
  p.name = `${p.name} (AI)`;
  p.aiTakeover = true;
}

/** A human returns to the online game and takes over their civilization from the AI again. */
export function handBackToHuman(state: GameState, id: number): void {
  const p = state.players[id];
  if (!p || p.human || p.barbarian) return;
  p.human = true;
  p.name = p.name.replace(/ \(AI\)$/, '');
  delete p.aiTakeover;
}

export function addUnit(state: GameState, owner: number, type: number, tile: number, xp = 0): Unit {
  const t = UNIT_TYPES[type];
  const awards = [...(t.startAwards ?? [])];
  const u: Unit = {
    id: state.nextUnitId++, type, owner, tile, moves: unitMaxMoves(type, awards), orders: Orders.None, path: null,
    hp: 100, xp: t.strength > 0 ? Math.max(xp, xpForLevel(t.startRank ?? 0)) : 0, level: 0, picks: 0, awards, deeds: [], acted: false,
  };
  initVeterancy(u);
  state.units.push(u);
  return u;
}

export function findUnit(state: GameState, id: number): Unit | undefined {
  return state.units.find((u) => u.id === id);
}

/**
 * Recompute a player's vision and add what was explored – allies share their vision, so update theirs
 * too. Runs after every step of every unit: hot path, hence no Set and only one tile loop.
 */
export function refreshVision(state: GameState, playerId: number): void {
  const allies = alliesOf(state, playerId);
  computeVision(state, playerId, allies);
  for (const a of allies) computeVision(state, a, alliesOf(state, a));
}

function computeVision(state: GameState, playerId: number, allies: number[]): void {
  const p = state.players[playerId];
  // Sources of vision: the player themselves and their allies (1 = source).
  const src = new Uint8Array(state.players.length);
  src[playerId] = 1;
  for (const a of allies) src[a] = 1;
  const vis = p.visible;
  const explored = p.explored;
  const owner = state.tileOwner;
  // Humans remember how tiles looked when they left their sight (state until now, then the newly visible).
  const mem = p.human ? (p.memory ??= createMemory(state, p)) : undefined;
  if (mem) rememberTiles(state, p, mem, vis);
  vis.fill(0);
  for (const u of state.units) {
    if (src[u.owner] === 1) markVisible(state.map, u.tile, UNIT_TYPES[u.type].sight, vis);
  }
  for (const c of state.cities) {
    if (src[c.owner] === 1) markVisible(state.map, c.tile, CITY_SIGHT, vis);
  }
  // Own territory is visible; everything visible counts as explored.
  for (let i = 0; i < vis.length; i++) {
    const o = owner[i];
    if (o >= 0 && src[o] === 1) vis[i] = 1;
    if (vis[i] === 1) explored[i] = 1;
  }
  if (mem) rememberTiles(state, p, mem, vis);
}

/** Tile → owner of the units standing there (-1 = empty). Stacks can only be of one color. */
function occupancy(state: GameState): Int16Array {
  const occ = new Int16Array(state.map.width * state.map.height).fill(-1);
  for (const c of state.cities) occ[c.tile] = c.owner;
  for (const u of state.units) occ[u.tile] = u.owner;
  return occ;
}

export function roadCostFor(state: GameState, owner: number): number {
  const t = state.players[owner].techs;
  return roadStepCost(t[TechId.Engineering] === 1, t[TechId.Railroad] === 1);
}

export function ownCityTiles(state: GameState, owner: number): Set<number> {
  return new Set(state.cities.filter((c) => c.owner === owner).map((c) => c.tile));
}

export function cargoOf(state: GameState, ship: Unit): Unit[] {
  return state.units.filter((x) => x.carriedBy === ship.id);
}

/** A player's free transports on water tiles: tile → ship. */
export function transportsOf(state: GameState, owner: number): Map<number, Unit> {
  const out = new Map<number, Unit>();
  for (const s of state.units) {
    const cap = UNIT_TYPES[s.type].cargo ?? 0;
    if (s.owner !== owner || !cap || !isWater(state.map.terrain[s.tile])) continue;
    if (cargoOf(state, s).length < cap && !out.has(s.tile)) out.set(s.tile, s);
  }
  return out;
}

/** Cost function from a player's point of view: own knowledge, visible foreign units block. */
/** Merchants travel through foreign territory in peace (not into foreign cities; the route is created from the neighbor tile). */
function traderMayEnter(state: GameState, u: Unit, tile: number): boolean {
  // Applies to merchants and missionaries.
  if (!UNIT_TYPES[u.type].trade && !UNIT_TYPES[u.type].missionary) return false;
  const owner = state.tileOwner[tile];
  return owner >= 0 && owner !== u.owner && !relation(state, u.owner, owner).war && !state.players[owner].barbarian;
}

function costFor(state: GameState, u: Unit, occ: Int16Array) {
  const p = state.players[u.owner];
  return unitCost({
    map: state.map,
    type: u.type,
    isKnown: (i) => p.explored[i] === 1,
    isBlocked: (i) =>
      (occ[i] >= 0 && occ[i] !== u.owner && p.visible[i] === 1) ||
      (p.explored[i] === 1 && !mayEnterTerritory(state, u.owner, state.tileOwner[i]) && !traderMayEnter(state, u, i)),
    ownCities: ownCityTiles(state, u.owner),
    transports: new Set(transportsOf(state, u.owner).keys()),
    roadCost: roadCostFor(state, u.owner),
    navigation: p.techs[TechId.Navigation] === 1,
  });
}

/** Can the unit actually enter the tile (true terrain, all foreign units)? */
function canEnter(state: GameState, u: Unit, tile: number, occ: Int16Array): boolean {
  const m = state.map;
  if (occ[tile] >= 0 && occ[tile] !== u.owner) return false;
  if (!mayEnterTerritory(state, u.owner, state.tileOwner[tile]) && !traderMayEnter(state, u, tile)) return false;
  if (UNIT_TYPES[u.type].naval) {
    return sailable(m, u.type, tile, ownCityTiles(state, u.owner), state.players[u.owner].techs[TechId.Navigation] === 1);
  }
  if (isWater(m.terrain[tile])) return transportsOf(state, u.owner).has(tile);
  return Number.isFinite(tileMoveCost(m.terrain[tile], m.relief[tile], m.feature[tile]));
}

function planPath(state: GameState, u: Unit, target: number, occ: Int16Array): number[] | null {
  const res = findPath({
    map: state.map,
    from: u.tile,
    to: target,
    maxMoves: unitMaxMoves(u.type, u.awards),
    movesLeft: u.moves,
    cost: costFor(state, u, occ),
  });
  return res ? res.tiles : null;
}

/** Path for a unit to the target (for the AI: check reachability without moving). */
export function pathFor(state: GameState, u: Unit, target: number): number[] | null {
  return planPath(state, u, target, occupancy(state));
}

/** Follows the stored path as far as possible; replans if obstacles appear on the way. */
/** stopAfterStep: asked after every step; true aborts the move (the path is kept). */
function continueMove(state: GameState, u: Unit, events: TurnEvent[], stopAfterStep?: () => boolean): MoveEvent | null {
  const steps = [u.tile];
  const occ = occupancy(state);
  let replans = 0;
  while (u.moves > 0 && u.path && u.path.length) {
    const next = u.path[0];
    if (!canEnter(state, u, next, occ)) {
      const target = u.path[u.path.length - 1];
      u.path = replans++ < 3 && next !== target ? planPath(state, u, target, occ) : null;
      if (!u.path) break;
      continue;
    }
    const naval = UNIT_TYPES[u.type].naval === true;
    const toWater = isWater(state.map.terrain[next]);
    const cost = naval || toWater ? MOVE_SCALE : stepCost(state.map, u.tile, next, roadCostFor(state, u.owner));
    const ship = !naval && toWater ? transportsOf(state, u.owner).get(next) : undefined;
    occ[u.tile] = state.units.some((o) => o !== u && o.tile === u.tile) || cityAt(state, u.tile) ? u.owner : -1;
    u.tile = next;
    u.acted = true;
    occ[next] = u.owner;
    if (!naval && !ship && state.tileOwner[next] >= 0 && state.tileOwner[next] !== u.owner) addDeed(u, AwardId.ForcedMarch);
    u.moves = Math.max(0, u.moves - cost);
    if (naval) {
      for (const c of cargoOf(state, u)) c.tile = next;
    } else if (ship) {
      u.carriedBy = ship.id; // go aboard
    } else if (u.carriedBy) {
      u.carriedBy = null; // landing ends the move
      u.moves = 0;
    }
    u.path.shift();
    steps.push(next);
    // An abandoned camp (guard fell e.g. to ranged fire) is destroyed when entered.
    if (!naval && !u.carriedBy && UNIT_TYPES[u.type].strength > 0) razeCamp(state, u.owner, next, events);
    const village = !naval && !u.carriedBy ? enterVillage(state, u, next, events) : null;
    refreshVision(state, u.owner);
    if (village) {
      // Angry warriors block their tiles; the unit stops so the player can react.
      for (const t of village.spawned) occ[t] = state.barbarian;
      if (village.outcome === 'hostile') break;
    }
    if (stopAfterStep?.()) break;
  }
  if (!u.path || u.path.length === 0) {
    u.path = null;
    if (u.orders === Orders.Goto) u.orders = Orders.None;
  }
  return steps.length > 1 ? { unit: u.id, owner: u.owner, steps } : null;
}

/** How many edge tiles are checked as targets per move (the nearest reachable wins). */
const EXPLORE_CANDIDATES = 16;
/** Explorers head for known tribal villages up to this distance. */
const EXPLORE_VILLAGE_RANGE = 8;
/** Minimum distance of the target to targets of other own explorers so they don't move in a pack. */
const EXPLORE_SPREAD = 4;
/** Explorers stop when a visible enemy is at most this far away. */
export const EXPLORE_DANGER_RADIUS = 2;

/**
 * What an explorer may aim at and walk through: land units only land (no water), ships only sailable water;
 * hostile territory (war enemies) and closed foreign borders are left out.
 */
function exploreRules(state: GameState, u: Unit): { passable: (t: number) => boolean; target: (t: number) => boolean } {
  const m = state.map;
  const naval = UNIT_TYPES[u.type].naval === true;
  const ownCities = ownCityTiles(state, u.owner);
  const navigation = state.players[u.owner].techs[TechId.Navigation] === 1;
  const terrainOk = naval
    ? (t: number) => isWater(m.terrain[t]) && sailable(m, u.type, t, ownCities, navigation)
    : (t: number) => !isWater(m.terrain[t]) && Number.isFinite(tileMoveCost(m.terrain[t], m.relief[t], m.feature[t]));
  const territoryOk = (t: number) => {
    const owner = state.tileOwner[t];
    if (owner < 0 || owner === u.owner) return true;
    if (state.players[owner]?.barbarian) return false;
    const r = relation(state, u.owner, owner);
    return !r.war && r.openBorders;
  };
  const ok = (t: number) => terrainOk(t) && territoryOk(t);
  return { passable: ok, target: ok };
}

/** Does the explorer's current target still border an unknown it may aim at? */
function exploreTargetOpen(state: GameState, u: Unit, tile: number): boolean {
  if (state.villages.includes(tile)) return true;
  return hasUnexplored(state.map, state.players[u.owner].explored, tile, exploreRules(state, u).target);
}

function exploreTargetPath(state: GameState, u: Unit, occ: Int16Array): number[] | null {
  const m = state.map;
  const naval = UNIT_TYPES[u.type].naval === true;
  const { passable, target } = exploreRules(state, u);
  // Proximity by move cost (forest, hills, roads), not by tile count.
  const roadCost = roadCostFor(state, u.owner);
  const cost = naval ? () => MOVE_SCALE : (a: number, b: number) => stepCost(m, a, b, roadCost);
  // A known tribal village nearby is worth a detour (land units only).
  if (!naval) {
    const villages = knownVillages(state, u.owner)
      .filter((t) => target(t) && tileDistance(m, u.tile, t) <= EXPLORE_VILLAGE_RANGE)
      .sort((a, b) => tileDistance(m, u.tile, a) - tileDistance(m, u.tile, b));
    for (const t of villages) {
      const path = planPath(state, u, t, occ);
      if (path) return path;
    }
  }
  const candidates = frontierTiles(m, state.players[u.owner].explored, u.tile, passable, EXPLORE_CANDIDATES, cost, target);
  // Avoid the targets of other own explorers (same kind: land/sea); go there only if there is no alternative.
  const taken: number[] = [];
  for (const o of state.units) {
    if (o === u || o.owner !== u.owner || o.orders !== Orders.Explore || !o.path?.length) continue;
    if ((UNIT_TYPES[o.type].naval === true) !== naval) continue;
    taken.push(o.path[o.path.length - 1]);
  }
  const crowded = (t: number) => taken.some((x) => tileDistance(m, t, x) < EXPLORE_SPREAD);
  let fallback: number[] | null = null;
  for (const t of candidates) {
    const isCrowded = crowded(t);
    if (isCrowded && fallback) continue;
    const path = planPath(state, u, t, occ);
    if (!path) continue;
    if (!isCrowded) return path;
    fallback = path;
  }
  return fallback;
}

/** Foreign units in the unit's own field of view (not that of the whole civilization). */
/** Enemy units (war enemies, raiders) within the unit's sight. */
function hostileInSight(state: GameState, u: Unit): Unit[] {
  return foreignInSight(state, u).filter((o) => state.players[o.owner].barbarian || relation(state, u.owner, o.owner).war);
}

/**
 * Check sentries (at the end of the turn, after the others' moves): if an enemy has newly come into sight,
 * the unit wakes up and reports. Enemies already visible at the last check don't wake it again.
 */
function checkSentries(state: GameState, events: TurnEvent[]): void {
  for (const u of state.units) {
    if (u.orders !== Orders.Sentry) continue;
    const inSight = hostileInSight(state, u);
    const known = new Set(u.exploreSeen ?? []);
    u.exploreSeen = inSight.map((o) => o.id);
    const fresh = inSight.find((o) => !known.has(o.id));
    if (!fresh) continue;
    u.orders = Orders.None;
    u.exploreSeen = undefined;
    events.push({ player: u.owner, msg: msg('event.sentry', { unit: { unit: u.type }, enemy: { unit: fresh.type }, owner: { player: fresh.owner } }), tile: u.tile });
  }
}

function foreignInSight(state: GameState, u: Unit): Unit[] {
  const sight = new Uint8Array(state.map.width * state.map.height);
  markVisible(state.map, u.tile, UNIT_TYPES[u.type].sight, sight);
  return state.units.filter((o) => o.owner !== u.owner && sight[o.tile] === 1);
}

/**
 * Reason to stop exploring, or null. Stops when a foreign unit newly enters the field of view,
 * and – with sightAndDanger – also when an enemy (war or raiders) is at most EXPLORE_DANGER_RADIUS away.
 * Remembers the units seen (record = only remember, never stop).
 */
function exploreAlert(state: GameState, u: Unit, mode: 'record' | 'sight' | 'sightAndDanger'): Msg | null {
  const inSight = foreignInSight(state, u);
  const known = new Set(u.exploreSeen ?? []);
  u.exploreSeen = inSight.map((o) => o.id);
  if (mode === 'record') return null;
  const fresh = inSight.find((o) => !known.has(o.id));
  if (fresh) return msg('blocker.exploreUnitInSight', { unit: { unit: fresh.type }, owner: { player: fresh.owner } });
  if (mode === 'sight') return null;
  const danger = inSight.find((o) => tileDistance(state.map, u.tile, o.tile) <= EXPLORE_DANGER_RADIUS &&
    (state.players[o.owner].barbarian || relation(state, u.owner, o.owner).war));
  return danger ? msg('blocker.exploreEnemyNear', { owner: { player: danger.owner } }) : null;
}

/**
 * Continue exploring: move to the next reachable edge tile, pick a new one on arrival.
 * Ends (order cancelled, message) as soon as exploreAlert triggers (checked after every step),
 * when aboard, or when there is nothing left to explore.
 * initial = when issued: the player knowingly accepts units already visible and nearby enemies;
 * newly appearing units still stop the unit.
 */
function continueExplore(state: GameState, u: Unit, events: TurnEvent[], initial: boolean): MoveEvent | null {
  const steps = [u.tile];
  const mode = initial ? 'sight' : 'sightAndDanger';
  let alert = exploreAlert(state, u, initial ? 'record' : mode);
  let done: Msg | null = null;
  // Several legs per turn: after every revealed target, replan.
  for (let leg = 0; leg < 12 && !alert && u.moves > 0 && u.orders === Orders.Explore; leg++) {
    if (u.carriedBy) {
      done = msg('blocker.exploreAboard');
      break;
    }
    if (!u.path?.length) {
      u.path = exploreTargetPath(state, u, occupancy(state));
      if (!u.path) {
        done = msg('blocker.exploreDone');
        break;
      }
    }
    // Check after every step: if the unknown at the target has been revealed in the meantime, look for the nearest next one.
    let stale = false;
    const ev = continueMove(state, u, events, () => {
      alert = exploreAlert(state, u, mode);
      if (alert !== null) return true;
      const target = u.path?.length ? u.path[u.path.length - 1] : -1;
      stale = target >= 0 && !exploreTargetOpen(state, u, target);
      return stale;
    });
    if (stale) u.path = null;
    if (!ev) break;
    steps.push(...ev.steps.slice(1));
  }
  const reason = alert ?? done;
  if (reason) {
    u.orders = Orders.None;
    u.path = null;
    u.exploreSeen = undefined;
    events.push({ player: u.owner, msg: msg('event.unitStopped', { unit: { unit: u.type }, reason: { msg: reason } }), tile: u.tile });
  }
  return steps.length > 1 ? { unit: u.id, owner: u.owner, steps } : null;
}

/**
 * Automated worker (human): choose a job (autoWork.ts), walk there, start working.
 * Stops (automation off, message) when a war enemy or raiders are near. Without worthwhile work
 * it waits this turn (stays automated and needs no order).
 */
function continueAutoWork(state: GameState, u: Unit, events: TurnEvent[]): MoveEvent | null {
  const stop = (reason: Msg) => {
    u.auto = false;
    u.aiTarget = undefined;
    u.orders = Orders.None;
    u.path = null;
    events.push({ player: u.owner, msg: msg('event.unitStopped', { unit: { unit: u.type }, reason: { msg: reason } }), tile: u.tile });
  };
  // Vision of the whole civilization (workers themselves only see 1 tile).
  const visible = state.players[u.owner].visible;
  const danger = state.units.find((o) => o.owner !== u.owner && visible[o.tile] && UNIT_TYPES[o.type].strength > 0 &&
    tileDistance(state.map, u.tile, o.tile) <= EXPLORE_DANGER_RADIUS &&
    (state.players[o.owner].barbarian || relation(state, u.owner, o.owner).war));
  if (danger) {
    stop(msg('blocker.autoWorkEnemyNear', { owner: { player: danger.owner } }));
    return null;
  }
  const roads = desiredRoads(state, u.owner);
  // Don't keep replanning on the way: stay with the current target as long as there is something worthwhile to do.
  const kept = u.aiTarget !== undefined ? chooseWorkerTask(state, u, roads, claimedWorkTiles(state, u), u.aiTarget) : null;
  const task = kept ?? chooseWorkerTask(state, u, roads);
  if (!task) {
    u.aiTarget = undefined;
    u.path = null;
    u.orders = Orders.Skip;
    return null;
  }
  const steps = [u.tile];
  if (u.tile !== task.tile) {
    u.aiTarget = task.tile;
    u.path = planPath(state, u, task.tile, occupancy(state));
    if (!u.path) {
      u.aiTarget = undefined;
      u.orders = Orders.Skip;
      return null;
    }
    u.orders = Orders.Goto;
    const ev = continueMove(state, u, events);
    if (ev) steps.push(...ev.steps.slice(1));
  }
  if (u.tile === task.tile && u.moves > 0) {
    u.aiTarget = undefined;
    u.orders = Orders.Work;
    u.job = task.job;
    u.path = null;
    u.moves = 0;
  } else if (u.tile === task.tile) {
    u.orders = Orders.Skip; // arrived, work starts next turn
  } else if (u.orders !== Orders.Goto) {
    u.orders = Orders.Skip;
  }
  return steps.length > 1 ? { unit: u.id, owner: u.owner, steps } : null;
}

export interface CommandResult {
  moves: MoveEvent[];
  /** Newly founded city (for the UI: open the city view). */
  foundedCity?: number;
  combats?: CombatEvent[];
  events?: TurnEvent[];
  /** Response to an offer. */
  reply?: { accepted: boolean; reason: Msg };
}

function ownCity(state: GameState, player: number, id: number): City {
  const c = state.cities.find((x) => x.id === id);
  if (!c || c.owner !== player) throw new CommandError(msg('error.cityNotFound'));
  return c;
}

export function applyCommand(state: GameState, player: number, cmd: Command): CommandResult {
  switch (cmd.type) {
    case 'build': {
      const c = ownCity(state, player, cmd.city);
      if (!availableItems(state, c).some((i) => sameItem(i, cmd.item))) {
        throw new CommandError(msg('error.cannotBuildHere'));
      }
      if (!cmd.append && c.bought === state.turn && c.queue.length) throw new CommandError(msg('blocker.buyDone'));
      if (cmd.append) c.queue.push(cmd.item);
      else if (c.queue.length) c.queue[0] = cmd.item;
      else c.queue.push(cmd.item);
      normalizeQueue(c);
      return { moves: [] };
    }
    case 'unqueue': {
      const c = ownCity(state, player, cmd.city);
      if (cmd.index === 0 && c.bought === state.turn) throw new CommandError(msg('blocker.buyDone'));
      c.queue.splice(cmd.index, 1);
      return { moves: [] };
    }
    case 'buy': {
      const c = ownCity(state, player, cmd.city);
      const blocker = buyBlocker(state, c);
      if (blocker) throw new CommandError(blocker);
      const price = buy(state, c);
      const item = c.queue[0];
      return {
        moves: [],
        events: [{
          player, tile: c.tile, city: c.id,
          msg: item.kind === 'unit'
            ? msg('event.boughtUnit', { city: c.name, unit: { unit: item.id }, gold: price })
            : msg('event.boughtBuilding', { city: c.name, building: { building: item.id }, gold: price }),
        }],
      };
    }
    case 'toggleTile': {
      const c = ownCity(state, player, cmd.city);
      if (!workableTiles(state, c).includes(cmd.tile)) throw new CommandError(msg('error.tileNotCity'));
      if (c.locked.includes(cmd.tile)) {
        // Unlocking a locked tile → the citizen becomes free (specialist), the automation doesn't reassign them there.
        c.locked = c.locked.filter((t) => t !== cmd.tile);
        c.worked = c.worked.filter((t) => t !== cmd.tile);
      } else {
        if (c.locked.length >= c.size) c.locked.shift();
        c.locked.push(cmd.tile);
      }
      assignTiles(state, c);
      return { moves: [] };
    }
    case 'declareWar': {
      const r = relation(state, player, cmd.target);
      if (!r.met) throw new CommandError(msg('error.notMet'));
      if (r.war) throw new CommandError(msg('error.alreadyAtWar'));
      if (r.alliance) throw new CommandError(msg('error.cancelAllianceFirst'));
      const events: TurnEvent[] = [];
      declareWar(state, player, cmd.target, events);
      return { moves: [], events };
    }
    case 'propose': {
      const target = state.players[cmd.target];
      if (!target || target.barbarian || !relation(state, player, cmd.target).met) throw new CommandError(msg('error.unknownCounterpart'));
      // City-states only negotiate peace; they are won over with gifts and quests.
      const deal = asDeal(cmd.proposal);
      if (target.cityState && (!deal.peace || deal.give.length || deal.get.length || deal.openBorders || deal.alliance)) {
        throw new CommandError(msg('error.cityStateOnlyPeace'));
      }
      if (target.human) {
        const blocker = dealBlocker(state, player, cmd.target, deal);
        if (blocker) throw new CommandError(blocker);
        // Human to human: the offer waits for an answer (recipient's diplomacy overview).
        state.diplomacy.pending.push({ id: state.diplomacy.nextProposalId++, from: player, to: cmd.target, proposal: cmd.proposal, turn: state.turn });
        return {
          moves: [],
          events: [
            { player, msg: msg('event.offerSent', { to: { player: cmd.target } }), tile: -1 },
            { player: cmd.target, msg: msg('event.offerReceived', { from: { player } }), tile: -1 },
          ],
        };
      }
      const events: TurnEvent[] = [];
      const verdict = proposeToAi(state, player, cmd.target, cmd.proposal, events);
      return { moves: [], events, reply: { accepted: verdict.accept, reason: verdict.reason } };
    }
    case 'foundReligion': {
      const blocker = foundBlocker(state, player);
      if (blocker) throw new CommandError(blocker);
      if (!TENETS.some((t) => t.key === cmd.tenet)) throw new CommandError(msg('error.unknownTenet'));
      const events: TurnEvent[] = [];
      foundReligion(state, player, cmd.tenet, events);
      return { moves: [], events };
    }
    case 'giftGold': {
      const target = state.players[cmd.target];
      if (!target?.cityState || !target.alive || !relation(state, player, cmd.target).met) throw new CommandError(msg('error.unknownCounterpart'));
      if (isCityState(state.players[player])) throw new CommandError(msg('error.unknownCounterpart'));
      if (relation(state, player, cmd.target).war) throw new CommandError(msg('error.atWar'));
      const amount = Math.floor(cmd.amount);
      if (!Number.isFinite(amount) || amount < MIN_GIFT) throw new CommandError(msg('error.giftTooSmall', { min: MIN_GIFT }));
      const have = state.players[player].gold;
      if (have < amount) throw new CommandError(msg('blocker.buyGold', { need: amount, have }));
      const events: TurnEvent[] = [];
      giftGold(state, player, cmd.target, amount, giftInfluence(amount, state.turn), events);
      return { moves: [], events };
    }
    case 'cancelAlliance': {
      if (!relation(state, player, cmd.target).alliance) throw new CommandError(msg('error.noAlliance'));
      const events: TurnEvent[] = [];
      cancelAlliance(state, player, cmd.target, events);
      refreshVision(state, player);
      return { moves: [], events };
    }
    case 'respond': {
      const idx = state.diplomacy.pending.findIndex((p) => p.id === cmd.proposal && p.to === player);
      if (idx < 0) throw new CommandError(msg('error.offerInvalid'));
      const prop = state.diplomacy.pending[idx];
      const original = asDeal(prop.proposal);
      const events: TurnEvent[] = [];
      if (cmd.accept) {
        // Conditions may have changed since the offer.
        const blocker = dealBlocker(state, prop.from, prop.to, original);
        if (blocker) throw new CommandError(original.alliance && relation(state, prop.from, prop.to).war ? msg('error.atWar') : msg('error.offerUnfulfillable'));
        state.diplomacy.pending.splice(idx, 1);
        execute(state, prop.from, prop.to, prop.proposal, events);
        if (original.alliance) for (const x of [prop.from, prop.to]) refreshVision(state, x);
        return { moves: [], events };
      }
      if (cmd.counter) {
        const counter = asDeal(cmd.counter);
        const blocker = dealBlocker(state, player, prop.from, counter);
        if (blocker) throw new CommandError(blocker);
        state.diplomacy.pending.splice(idx, 1);
        if (state.players[prop.from].human) {
          state.diplomacy.pending.push({ id: state.diplomacy.nextProposalId++, from: player, to: prop.from, proposal: counter, turn: state.turn, counter: true });
          events.push({ player, msg: msg('event.offerSent', { to: { player: prop.from } }), tile: -1 });
          events.push({ player: prop.from, msg: msg('event.counterOffer', { from: { player } }), tile: -1 });
          return { moves: [], events };
        }
        // The AI weighs the counter-proposal; if it fails, the original stands as refused (ultimatum: war).
        const verdict = proposeToAi(state, player, prop.from, counter, events);
        if (!verdict.accept) rejected(state, prop.from, player, original, events);
        return { moves: [], events, reply: { accepted: verdict.accept, reason: verdict.reason } };
      }
      state.diplomacy.pending.splice(idx, 1);
      events.push({ player: prop.from, msg: msg('event.offerRejected', { by: { player } }), tile: -1 });
      rejected(state, prop.from, player, original, events);
      return { moves: [], events };
    }
    case 'setDoctrine': {
      const d = DOCTRINES[cmd.doctrine];
      const p = state.players[player];
      if (!d) throw new CommandError(msg('error.unknownDoctrine'));
      if (d.tech !== null && !p.techs[d.tech]) throw new CommandError(msg('blocker.requiresTech', { tech: { tech: d.tech } }));
      const slot = (['gov', 'econ', 'society'] as const).indexOf(d.category);
      if (p.doctrines[slot] === cmd.doctrine) return { moves: [] };
      p.doctrines[slot] = cmd.doctrine;
      // Devout civilizations change without upheaval.
      const calm = playerTraits(p).noUpheaval;
      p.upheaval = calm ? 0 : 1;
      return { moves: [], events: [{ player, msg: msg('event.doctrine', { doctrine: { doctrine: cmd.doctrine }, upheaval: !calm }), tile: -1 }] };
    }
    case 'setRate': {
      state.players[player].rate = Math.max(0, Math.min(100, Math.round(cmd.rate / 10) * 10));
      return { moves: [] };
    }
    case 'research': {
      const p = state.players[player];
      if (!TECHS[cmd.tech]) throw new CommandError(msg('error.unknownTech'));
      if (p.techs[cmd.tech]) throw new CommandError(msg('error.alreadyResearched'));
      p.goal = cmd.tech;
      return { moves: [] };
    }
    default:
      return unitCommand(state, player, cmd);
  }
}

function unitCommand(state: GameState, player: number, cmd: Extract<Command, { unit: number }>): CommandResult {
  const u = findUnit(state, cmd.unit);
  if (!u || u.owner !== player) throw new CommandError(msg('error.unitNotFound'));
  // Any other order to the unit ends automation mode.
  if (cmd.type !== 'automate' && u.auto) {
    u.auto = false;
    u.aiTarget = undefined;
  }
  switch (cmd.type) {
    case 'found': {
      if (!UNIT_TYPES[u.type].canFound) throw new CommandError(msg('error.cannotFound'));
      const blocker = foundingBlocker(state, player, u.tile);
      if (blocker) throw new CommandError(blocker);
      state.units = state.units.filter((o) => o !== u);
      const c = foundCity(state, player, u.tile);
      for (const city of state.cities) assignTiles(state, city);
      for (const p of state.players) refreshVision(state, p.id);
      return { moves: [], foundedCity: c.id, events: [{ player, tile: c.tile, city: c.id, msg: msg('event.cityFounded', { city: c.name }) }] };
    }
    case 'upgrade': {
      const option = upgradeOption(state, u, playerContext(state, player));
      if (!option) throw new CommandError(msg('blocker.noUpgrade'));
      if (option.blocker) throw new CommandError(option.blocker);
      const events: TurnEvent[] = [];
      performUpgrade(state, u, option, events);
      return { moves: [], events };
    }
    case 'pillage': {
      const blocker = pillageBlocker(state, u);
      if (blocker) throw new CommandError(blocker);
      const events: TurnEvent[] = [];
      performPillage(state, u, events);
      return { moves: [], events };
    }
    case 'attack': {
      const events: TurnEvent[] = [];
      const combat = performAttack(state, u, cmd.target, events);
      return { moves: [], combats: [combat], events };
    }
    case 'airStrike': {
      const events: TurnEvent[] = [];
      const combats = airStrike(state, u, cmd.target, events);
      return { moves: [], combats, events };
    }
    case 'rebase': {
      const from = u.tile;
      rebase(state, u, cmd.target);
      return { moves: [{ unit: u.id, owner: u.owner, steps: [from, cmd.target] }] };
    }
    case 'award': {
      if (u.picks <= 0) throw new CommandError(msg('error.noAwardYet'));
      if (!awardChoices(u).includes(cmd.award)) throw new CommandError(msg('error.awardNotEarned'));
      u.awards.push(cmd.award);
      u.picks--;
      u.moves += (AWARDS[cmd.award].moves ?? 0) * MOVE_SCALE;
      return { moves: [] };
    }
    case 'work': {
      if (!UNIT_TYPES[u.type].canWork) throw new CommandError(msg('error.workersOnly'));
      if (!jobsFor(u.type).includes(cmd.job)) throw new CommandError(msg(UNIT_TYPES[u.type].naval ? 'blocker.waterOnly' : 'blocker.landOnly'));
      const blocker = jobBlocker(state.map, state.tileOwner, player, u.tile, cmd.job, knowsFn(state, player));
      if (blocker) throw new CommandError(blocker);
      u.orders = Orders.Work;
      u.job = cmd.job;
      u.path = null;
      u.moves = 0;
      return { moves: [] };
    }
    case 'move': {
      if (cmd.target === u.tile) return { moves: [] };
      if (UNIT_TYPES[u.type].air) throw new CommandError(msg('error.aircraftMove'));
      u.job = null;
      if (u.moves <= 0) throw new CommandError(msg('blocker.noMoves'));
      const path = planPath(state, u, cmd.target, occupancy(state));
      if (!path) throw new CommandError(msg('error.unreachable'));
      u.path = path;
      u.orders = Orders.Goto;
      const events: TurnEvent[] = [];
      const ev = continueMove(state, u, events);
      return { moves: ev ? [ev] : [], events };
    }
    case 'fortify':
      u.orders = Orders.Fortify;
      u.path = null;
      u.job = null;
      return { moves: [] };
    case 'skip':
      u.orders = Orders.Skip;
      return { moves: [] };
    case 'sentry':
      if (UNIT_TYPES[u.type].air) throw new CommandError(msg('error.aircraftSentry'));
      u.orders = Orders.Sentry;
      u.path = null;
      u.job = null;
      u.auto = false;
      // Enemies already in sight don't wake it – only newly appearing ones.
      u.exploreSeen = hostileInSight(state, u).map((o) => o.id);
      return { moves: [] };
    case 'explore': {
      if (UNIT_TYPES[u.type].air) throw new CommandError(msg('error.aircraftExplore'));
      if (u.carriedBy) throw new CommandError(msg('error.goAshore'));
      if (!exploreTargetPath(state, u, occupancy(state))) throw new CommandError(msg('error.nothingToExplore'));
      u.orders = Orders.Explore;
      u.path = null;
      u.job = null;
      const events: TurnEvent[] = [];
      const ev = continueExplore(state, u, events, true);
      return { moves: ev ? [ev] : [], events };
    }
    case 'automate': {
      if (!UNIT_TYPES[u.type].canWork) throw new CommandError(msg('error.workersOnlyAuto'));
      if (u.carriedBy) throw new CommandError(msg('error.goAshore'));
      u.auto = true;
      u.aiTarget = undefined;
      u.path = null;
      u.job = null;
      u.orders = Orders.None;
      const events: TurnEvent[] = [];
      const ev = continueAutoWork(state, u, events);
      return { moves: ev ? [ev] : [], events };
    }
    case 'wake':
      u.orders = Orders.None;
      u.path = null;
      u.job = null;
      u.exploreSeen = undefined;
      return { moves: [] };
    case 'disband': {
      // With a ship at sea the cargo goes down too.
      const lost = isWater(state.map.terrain[u.tile]) ? cargoOf(state, u) : [];
      for (const c of cargoOf(state, u)) c.carriedBy = null;
      state.units = state.units.filter((o) => o !== u && !lost.includes(o));
      refreshVision(state, player);
      return { moves: [] };
    }
    case 'spreadReligion': {
      if (!UNIT_TYPES[u.type].missionary) throw new CommandError(msg('error.missionariesOnly'));
      const religion = stateReligion(state, player);
      if (religion === undefined) throw new CommandError(msg('error.noStateReligion'));
      // In an own city or next to a foreign one (foreign cities may not be entered).
      const target = cityAt(state, u.tile) ??
        state.cities.filter((c) => tileDistance(state.map, c.tile, u.tile) === 1 && c.owner !== player && !relation(state, player, c.owner).war)[0];
      if (!target) throw new CommandError(msg('error.missionaryPlace'));
      if (target.religion === religion) throw new CommandError(msg('error.alreadyFollows', { city: target.name }));
      if (state.religions.some((r) => r.holyCity === target.id)) throw new CommandError(msg('error.holyCity'));
      const events: TurnEvent[] = [];
      missionize(state, target, religion, events);
      if (target.owner !== player) events.push({ player, msg: msg('event.convertedByMissionary', { city: target.name }), tile: target.tile });
      state.units = state.units.filter((o) => o !== u);
      return { moves: [], events };
    }
    case 'establishRoute': {
      if (!UNIT_TYPES[u.type].trade) throw new CommandError(msg('error.merchantsOnly'));
      // Target city: the city the merchant stands in, otherwise an adjacent one (it may not enter foreign cities).
      const target = cityAt(state, u.tile) ??
        state.cities.filter((c) => tileDistance(state.map, c.tile, u.tile) === 1 && (c.owner === player || !relation(state, player, c.owner).war))
          .sort((a, b) => Number(b.owner !== player) - Number(a.owner !== player))[0];
      if (!target) throw new CommandError(msg('error.merchantPlace'));
      const home = state.cities
        .filter((c) => c.owner === player && c.id !== target.id)
        .sort((a, b) => tileDistance(state.map, a.tile, target.tile) - tileDistance(state.map, b.tile, target.tile))[0];
      if (!home) throw new CommandError(msg('error.noHomeCity'));
      if (tileDistance(state.map, home.tile, target.tile) < ROUTE_MIN_DISTANCE) {
        throw new CommandError(msg('error.routeTooClose', { city: home.name, min: ROUTE_MIN_DISTANCE }));
      }
      if (state.routes.filter((r) => r.from === home.id).length >= ROUTES_PER_CITY) throw new CommandError(msg('error.routesFull', { city: home.name, max: ROUTES_PER_CITY }));
      if (state.routes.some((r) => r.from === home.id && r.to === target.id)) throw new CommandError(msg('error.routeExists'));
      state.routes.push({ from: home.id, to: target.id });
      state.units = state.units.filter((o) => o !== u);
      const events: TurnEvent[] = [{ player, msg: msg('event.routeEstablished', { from: home.name, to: target.name }), tile: target.tile }];
      onRouteEstablished(state, player, target, events);
      return { moves: [], events };
    }
    case 'load': {
      const cap = UNIT_TYPES[u.type].cargo ?? 0;
      if (!cap) throw new CommandError(msg('error.cannotCarry'));
      const free = cap - cargoOf(state, u).length;
      const waiting = state.units.filter((x) => x.owner === player && x.tile === u.tile && !UNIT_TYPES[x.type].naval && !UNIT_TYPES[x.type].air && !x.carriedBy);
      if (!waiting.length) throw new CommandError(msg('error.nothingToLoad'));
      for (const x of waiting.slice(0, free)) {
        x.carriedBy = u.id;
        x.orders = Orders.Fortify; // sleeps aboard until moved
        x.path = null;
      }
      return { moves: [] };
    }
  }
}

/**
 * End of the human's turn: opponents move (AI follows in M6), a new turn begins,
 * movement is refilled, ongoing move orders are continued.
 */
export function endTurn(state: GameState): { moves: MoveEvent[]; events: TurnEvent[]; combats: CombatEvent[] } {
  const turnEvents: TurnEvent[] = [];
  const combats: CombatEvent[] = [];
  const events: MoveEvent[] = [];
  aiTurn(state, { events: turnEvents, combats, moves: events });
  cityStatesTurn(state, { events: turnEvents, combats, moves: events });
  aiDiplomacy(state, turnEvents);
  processJobs(state, turnEvents);
  processEconomy(state, turnEvents);
  barbarianTurn(state, turnEvents, combats, events);
  randomEvents(state, turnEvents);
  environmentTurn(state, turnEvents);
  // Events and environment change city sizes and tile yields → redistribute citizens.
  for (const c of state.cities) assignTiles(state, c);
  religionTurn(state, turnEvents);
  for (const p of state.players) if (p.upheaval > 0) p.upheaval--;
  // Routes to lost or destroyed cities lapse; routes between war enemies (also after conquest) are destroyed.
  state.routes = state.routes.filter((r) => {
    const from = state.cities.find((c) => c.id === r.from);
    return from && state.cities.some((c) => c.id === r.to);
  });
  cutWarRoutes(state, turnEvents);
  state.turn++;
  healUnits(state);
  for (const u of state.units) {
    // Working units spend their movement on the job.
    u.moves = u.orders === Orders.Work ? 0 : unitMaxMoves(u.type, u.awards);
    if (u.orders === Orders.Skip) u.orders = Orders.None;
  }
  for (const u of state.units) {
    if (u.auto && u.orders !== Orders.Work) {
      const ev = continueAutoWork(state, u, turnEvents);
      if (ev) events.push(ev);
    } else if (u.orders === Orders.Goto && u.path) {
      const ev = continueMove(state, u, turnEvents);
      if (ev) events.push(ev);
    } else if (u.orders === Orders.Explore) {
      const ev = continueExplore(state, u, turnEvents, false);
      if (ev) events.push(ev);
    }
  }
  // Civilizations whose last settler fell on the way are also eliminated (not only on conquest).
  checkEliminations(state, turnEvents);
  for (const p of state.players) refreshVision(state, p.id);
  checkSentries(state, turnEvents);
  updateContacts(state, turnEvents);
  const won = checkVictory(state);
  if (won) {
    const w = state.players[won.player];
    for (const p of state.players) turnEvents.push({ player: p.id, msg: msg('event.won', { winner: { player: w.id } }), tile: -1 });
  }
  return { moves: events, events: turnEvents, combats };
}

/** Progress of worker jobs; finished jobs change the map. */
function processJobs(state: GameState, events: TurnEvent[]): void {
  const done = new Set<string>();
  for (const u of state.units) {
    if (u.orders !== Orders.Work || !u.job) continue;
    const key = `${u.tile}:${u.job}`;
    // Terrain may have changed (e.g. cleared) – then cancel the job.
    if (jobBlocker(state.map, state.tileOwner, u.owner, u.tile, u.job, knowsFn(state, u.owner))) {
      u.orders = Orders.None;
      u.job = null;
      continue;
    }
    // With Ecology cleaning up is twice as fast; Terrace Builders and Agrarian civilizations work faster.
    const rate = (UNIT_TYPES[u.type].workRate ?? 1) * (1 + playerTraits(state.players[u.owner]).workPct / 100);
    state.jobs[key] = (state.jobs[key] ?? 0) + (u.job === 'cleanup' && state.players[u.owner].techs[TechId.Ecology] ? 2 : 1) * rate;
    if (state.jobs[key] >= jobTurns(u.job) && !done.has(key)) {
      done.add(key);
      applyJob(state.map, u.tile, u.job);
      events.push({ player: u.owner, msg: msg('event.jobDone', { job: { job: u.job } }), tile: u.tile });
    }
  }
  if (!done.size) return;
  for (const key of done) delete state.jobs[key];
  for (const u of state.units) {
    if (u.orders === Orders.Work && u.job && done.has(`${u.tile}:${u.job}`)) {
      u.orders = Orders.None;
      u.job = null;
    }
  }
  // Yields have changed → redistribute citizens.
  for (const c of state.cities) assignTiles(state, c);
}

/** Upkeep: cities from the fourth on 1 gold each (Courthouse exempts), units above the free allowance 1 gold each. */
export function economy(state: GameState, player: number, income?: { research: number; gold: number }): Economy {
  const p = state.players[player];
  const cities = state.cities.filter((c) => c.owner === player);
  const units = state.units.filter((u) => u.owner === player).length;
  let research = 0;
  let goldIncome = 0;
  let trade = 0;
  if (income) {
    research = income.research;
    goldIncome = income.gold;
  } else {
    const ctx = playerContext(state, player);
    for (const c of cities) {
      const r = cityReport(state, c, ctx);
      research += r.research;
      goldIncome += r.gold;
      trade += r.yields.trade;
    }
  }
  const doctrineFree = p.doctrines.reduce((s, d) => s + (DOCTRINES[d].effects.freeUnits ?? 0), 0);
  const freeUnits = 3 + 2 * cities.length + (p.techs[TechId.Feudalism] ? cities.length : 0) + doctrineFree * cities.length;
  const paying = cities.filter((c) => !c.buildings.some((b) => BUILDINGS[b].noUpkeep)).length;
  const cityUpkeep = Math.max(0, paying - 3);
  const unitUpkeep = Math.max(0, units - freeUnits);
  return { trade, research, goldIncome, cityUpkeep, unitUpkeep, freeUnits, net: goldIncome - cityUpkeep - unitUpkeep };
}

/** Currently researched technology (next step towards the goal), -1 = none. */
export function currentResearch(state: GameState, player: number): number {
  const p = state.players[player];
  return p.goal >= 0 ? nextStepTowards(p.techs, p.goal) : -1;
}

/** Settle accounts for all players' cities, raise new units, book research and gold. */
function processEconomy(state: GameState, events: TurnEvent[]): void {
  let radiusChanged = false;
  const income = new Map<number, { research: number; gold: number }>();
  const contexts = new Map(state.players.map((p) => [p.id, playerContext(state, p.id)]));
  for (const c of [...state.cities].sort((a, b) => a.id - b.id)) {
    const res = processCity(state, c, events, contexts.get(c.owner)!);
    const inc = income.get(c.owner) ?? { research: 0, gold: 0 };
    inc.research += res.research;
    inc.gold += res.gold;
    income.set(c.owner, inc);
    // Barracks: new combat units start one rank higher (Veteran).
    const doctrineXp = state.players[c.owner].doctrines.reduce((s, d) => s + (DOCTRINES[d].effects.xp ?? 0), 0);
    const barracks = c.buildings.includes(BuildingId.Barracks) ? 1 : 0;
    // Martial civilizations (land units) or seafarers (ships): raised battle-hardened.
    const fx = playerTraits(state.players[c.owner]);
    for (const type of res.newUnits) {
      const t = UNIT_TYPES[type];
      if (t.strength <= 0) {
        addUnit(state, c.owner, type, c.tile);
        continue;
      }
      const veteran = !t.air && (t.naval ? fx.veteranNaval : fx.veteranLand);
      addUnit(state, c.owner, type, c.tile, xpForLevel(barracks + (veteran ? 1 : 0) + (t.startRank ?? 0)) + doctrineXp);
    }
    radiusChanged ||= res.radiusChanged;
    if (res.wonder !== undefined) {
      // World wonder: remove the order from all other cities.
      for (const other of state.cities) {
        if (other === c) continue;
        const before = other.queue.length;
        other.queue = other.queue.filter((q) => !(q.kind === 'building' && q.id === res.wonder));
        if (other.queue.length !== before) {
          events.push({ player: other.owner, msg: msg('event.wonderElsewhere', { city: other.name, building: { building: res.wonder } }), tile: other.tile, city: other.id });
        }
      }
    }
  }
  if (radiusChanged) {
    recomputeOwnership(state);
    for (const c of state.cities) assignTiles(state, c);
  }
  for (const p of state.players) {
    const e = economy(state, p.id, income.get(p.id) ?? { research: 0, gold: 0 });
    let research = e.research;
    p.gold += e.net;
    if (p.gold < 0) {
      // The deficit is covered by this turn's research.
      const cover = Math.min(-p.gold, research);
      research -= cover;
      p.gold += cover;
      if (p.gold < 0) {
        p.gold = 0;
        events.push({ player: p.id, msg: msg('event.treasuryEmpty'), tile: -1 });
      }
    }
    p.research += research;
    advanceResearch(state, p.id, events);
  }
}

/** Turn progress into technologies (several per turn if enough has been saved up). */
function advanceResearch(state: GameState, player: number, events: TurnEvent[]): void {
  const p = state.players[player];
  for (let guard = 0; guard < 10; guard++) {
    const tech = currentResearch(state, player);
    if (tech < 0 || !canResearch(p.techs, tech) || p.research < techCost(tech)) break;
    p.research -= techCost(tech);
    p.techs[tech] = 1;
    events.push({ player, msg: msg('event.researched', { tech: { tech } }), tile: -1 });
    if (p.goal === tech) {
      p.goal = -1;
      events.push({ player, msg: msg('event.goalReached'), tile: -1 });
    }
  }
  if (p.goal < 0 && state.cities.some((c) => c.owner === player) && TECHS.some((_, id) => canResearch(p.techs, id))) {
    if (!events.some((e) => e.player === player && e.msg.key === 'event.goalReached')) {
      events.push({ player, msg: msg('event.noResearch'), tile: -1 });
    }
  }
}

/** Own units that still need an order. */
export function readyUnits(state: GameState, player: number): Unit[] {
  return state.units.filter((u) => u.owner === player && u.moves > 0 && u.orders === Orders.None);
}
