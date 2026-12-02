import { foundBlocker, foundReligion, missionize, type Religion, religionTurn, stateReligion, TENETS, type TenetKey } from './religion';
import { createMemory, type PlayerMemory, rememberTiles } from './memory';
import { environmentTurn } from './environment';
import { frontierTiles, hasUnexplored } from './explore';
import { airStrike, rebase } from './air';
import {
  assignTiles, availableItems, type BuildItem, type City, cityAt, cityReport, foundCity, foundingBlocker, knowsFn,
  playerContext, processCity, recomputeOwnership, sameItem, type TurnEvent, workableTiles,
} from './city';
import { tilesAround } from './hex';
import type { GameMap } from './map';
import type { GeneratedWorld, MapGenOptions } from './mapgen';
import { findPath, roadStepCost, stepCost } from './path';
import { Rng } from './rng';
import { BUILDINGS, BuildingId } from './rules/buildings';
import { type JobKind, JOB_NAMES } from './rules/improvements';
import { canResearch, nextStepTowards, TECHS, TechId, techCost } from './rules/techs';
import { isWater, tileMoveCost } from './rules/terrain';
import { MOVE_SCALE, START_UNITS, UNIT_TYPES, unitMaxMoves } from './rules/units';
import { AWARDS, AwardId, xpForLevel } from './rules/veterancy';
import { addDeed, awardChoices, initVeterancy } from './veterancy';
import { markVisible } from './vision';
import { DEFAULT_DOCTRINES, DOCTRINES } from './rules/doctrines';
import { tileDistance } from './hex';
import { randomEvents } from './events';
import { assignColors, assignSlots, cleanName, peopleOf, type Persona, PERSONAS, personaFor, playerTraits, type SeatChoice, unitForPeople } from './rules/leaders';
import { applyJob, jobBlocker, jobTurns } from './work';
import { chooseWorkerTask, claimedWorkTiles, desiredRoads } from './autoWork';
import { sailable, unitCost } from './naval';
import { aiTurn } from './ai';
import {
  aiDiplomacy, alliesOf, canGive, cancelAlliance, createDiplomacy, cutWarRoutes, declareWar, refusedDemand, type Diplomacy, evaluate, execute, mayEnterTerritory, type Proposal, relation,
  updateContacts,
} from './diplomacy';
import { checkVictory, type Victory } from './victory';
import { barbarianTurn, type Camp } from './barbarians';
import { checkEliminations, type CombatEvent, healUnits, performAttack, razeCamp } from './war';

export const Orders = {
  None: 0,
  /** Befestigt (Kampfeinheiten) bzw. schlafend – bleibt bis zum Aufwecken. */
  Fortify: 1,
  /** Diese Runde nichts tun. */
  Skip: 2,
  /** Unterwegs zu einem Ziel (Restweg in path). */
  Goto: 3,
  /** Arbeiter bei der Arbeit (Auftrag in job). */
  Work: 4,
  /** Erkundet selbstständig, bis nichts mehr erreichbar ist oder Feinde auftauchen. */
  Explore: 5,
  /** Wache halten: wie befestigt, wacht aber auf, sobald ein neuer Gegner in Sicht kommt. */
  Sentry: 6,
} as const;

/** Verteidigt verschanzt (Befestigen oder Wache): +Verteidigung. */
export function isFortified(u: { orders: number }): boolean {
  return u.orders === Orders.Fortify || u.orders === Orders.Sentry;
}

export interface Unit {
  id: number;
  type: number;
  owner: number;
  tile: number;
  /** Verbleibende Bewegungspunkte (skaliert mit MOVE_SCALE). */
  moves: number;
  orders: number;
  path: number[] | null;
  /** Laufender Arbeiterauftrag. */
  job?: JobKind | null;
  /** Lebenspunkte 0–100. */
  hp: number;
  xp: number;
  /** Erreichte Stufe (0 = Rekrut; Rang = min(Stufe, 3), siehe rules/veterancy.ts). */
  level: number;
  /** Noch offene Wahlen einer Auszeichnung (je Stufenaufstieg eine). */
  picks: number;
  awards: number[];
  /** Taten-Zähler je Auszeichnung. */
  deeds: number[];
  /** Hat sich in dieser Runde bewegt oder gekämpft (keine Heilung). */
  acted: boolean;
  /** An Bord dieses Schiffes (Einheiten-ID). */
  carriedBy?: number | null;
  /** KI-Gedächtnis: Zielfeld bzw. Auftrag. */
  aiTarget?: number;
  /** Runde, in der diese Einheit zuletzt einen Luftangriff abgefangen hat (Jäger, Flugabwehr). */
  interceptedTurn?: number;
  /** Erkunden: fremde Einheiten, die diese Einheit schon im Blick hat (nur neue lassen sie anhalten). */
  exploreSeen?: number[];
  /** Arbeiter im Automatikmodus (Mensch): wählt selbst Felder und Aufträge; Ziel in aiTarget. */
  auto?: boolean;
}

export interface Player {
  id: number;
  name: string;
  human: boolean;
  alive: boolean;
  /** 1 = Feld wurde schon einmal gesehen. */
  explored: Uint8Array;
  /** 1 = Feld ist aktuell sichtbar (abgeleitet, wird nicht gespeichert). */
  visible: Uint8Array;
  gold: number;
  /** Forschungsfortschritt (für die aktuelle Technologie bzw. angespart, solange keine gewählt ist). */
  research: number;
  /** Anteil des Handels für Forschung in Prozent (Rest = Gold), Schritte zu 10. */
  rate: number;
  /** 1 = Technologie bekannt (Index = Tech-ID). */
  techs: Uint8Array;
  /** Forschungsziel (-1 = keins); erforscht wird jeweils der nächste Schritt dorthin. */
  goal: number;
  /** Neutrale Plünderer-Fraktion. */
  barbarian?: boolean;
  /** KI-Persönlichkeit (nur Computerspieler). */
  persona?: Persona;
  /** Aktive Leitbilder [Herrschaft, Wirtschaft, Gesellschaft]. */
  doctrines: number[];
  /** Verbleibende Runden Umbruch nach einem Leitbildwechsel. */
  upheaval: number;
  /** Angesammelter Glaube (Religion gründen). */
  faith?: number;
  /** Platz in PERSONAS: bestimmt Volk, Herrscher und Farbe (fehlt in älteren Spielständen → Farbe nach ID). */
  slot?: number;
  /** Farbe (Platz in der Spielerpalette); fehlt in älteren Spielständen → slot. */
  color?: number;
  /** Selbst gewählter Herrschername (nur Menschen). */
  leaderName?: string;
  /** Hatte schon einmal eine Stadt (danach scheidet das Volk ohne Städte aus, siehe checkEliminations). */
  foundedCity?: boolean;
  /** Zuletzt gesehener Stand im Nebel (nur Menschen, nur für die Sicht – siehe memory.ts). */
  memory?: PlayerMemory;
}

/** Wirtschaftsbilanz eines Spielers pro Runde. */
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
  turn: number;
  map: GameMap;
  options: MapGenOptions;
  starts: number[];
  players: Player[];
  units: Unit[];
  nextUnitId: number;
  cities: City[];
  nextCityId: number;
  /** Abgeleitet (recomputeOwnership): Besitzer bzw. Stadt je Feld, -1 = niemand. */
  tileOwner: Int16Array;
  tileCity: Int32Array;
  /** Fortschritt laufender Arbeiteraufträge: Schlüssel "feld:auftrag" → Runden. */
  jobs: Record<string, number>;
  /** Spieler-ID der Plünderer (letzter Eintrag in players). */
  barbarian: number;
  camps: Camp[];
  diplomacy: Diplomacy;
  /** Gewinner (sobald eine Siegbedingung erfüllt ist). */
  winner: Victory | null;
  /** Handelsrouten zwischen Städten. */
  routes: TradeRoute[];
  /** Gegründete Religionen. */
  religions: Religion[];
  rng: Rng;
}

export interface TradeRoute {
  from: number;
  to: number;
}

/** Mindestentfernung für eine Handelsroute; Höchstzahl je Heimatstadt. */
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
  | { type: 'toggleTile'; city: number; tile: number }
  | { type: 'setRate'; rate: number }
  | { type: 'work'; unit: number; job: JobKind }
  | { type: 'research'; tech: number }
  | { type: 'attack'; unit: number; target: number }
  | { type: 'award'; unit: number; award: number }
  | { type: 'load'; unit: number }
  | { type: 'declareWar'; target: number }
  | { type: 'propose'; target: number; proposal: Proposal }
  | { type: 'respond'; proposal: number; accept: boolean }
  | { type: 'cancelAlliance'; target: number }
  | { type: 'airStrike'; unit: number; target: number }
  | { type: 'spreadReligion'; unit: number }
  | { type: 'foundReligion'; tenet: TenetKey }
  | { type: 'rebase'; unit: number; target: number }
  | { type: 'setDoctrine'; doctrine: number }
  | { type: 'establishRoute'; unit: number };

export interface MoveEvent {
  unit: number;
  owner: number;
  /** Startfeld + betretene Felder. */
  steps: number[];
}

export class CommandError extends Error {}

export const HUMAN = 0;
/** Radius um das Startfeld, der zu Spielbeginn bekannt ist. */
export const START_KNOWN_RADIUS = 3;
export const DEFAULT_RATE = 60;
/** Sichtweite einer Stadt (zusätzlich ist das eigene Gebiet sichtbar). */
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
  // humans: 0 = reine KI-Partie (automatische Testpartien), sonst mindestens ein Mensch.
  const humans = options.humans === 0 ? 0 : Math.max(1, Math.min(world.starts.length, options.humans ?? 1));
  // Völker verteilen: Menschen können ihres wählen (online je Sitz: options.seats, sonst der erste: options.leader),
  // alle anderen bekommen eines nach Seed.
  const isHuman = world.starts.map((_, id) => id < humans);
  const seats: SeatChoice[] = options.seats ??
    [{ leader: options.leader, color: options.color, leaderName: options.leaderName, peopleName: options.peopleName }];
  const slots = humans === 0
    ? world.starts.map((_, id) => PERSONAS.indexOf(personaFor(options.seed, id)))
    : assignSlots(options.seed, isHuman, seats.map((x) => x.leader));
  const colors = assignColors(slots, humans > 0 ? seats.map((x) => x.color) : []);
  const players: Player[] = world.starts.map((_, id) => {
    const persona = PERSONAS[slots[id]];
    if (id < humans) {
      // Eigene Namen gelten für den Sitz, der sie gewählt hat (wie die Volkswahl).
      const seat = seats[id];
      const people = cleanName(seat?.peopleName) ?? persona.people;
      const leaderName = cleanName(seat?.leaderName);
      const user = cleanName(seat?.user);
      const name = user ? `${user} (${people})` : humans > 1 ? `Spieler ${id + 1} (${people})` : people;
      return { ...newPlayer(id, n, name, true), slot: slots[id], color: colors[id], ...(leaderName ? { leaderName } : {}) };
    }
    return { ...newPlayer(id, n, persona.people, false), persona, slot: slots[id], color: colors[id] };
  });
  const barbarian = players.length;
  players.push({ ...newPlayer(barbarian, n, 'Plünderer', false), barbarian: true });
  const state: GameState = {
    turn: 1,
    map: world.map,
    options,
    starts: world.starts,
    barbarian,
    camps: [],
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
    // Die eigene Heimat kennt man: Umgebung des Startfeldes gilt als erkundet.
    for (const t of tilesAround(state.map, tile, START_KNOWN_RADIUS)) state.players[owner].explored[t] = 1;
  });
  for (const p of state.players) refreshVision(state, p.id);
  return state;
}

/**
 * Ein Mensch gibt seinen Platz im Online-Spiel ab: Die KI übernimmt sein Volk (mit dessen eigener Persönlichkeit).
 */
export function handOverToAi(state: GameState, id: number): void {
  const p = state.players[id];
  if (!p || !p.human) return;
  p.human = false;
  // Die Erinnerung veraltet, solange die KI spielt; bei der Rückkehr entsteht sie neu aus dem Erkundeten.
  delete p.memory;
  // Die KI führt das Volk mit dessen eigener Persönlichkeit weiter (ältere Stände ohne Platz: nach Seed).
  p.persona = p.slot !== undefined ? PERSONAS[p.slot] : personaFor(state.options.seed, id - 1 + state.players.length);
  p.name = `${p.name} (KI)`;
}

/** Ein Mensch kehrt ins Online-Spiel zurück und übernimmt sein Volk wieder von der KI. */
export function handBackToHuman(state: GameState, id: number): void {
  const p = state.players[id];
  if (!p || p.human || p.barbarian) return;
  p.human = true;
  p.name = p.name.replace(/ \(KI\)$/, '');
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
 * Sicht eines Spielers neu berechnen und Erkundetes ergänzen – Verbündete teilen ihre Sicht, daher auch deren Sicht
 * aktualisieren. Läuft nach jedem Schritt jeder Einheit: heißer Pfad, daher ohne Set und mit nur einer Feldschleife.
 */
export function refreshVision(state: GameState, playerId: number): void {
  const allies = alliesOf(state, playerId);
  computeVision(state, playerId, allies);
  for (const a of allies) computeVision(state, a, alliesOf(state, a));
}

function computeVision(state: GameState, playerId: number, allies: number[]): void {
  const p = state.players[playerId];
  // Quellen der Sicht: der Spieler selbst und seine Verbündeten (1 = Quelle).
  const src = new Uint8Array(state.players.length);
  src[playerId] = 1;
  for (const a of allies) src[a] = 1;
  const vis = p.visible;
  const explored = p.explored;
  const owner = state.tileOwner;
  // Menschen merken sich, wie Felder aussahen, als sie aus der Sicht gingen (Stand bis eben, dann neu Sichtbares).
  const mem = p.human ? (p.memory ??= createMemory(state, p)) : undefined;
  if (mem) rememberTiles(state, p, mem, vis);
  vis.fill(0);
  for (const u of state.units) {
    if (src[u.owner] === 1) markVisible(state.map, u.tile, UNIT_TYPES[u.type].sight, vis);
  }
  for (const c of state.cities) {
    if (src[c.owner] === 1) markVisible(state.map, c.tile, CITY_SIGHT, vis);
  }
  // Eigenes Gebiet ist sichtbar; alles Sichtbare gilt als erkundet.
  for (let i = 0; i < vis.length; i++) {
    const o = owner[i];
    if (o >= 0 && src[o] === 1) vis[i] = 1;
    if (vis[i] === 1) explored[i] = 1;
  }
  if (mem) rememberTiles(state, p, mem, vis);
}

/** Feld → Besitzer der dort stehenden Einheiten (-1 = leer). Stapel sind nur einfarbig möglich. */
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

/** Freie Transportschiffe eines Spielers auf Wasserfeldern: Feld → Schiff. */
export function transportsOf(state: GameState, owner: number): Map<number, Unit> {
  const out = new Map<number, Unit>();
  for (const s of state.units) {
    const cap = UNIT_TYPES[s.type].cargo ?? 0;
    if (s.owner !== owner || !cap || !isWater(state.map.terrain[s.tile])) continue;
    if (cargoOf(state, s).length < cap && !out.has(s.tile)) out.set(s.tile, s);
  }
  return out;
}

/** Kostenfunktion aus Sicht eines Spielers: eigenes Wissen, sichtbare fremde Einheiten blockieren. */
/** Händler reisen im Frieden durch fremdes Gebiet (nicht in fremde Städte; die Route entsteht vom Nachbarfeld aus). */
function traderMayEnter(state: GameState, u: Unit, tile: number): boolean {
  // Gilt für Händler und Missionare.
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

/** Kann die Einheit das Feld tatsächlich betreten (wahres Gelände, alle fremden Einheiten)? */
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

/** Weg für eine Einheit zum Ziel (für die KI: Erreichbarkeit prüfen, ohne zu ziehen). */
export function pathFor(state: GameState, u: Unit, target: number): number[] | null {
  return planPath(state, u, target, occupancy(state));
}

/** Geht den gespeicherten Weg so weit wie möglich; plant neu, wenn unterwegs Hindernisse auftauchen. */
/** stopAfterStep: nach jedem Schritt gefragt; true bricht den Zug ab (Weg bleibt erhalten). */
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
      u.carriedBy = ship.id; // an Bord gehen
    } else if (u.carriedBy) {
      u.carriedBy = null; // Landung beendet den Zug
      u.moves = 0;
    }
    u.path.shift();
    steps.push(next);
    // Ein verlassenes Lager (Wache z. B. durch Fernkampf gefallen) wird beim Betreten ausgehoben.
    if (!naval && !u.carriedBy && UNIT_TYPES[u.type].strength > 0) razeCamp(state, u.owner, next, events);
    refreshVision(state, u.owner);
    if (stopAfterStep?.()) break;
  }
  if (!u.path || u.path.length === 0) {
    u.path = null;
    if (u.orders === Orders.Goto) u.orders = Orders.None;
  }
  return steps.length > 1 ? { unit: u.id, owner: u.owner, steps } : null;
}

/** Wie viele Randfelder je Zug als Ziel geprüft werden (das nächste erreichbare gewinnt). */
const EXPLORE_CANDIDATES = 16;
/** Mindestabstand des Ziels zu Zielen anderer eigener Erkunder, damit sie nicht im Pulk laufen. */
const EXPLORE_SPREAD = 4;
/** Erkunder halten an, wenn ein sichtbarer Gegner höchstens so weit entfernt steht. */
export const EXPLORE_DANGER_RADIUS = 2;

function exploreTargetPath(state: GameState, u: Unit, occ: Int16Array): number[] | null {
  const m = state.map;
  const naval = UNIT_TYPES[u.type].naval === true;
  const passable = naval
    ? (t: number) => isWater(m.terrain[t])
    : (t: number) => !isWater(m.terrain[t]) && Number.isFinite(tileMoveCost(m.terrain[t], m.relief[t], m.feature[t]));
  // Nähe nach Zugkosten (Wald, Hügel, Straßen), nicht nach Feldzahl.
  const roadCost = roadCostFor(state, u.owner);
  const cost = naval ? () => MOVE_SCALE : (a: number, b: number) => stepCost(m, a, b, roadCost);
  const candidates = frontierTiles(m, state.players[u.owner].explored, u.tile, passable, EXPLORE_CANDIDATES, cost);
  // Ziele der anderen eigenen Erkunder (gleiche Art: Land/See) meiden; nur wenn es keine Alternative gibt, doch hin.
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

/** Fremde Einheiten im eigenen Sichtfeld der Einheit (nicht dem des ganzen Volks). */
/** Feindliche Einheiten (Kriegsgegner, Plünderer) in Sichtweite der Einheit. */
function hostileInSight(state: GameState, u: Unit): Unit[] {
  return foreignInSight(state, u).filter((o) => state.players[o.owner].barbarian || relation(state, u.owner, o.owner).war);
}

/**
 * Wachen prüfen (am Ende der Runde, nach den Zügen der anderen): Ist ein Gegner neu in Sicht gekommen,
 * wacht die Einheit auf und meldet sich. Gegner, die schon beim letzten Prüfen zu sehen waren, wecken nicht erneut.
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
    const who = state.players[fresh.owner].barbarian ? 'Plünderer' : state.players[fresh.owner].name;
    events.push({ player: u.owner, text: `${UNIT_TYPES[u.type].name} auf Wache: ${UNIT_TYPES[fresh.type].name} (${who}) in Sicht`, tile: u.tile });
  }
}

function foreignInSight(state: GameState, u: Unit): Unit[] {
  const sight = new Uint8Array(state.map.width * state.map.height);
  markVisible(state.map, u.tile, UNIT_TYPES[u.type].sight, sight);
  return state.units.filter((o) => o.owner !== u.owner && sight[o.tile] === 1);
}

/**
 * Grund, das Erkunden abzubrechen, oder null. Hält an, wenn eine fremde Einheit neu ins Sichtfeld kommt,
 * und – bei sightAndDanger – auch, wenn ein Gegner (Krieg oder Plünderer) höchstens EXPLORE_DANGER_RADIUS entfernt steht.
 * Merkt sich die gesehenen Einheiten (record = nur merken, nie anhalten).
 */
function exploreAlert(state: GameState, u: Unit, mode: 'record' | 'sight' | 'sightAndDanger'): string | null {
  const inSight = foreignInSight(state, u);
  const known = new Set(u.exploreSeen ?? []);
  u.exploreSeen = inSight.map((o) => o.id);
  if (mode === 'record') return null;
  const civ = (o: Unit) => state.players[o.owner].name;
  const fresh = inSight.find((o) => !known.has(o.id));
  if (fresh) return `Erkundung unterbrochen – ${UNIT_TYPES[fresh.type].name} (${civ(fresh)}) in Sicht`;
  if (mode === 'sight') return null;
  const danger = inSight.find((o) => tileDistance(state.map, u.tile, o.tile) <= EXPLORE_DANGER_RADIUS &&
    (state.players[o.owner].barbarian || relation(state, u.owner, o.owner).war));
  return danger ? `Erkundung unterbrochen – Gegner in der Nähe (${civ(danger)})` : null;
}

/**
 * Erkunden fortsetzen: zum nächsten erreichbaren Randfeld ziehen, bei Ankunft ein neues wählen.
 * Endet (Befehl aufgehoben, Meldung), sobald exploreAlert anschlägt (geprüft nach jedem Schritt),
 * an Bord oder wenn nichts mehr zu erkunden ist.
 * initial = beim Erteilen: schon sichtbare Einheiten und nahe Gegner nimmt der Spieler bewusst in Kauf;
 * neu auftauchende Einheiten halten die Einheit aber auch dann an.
 */
function continueExplore(state: GameState, u: Unit, events: TurnEvent[], initial: boolean): MoveEvent | null {
  const steps = [u.tile];
  const name = UNIT_TYPES[u.type].name;
  const mode = initial ? 'sight' : 'sightAndDanger';
  let alert = exploreAlert(state, u, initial ? 'record' : mode);
  let done: string | null = null;
  // Mehrere Teilstrecken je Runde: Nach jedem aufgedeckten Ziel wird neu geplant.
  for (let leg = 0; leg < 12 && !alert && u.moves > 0 && u.orders === Orders.Explore; leg++) {
    if (u.carriedBy) {
      done = 'Erkundung beendet – an Bord gegangen';
      break;
    }
    if (!u.path?.length) {
      u.path = exploreTargetPath(state, u, occupancy(state));
      if (!u.path) {
        done = 'nichts mehr zu erkunden';
        break;
      }
    }
    // Nach jedem Schritt prüfen: Ist das Unbekannte am Ziel inzwischen aufgedeckt, gleich das nächstgelegene suchen.
    let stale = false;
    const ev = continueMove(state, u, events, () => {
      alert = exploreAlert(state, u, mode);
      if (alert !== null) return true;
      const target = u.path?.length ? u.path[u.path.length - 1] : -1;
      stale = target >= 0 && !hasUnexplored(state.map, state.players[u.owner].explored, target);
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
    events.push({ player: u.owner, text: `${name}: ${reason}`, tile: u.tile });
  }
  return steps.length > 1 ? { unit: u.id, owner: u.owner, steps } : null;
}

/**
 * Automatischer Arbeiter (Mensch): Auftrag wählen (autoWork.ts), hinlaufen, Arbeit beginnen.
 * Hält an (Automatik aus, Meldung), wenn ein Kriegsgegner oder Plünderer nahe ist. Ohne lohnende Arbeit
 * wartet er diese Runde (bleibt automatisch und braucht keinen Befehl).
 */
function continueAutoWork(state: GameState, u: Unit, events: TurnEvent[]): MoveEvent | null {
  const name = UNIT_TYPES[u.type].name;
  const stop = (text: string) => {
    u.auto = false;
    u.aiTarget = undefined;
    u.orders = Orders.None;
    u.path = null;
    events.push({ player: u.owner, text: `${name}: ${text}`, tile: u.tile });
  };
  // Sicht des ganzen Volks (Arbeiter selbst sehen nur 1 Feld weit).
  const visible = state.players[u.owner].visible;
  const danger = state.units.find((o) => o.owner !== u.owner && visible[o.tile] && UNIT_TYPES[o.type].strength > 0 &&
    tileDistance(state.map, u.tile, o.tile) <= EXPLORE_DANGER_RADIUS &&
    (state.players[o.owner].barbarian || relation(state, u.owner, o.owner).war));
  if (danger) {
    stop(`Automatik unterbrochen – Gegner in der Nähe (${state.players[danger.owner].name})`);
    return null;
  }
  const roads = desiredRoads(state, u.owner);
  // Unterwegs nicht ständig umplanen: am bisherigen Ziel bleiben, solange dort noch etwas Lohnendes zu tun ist.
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
    u.orders = Orders.Skip; // angekommen, Arbeit beginnt nächste Runde
  } else if (u.orders !== Orders.Goto) {
    u.orders = Orders.Skip;
  }
  return steps.length > 1 ? { unit: u.id, owner: u.owner, steps } : null;
}

export interface CommandResult {
  moves: MoveEvent[];
  /** Neu gegründete Stadt (für die Oberfläche: Stadtansicht öffnen). */
  foundedCity?: number;
  combats?: CombatEvent[];
  events?: TurnEvent[];
  /** Antwort auf ein Angebot. */
  reply?: { accepted: boolean; text: string };
}

function ownCity(state: GameState, player: number, id: number): City {
  const c = state.cities.find((x) => x.id === id);
  if (!c || c.owner !== player) throw new CommandError('Stadt nicht gefunden');
  return c;
}

export function applyCommand(state: GameState, player: number, cmd: Command): CommandResult {
  switch (cmd.type) {
    case 'build': {
      const c = ownCity(state, player, cmd.city);
      if (!availableItems(state, c).some((i) => sameItem(i, cmd.item))) {
        throw new CommandError('Kann hier nicht gebaut werden');
      }
      if (cmd.append) c.queue.push(cmd.item);
      else if (c.queue.length) c.queue[0] = cmd.item;
      else c.queue.push(cmd.item);
      return { moves: [] };
    }
    case 'unqueue': {
      const c = ownCity(state, player, cmd.city);
      c.queue.splice(cmd.index, 1);
      return { moves: [] };
    }
    case 'toggleTile': {
      const c = ownCity(state, player, cmd.city);
      if (!workableTiles(state, c).includes(cmd.tile)) throw new CommandError('Feld gehört nicht zu dieser Stadt');
      if (c.locked.includes(cmd.tile)) {
        // Festes Feld lösen → Bürger wird frei (Spezialist), Automatik verteilt nicht neu darauf.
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
      if (!r.met) throw new CommandError('Ihr kennt euch noch nicht');
      if (r.war) throw new CommandError('Ihr seid bereits im Krieg');
      if (r.alliance) throw new CommandError('Ihr seid verbündet – erst das Bündnis kündigen');
      const events: TurnEvent[] = [];
      declareWar(state, player, cmd.target, events);
      return { moves: [], events };
    }
    case 'propose': {
      const target = state.players[cmd.target];
      if (!target || target.barbarian || !relation(state, player, cmd.target).met) throw new CommandError('Unbekannter Gesprächspartner');
      if (target.human) {
        // Mensch an Mensch: Angebot wartet auf Antwort (Diplomatie-Übersicht des Empfängers).
        state.diplomacy.pending.push({ id: state.diplomacy.nextProposalId++, from: player, to: cmd.target, proposal: cmd.proposal, turn: state.turn });
        return {
          moves: [],
          events: [
            { player, text: `Angebot an ${target.name} gesendet`, tile: -1 },
            { player: cmd.target, text: `${state.players[player].name} macht dir ein Angebot (🤝 Diplomatie)`, tile: -1 },
          ],
        };
      }
      const verdict = evaluate(state, cmd.target, player, cmd.proposal);
      const events: TurnEvent[] = [];
      if (verdict.accept) execute(state, player, cmd.target, cmd.proposal, events);
      events.push({ player, text: `${target.name}: „${verdict.reason}“ – ${verdict.accept ? 'angenommen' : 'abgelehnt'}`, tile: -1 });
      return { moves: [], events, reply: { accepted: verdict.accept, text: verdict.reason } };
    }
    case 'foundReligion': {
      const blocker = foundBlocker(state, player);
      if (blocker) throw new CommandError(blocker);
      if (!TENETS.some((t) => t.key === cmd.tenet)) throw new CommandError('Unbekannte Lehre');
      const events: TurnEvent[] = [];
      foundReligion(state, player, cmd.tenet, events);
      return { moves: [], events };
    }
    case 'cancelAlliance': {
      if (!relation(state, player, cmd.target).alliance) throw new CommandError('Kein Bündnis');
      const events: TurnEvent[] = [];
      cancelAlliance(state, player, cmd.target, events);
      refreshVision(state, player);
      return { moves: [], events };
    }
    case 'respond': {
      const idx = state.diplomacy.pending.findIndex((p) => p.id === cmd.proposal && p.to === player);
      if (idx < 0) throw new CommandError('Angebot nicht mehr gültig');
      const [prop] = state.diplomacy.pending.splice(idx, 1);
      const events: TurnEvent[] = [];
      if (cmd.accept && (prop.proposal.kind === 'trade' || prop.proposal.kind === 'demand')) {
        // Bedingungen können sich seit dem Angebot geändert haben.
        const give = prop.proposal.kind === 'trade' ? prop.proposal.give : [];
        const ok = give.every((i) => canGive(state, prop.from, prop.to, i)) && prop.proposal.get.every((i) => canGive(state, prop.to, prop.from, i));
        if (!ok) throw new CommandError('Das Angebot kann nicht mehr erfüllt werden');
      }
      if (cmd.accept && prop.proposal.kind === 'alliance' && relation(state, prop.from, prop.to).war) throw new CommandError('Ihr seid im Krieg');
      if (cmd.accept) execute(state, prop.from, prop.to, prop.proposal, events);
      else {
        events.push({ player: prop.from, text: `${state.players[player].name} lehnt dein Angebot ab`, tile: -1 });
        if (prop.proposal.kind === 'demand') refusedDemand(state, prop.from, player, events);
      }
      if (prop.proposal.kind === 'alliance') for (const x of [prop.from, prop.to]) refreshVision(state, x);
      return { moves: [], events };
    }
    case 'setDoctrine': {
      const d = DOCTRINES[cmd.doctrine];
      const p = state.players[player];
      if (!d) throw new CommandError('Unbekanntes Leitbild');
      if (d.tech !== null && !p.techs[d.tech]) throw new CommandError(`Benötigt ${TECHS[d.tech].name}`);
      const slot = (['gov', 'econ', 'society'] as const).indexOf(d.category);
      if (p.doctrines[slot] === cmd.doctrine) return { moves: [] };
      p.doctrines[slot] = cmd.doctrine;
      // Fromme Völker wechseln ohne Umbruch.
      const calm = playerTraits(p).noUpheaval;
      p.upheaval = calm ? 0 : 1;
      return { moves: [], events: [{ player, text: `Neues Leitbild: ${d.name}${calm ? '' : ' – eine Runde Umbruch'}`, tile: -1 }] };
    }
    case 'setRate': {
      state.players[player].rate = Math.max(0, Math.min(100, Math.round(cmd.rate / 10) * 10));
      return { moves: [] };
    }
    case 'research': {
      const p = state.players[player];
      if (!TECHS[cmd.tech]) throw new CommandError('Unbekannte Technologie');
      if (p.techs[cmd.tech]) throw new CommandError('Schon erforscht');
      p.goal = cmd.tech;
      return { moves: [] };
    }
    default:
      return unitCommand(state, player, cmd);
  }
}

function unitCommand(state: GameState, player: number, cmd: Extract<Command, { unit: number }>): CommandResult {
  const u = findUnit(state, cmd.unit);
  if (!u || u.owner !== player) throw new CommandError('Einheit nicht gefunden');
  // Jeder andere Befehl an die Einheit beendet den Automatikmodus.
  if (cmd.type !== 'automate' && u.auto) {
    u.auto = false;
    u.aiTarget = undefined;
  }
  switch (cmd.type) {
    case 'found': {
      if (!UNIT_TYPES[u.type].canFound) throw new CommandError('Diese Einheit kann keine Stadt gründen');
      const blocker = foundingBlocker(state, player, u.tile);
      if (blocker) throw new CommandError(blocker);
      state.units = state.units.filter((o) => o !== u);
      const c = foundCity(state, player, u.tile);
      for (const city of state.cities) assignTiles(state, city);
      for (const p of state.players) refreshVision(state, p.id);
      return { moves: [], foundedCity: c.id };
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
      if (u.picks <= 0) throw new CommandError('Noch keine Auszeichnung frei – erst die nächste Stufe erreichen');
      if (!awardChoices(u).includes(cmd.award)) throw new CommandError('Diese Auszeichnung ist (noch) nicht verdient');
      u.awards.push(cmd.award);
      u.picks--;
      u.moves += (AWARDS[cmd.award].moves ?? 0) * MOVE_SCALE;
      return { moves: [] };
    }
    case 'work': {
      if (!UNIT_TYPES[u.type].canWork) throw new CommandError('Nur Arbeiter können das');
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
      if (UNIT_TYPES[u.type].air) throw new CommandError('Flugzeuge werden verlegt (eigene Stadt oder Träger) oder fliegen Luftangriffe');
      u.job = null;
      if (u.moves <= 0) throw new CommandError('Keine Bewegung mehr übrig');
      const path = planPath(state, u, cmd.target, occupancy(state));
      if (!path) throw new CommandError('Ziel ist nicht erreichbar');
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
      if (UNIT_TYPES[u.type].air) throw new CommandError('Flugzeuge halten keine Wache');
      u.orders = Orders.Sentry;
      u.path = null;
      u.job = null;
      u.auto = false;
      // Gegner, die schon in Sicht sind, wecken nicht – nur neu auftauchende.
      u.exploreSeen = hostileInSight(state, u).map((o) => o.id);
      return { moves: [] };
    case 'explore': {
      if (UNIT_TYPES[u.type].air) throw new CommandError('Flugzeuge können nicht erkunden');
      if (u.carriedBy) throw new CommandError('Erst an Land gehen');
      if (!exploreTargetPath(state, u, occupancy(state))) throw new CommandError('Von hier aus gibt es nichts mehr zu erkunden');
      u.orders = Orders.Explore;
      u.path = null;
      u.job = null;
      const events: TurnEvent[] = [];
      const ev = continueExplore(state, u, events, true);
      return { moves: ev ? [ev] : [], events };
    }
    case 'automate': {
      if (!UNIT_TYPES[u.type].canWork) throw new CommandError('Nur Arbeiter können automatisch arbeiten');
      if (u.carriedBy) throw new CommandError('Erst an Land gehen');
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
      // Mit einem Schiff auf See geht auch die Ladung unter.
      const lost = isWater(state.map.terrain[u.tile]) ? cargoOf(state, u) : [];
      for (const c of cargoOf(state, u)) c.carriedBy = null;
      state.units = state.units.filter((o) => o !== u && !lost.includes(o));
      refreshVision(state, player);
      return { moves: [] };
    }
    case 'spreadReligion': {
      if (!UNIT_TYPES[u.type].missionary) throw new CommandError('Nur Missionare verbreiten eine Religion');
      const religion = stateReligion(state, player);
      if (religion === undefined) throw new CommandError('Euer Volk hat keine Staatsreligion');
      // In einer eigenen Stadt oder neben einer fremden (fremde Städte darf man nicht betreten).
      const target = cityAt(state, u.tile) ??
        state.cities.filter((c) => tileDistance(state.map, c.tile, u.tile) === 1 && c.owner !== player && !relation(state, player, c.owner).war)[0];
      if (!target) throw new CommandError('Missionar muss in einer eigenen oder neben einer fremden Stadt stehen');
      if (target.religion === religion) throw new CommandError(`${target.name} folgt dieser Religion schon`);
      if (state.religions.some((r) => r.holyCity === target.id)) throw new CommandError('Heilige Städte lassen sich nicht bekehren');
      const events: TurnEvent[] = [];
      missionize(state, target, religion, events);
      if (target.owner !== player) events.push({ player, text: `${target.name} folgt jetzt eurer Religion`, tile: target.tile });
      state.units = state.units.filter((o) => o !== u);
      return { moves: [], events };
    }
    case 'establishRoute': {
      if (!UNIT_TYPES[u.type].trade) throw new CommandError('Nur Händler errichten Handelsrouten');
      // Zielstadt: die Stadt, in der der Händler steht, sonst eine angrenzende (fremde Städte darf er nicht betreten).
      const target = cityAt(state, u.tile) ??
        state.cities.filter((c) => tileDistance(state.map, c.tile, u.tile) === 1 && (c.owner === player || !relation(state, player, c.owner).war))
          .sort((a, b) => Number(b.owner !== player) - Number(a.owner !== player))[0];
      if (!target) throw new CommandError('Händler muss in oder neben einer Stadt stehen');
      const home = state.cities
        .filter((c) => c.owner === player && c.id !== target.id)
        .sort((a, b) => tileDistance(state.map, a.tile, target.tile) - tileDistance(state.map, b.tile, target.tile))[0];
      if (!home) throw new CommandError('Keine Heimatstadt für die Route');
      if (tileDistance(state.map, home.tile, target.tile) < ROUTE_MIN_DISTANCE) {
        throw new CommandError(`Zu nah an ${home.name} (mindestens ${ROUTE_MIN_DISTANCE} Felder)`);
      }
      if (state.routes.filter((r) => r.from === home.id).length >= ROUTES_PER_CITY) throw new CommandError(`${home.name} hat schon ${ROUTES_PER_CITY} Routen`);
      if (state.routes.some((r) => r.from === home.id && r.to === target.id)) throw new CommandError('Diese Route gibt es schon');
      state.routes.push({ from: home.id, to: target.id });
      state.units = state.units.filter((o) => o !== u);
      return { moves: [], events: [{ player, text: `Handelsroute ${home.name} → ${target.name} errichtet`, tile: target.tile }] };
    }
    case 'load': {
      const cap = UNIT_TYPES[u.type].cargo ?? 0;
      if (!cap) throw new CommandError('Dieses Schiff kann nichts transportieren');
      const free = cap - cargoOf(state, u).length;
      const waiting = state.units.filter((x) => x.owner === player && x.tile === u.tile && !UNIT_TYPES[x.type].naval && !UNIT_TYPES[x.type].air && !x.carriedBy);
      if (!waiting.length) throw new CommandError('Keine Landeinheiten zum Einladen hier');
      for (const x of waiting.slice(0, free)) {
        x.carriedBy = u.id;
        x.orders = Orders.Fortify; // schläft an Bord, bis sie bewegt wird
        x.path = null;
      }
      return { moves: [] };
    }
  }
}

/**
 * Rundenende des Menschen: Gegner ziehen (KI folgt in M6), neue Runde beginnt,
 * Bewegung wird aufgefüllt, laufende Marschbefehle werden fortgesetzt.
 */
export function endTurn(state: GameState): { moves: MoveEvent[]; events: TurnEvent[]; combats: CombatEvent[] } {
  const turnEvents: TurnEvent[] = [];
  const combats: CombatEvent[] = [];
  const events: MoveEvent[] = [];
  aiTurn(state, { events: turnEvents, combats, moves: events });
  aiDiplomacy(state, turnEvents);
  processJobs(state, turnEvents);
  processEconomy(state, turnEvents);
  barbarianTurn(state, turnEvents, combats, events);
  randomEvents(state, turnEvents);
  environmentTurn(state, turnEvents);
  // Ereignisse und Umwelt ändern Stadtgrößen und Felderträge → Bewirtschaftung neu verteilen.
  for (const c of state.cities) assignTiles(state, c);
  religionTurn(state, turnEvents);
  for (const p of state.players) if (p.upheaval > 0) p.upheaval--;
  // Routen zu verlorenen oder zerstörten Städten verfallen; Routen zwischen Kriegsgegnern (auch nach Eroberung) werden zerstört.
  state.routes = state.routes.filter((r) => {
    const from = state.cities.find((c) => c.id === r.from);
    return from && state.cities.some((c) => c.id === r.to);
  });
  cutWarRoutes(state, turnEvents);
  state.turn++;
  healUnits(state);
  for (const u of state.units) {
    // Arbeitende Einheiten verbrauchen ihre Bewegung für den Auftrag.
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
  // Auch Völker, deren letzter Siedler unterwegs gefallen ist, scheiden aus (nicht nur bei Eroberung).
  checkEliminations(state, turnEvents);
  for (const p of state.players) refreshVision(state, p.id);
  checkSentries(state, turnEvents);
  updateContacts(state, turnEvents);
  const won = checkVictory(state);
  if (won) {
    const w = state.players[won.player];
    for (const p of state.players) turnEvents.push({ player: p.id, text: `${w.human && w.id === p.id ? 'Du hast' : `${w.name} hat`} gewonnen!`, tile: -1 });
  }
  return { moves: events, events: turnEvents, combats };
}

/** Fortschritt der Arbeiteraufträge; fertige Aufträge verändern die Karte. */
function processJobs(state: GameState, events: TurnEvent[]): void {
  const done = new Set<string>();
  for (const u of state.units) {
    if (u.orders !== Orders.Work || !u.job) continue;
    const key = `${u.tile}:${u.job}`;
    // Gelände kann sich geändert haben (z. B. gerodet) – dann Auftrag abbrechen.
    if (jobBlocker(state.map, state.tileOwner, u.owner, u.tile, u.job, knowsFn(state, u.owner))) {
      u.orders = Orders.None;
      u.job = null;
      continue;
    }
    // Mit Ökologie geht das Säubern doppelt so schnell; Terrassenbauer und Ackerbauern-Völker arbeiten schneller.
    const rate = (UNIT_TYPES[u.type].workRate ?? 1) * (1 + playerTraits(state.players[u.owner]).workPct / 100);
    state.jobs[key] = (state.jobs[key] ?? 0) + (u.job === 'cleanup' && state.players[u.owner].techs[TechId.Ecology] ? 2 : 1) * rate;
    if (state.jobs[key] >= jobTurns(u.job) && !done.has(key)) {
      done.add(key);
      applyJob(state.map, u.tile, u.job);
      events.push({ player: u.owner, text: `${JOB_NAMES[u.job]} fertiggestellt`, tile: u.tile });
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
  // Erträge haben sich geändert → Bewirtschaftung neu verteilen.
  for (const c of state.cities) assignTiles(state, c);
}

/** Unterhalt: Städte ab der vierten je 1 Gold (Gerichtsgebäude befreit), Einheiten über dem Freikontingent je 1 Gold. */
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

/** Aktuell erforschte Technologie (nächster Schritt zum Ziel), -1 = keine. */
export function currentResearch(state: GameState, player: number): number {
  const p = state.players[player];
  return p.goal >= 0 ? nextStepTowards(p.techs, p.goal) : -1;
}

/** Städte aller Spieler abrechnen, neue Einheiten aufstellen, Forschung und Gold verbuchen. */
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
    // Kaserne: neue Kampfeinheiten starten eine Stufe höher (Veteran).
    const doctrineXp = state.players[c.owner].doctrines.reduce((s, d) => s + (DOCTRINES[d].effects.xp ?? 0), 0);
    const barracks = c.buildings.includes(BuildingId.Barracks) ? 1 : 0;
    // Kriegerische Völker (Landeinheiten) bzw. Seefahrer (Schiffe): kampferfahren aufgestellt.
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
      // Weltwunder: Auftrag bei allen anderen Städten entfernen.
      for (const other of state.cities) {
        if (other === c) continue;
        const before = other.queue.length;
        other.queue = other.queue.filter((q) => !(q.kind === 'building' && q.id === res.wonder));
        if (other.queue.length !== before) {
          events.push({ player: other.owner, text: `${other.name}: ${BUILDINGS[res.wonder].name} wurde anderswo vollendet`, tile: other.tile, city: other.id });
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
      // Fehlbetrag wird aus der Forschung dieser Runde gedeckt.
      const cover = Math.min(-p.gold, research);
      research -= cover;
      p.gold += cover;
      if (p.gold < 0) {
        p.gold = 0;
        events.push({ player: p.id, text: 'Die Staatskasse ist leer – Unterhalt kann nicht bezahlt werden', tile: -1 });
      }
    }
    p.research += research;
    advanceResearch(state, p.id, events);
  }
}

/** Fortschritt in Technologien umsetzen (auch mehrere pro Runde, wenn genug angespart ist). */
function advanceResearch(state: GameState, player: number, events: TurnEvent[]): void {
  const p = state.players[player];
  for (let guard = 0; guard < 10; guard++) {
    const tech = currentResearch(state, player);
    if (tech < 0 || !canResearch(p.techs, tech) || p.research < techCost(tech)) break;
    p.research -= techCost(tech);
    p.techs[tech] = 1;
    events.push({ player, text: `Erforscht: ${TECHS[tech].name}`, tile: -1 });
    if (p.goal === tech) {
      p.goal = -1;
      events.push({ player, text: 'Forschungsziel erreicht – wähle ein neues (T)', tile: -1 });
    }
  }
  if (p.goal < 0 && state.cities.some((c) => c.owner === player) && TECHS.some((_, id) => canResearch(p.techs, id))) {
    if (!events.some((e) => e.player === player && e.text.startsWith('Forschungsziel'))) {
      events.push({ player, text: 'Keine Forschung gewählt – Fortschritt wird angespart (T)', tile: -1 });
    }
  }
}

/** Eigene Einheiten, die noch einen Befehl brauchen. */
export function readyUnits(state: GameState, player: number): Unit[] {
  return state.units.filter((u) => u.owner === player && u.moves > 0 && u.orders === Orders.None);
}
