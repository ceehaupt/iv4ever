import type { CityStateKind } from './sim/rules/cityStates';
import type { CityStateStatus } from './sim/cityStates';
import type { BuildItem, CityReport, HistoryEvent, TurnEvent } from './sim/city';
import type { Command, Economy, MoveEvent } from './sim/game';
import type { GameMap, MAP_FIELDS } from './sim/map';
import type { Climate, Elimination, MapScript, ResourceAmount, SeaLevel } from './sim/mapgen';

import type { JobKind } from './sim/rules/improvements';
import type { Difficulty, SeatChoice } from './sim/rules/leaders';

export type { SeatChoice };
import type { CombatEvent } from './sim/war';
import type { Deal } from './sim/diplomacy';
import type { Progress, Victory } from './sim/victory';
import type { SaveMeta } from './sim/save';
import type { TenetKey } from './sim/religion';
import type { Msg } from './i18n/types';

export type { Msg };

export interface NewGameOptions {
  width: number;
  height: number;
  seed: number;
  players: number;
  script: MapScript;
  seaLevel: SeaLevel;
  climate: Climate;
  /** Amount of resources (missing in older save games = normal). */
  resources?: ResourceAmount;
  difficulty: Difficulty;
  /** When a civilization is eliminated (missing in older save games = 'cities'). */
  elimination?: Elimination;
  /** Number of city-states (missing or 0 = none). */
  cityStates?: number;
  /** Chosen civilization of the first human (index in PERSONAS), missing = by seed. */
  leader?: number;
  /** Leader chosen by the first human (index in PERSONAS[leader].leaders), missing = by seed. */
  ruler?: number;
  /** Self-chosen leader and civilization name of the first human. */
  leaderName?: string;
  peopleName?: string;
  /** Chosen color of the first human (slot in the player palette). */
  color?: number;
  /** Game mode; hotseat/online with several humans. */
  mode?: GameMode;
  /** Number of human players (seats 0 … humans−1). */
  humans?: number;
  /** Online (server): choice per human seat. */
  seats?: SeatChoice[];
}

export type GameMode = 'single' | 'hotseat' | 'online';

/** What a save game as text is needed for. */
export type SnapshotPurpose = 'export';

/** Unit as the human player sees it. */
export interface UnitView {
  id: number;
  type: number;
  owner: number;
  tile: number;
  moves: number;
  maxMoves: number;
  orders: number;
  /** Remaining path for a move order (own units only). */
  path: number[] | null;
  /** Worker job with progress (own units only). */
  job: { kind: JobKind; progress: number; turns: number } | null;
  hp: number;
  xp: number;
  /** Rank 0–3 (Recruit … Legend, rules/veterancy.ts). */
  rank: number;
  awards: number[];
  /** Experience for the next level. */
  xpNext: number;
  /** Selectable awards (empty = none at the moment; own units only). */
  awardChoices: number[];
  /** Open pick for which no award has been earned yet (own units only). */
  picks: number;
  /** Progress towards further awards (own units only). */
  progress: { award: number; have: number; need: number }[];
  /** Aboard this ship. */
  carriedBy: number | null;
  /** Worker in automation mode (own units only). */
  auto: boolean;
  /** Upgrade to the best successor of its line: target type, gold, blocker (own outdated units only, otherwise null). */
  upgrade: { to: number; cost: number; blocker: Msg | null } | null;
}

export interface ResearchView {
  known: number[];
  goal: number;
  current: number;
  progress: number;
  /** Research per turn (not adjusted for upkeep). */
  perTurn: number;
}

/** Mutable map layers (improvements, roads, vegetation), current only for explored tiles. */
export interface ReligionView {
  faith: number;
  faithPerTurn: number;
  /** null = founding possible, otherwise the reason. */
  foundBlocker: Msg | null;
  /** State religion (name) or null. */
  state: string | null;
  /** `founder`: player ID, null = a civilization the viewer has not met. Names of religions are proper nouns. */
  religions: { id: number; name: string; founder: number | null; tenet: TenetKey; cities: number; own: boolean }[];
}

/**
 * All map tiles (like GameMap), but only explored ones with their real state – unknown ones are 0. Newly explored tiles
 * thus arrive with every view; terrain can also change later (climate change, clearing, roads).
 */
export type MapLayers = Record<(typeof MAP_FIELDS)[number], Uint8Array>;

export interface PlayerView {
  id: number;
  name: string;
  human: boolean;
  barbarian: boolean;
  alive: boolean;
  /** Leader (computer players; humans only with a custom name). */
  leader?: string;
  /** Slot of the civilization; missing in older save games. */
  slot?: number;
  /** Leader within the civilization (index in PERSONAS[slot].leaders); missing = first. */
  ruler?: number;
  /** Color (slot in the player palette); missing in older save games → the civilization's slot. */
  color?: number;
  /** Name parts – the browser composes the name in its language (i18n/render.ts displayName); `name` is the English fallback. */
  user?: string;
  peopleName?: string;
  numbered?: boolean;
  aiTakeover?: boolean;
  /** Not met yet: civilization and leader are hidden (a human's lobby name `user` stays – it is public anyway). */
  unknown?: boolean;
  /** City-state (kind), if known. */
  cityState?: CityStateKind;
}

/** City from the human's point of view; details only for own cities. */
export interface CityView {
  id: number;
  owner: number;
  name: string;
  tile: number;
  size: number;
  capital: boolean;
  /** The city's defense bonus in % (buildings, wonders) – for the combat prediction. */
  defense: number;
  /** Religion the city follows (name), otherwise null. */
  religion: string | null;
  holy: boolean;
  /** The owner's era (rules/eras.ts) – determines the city's look in the detailed view. */
  era: number;
  /** Fortification visible on the map: 0 none, 1 palisade, 2 castle. */
  walls: number;
  own?: {
    foodStored: number;
    /** Connected to the palace via the trade network (roads, rivers, coast) – +2 gold. */
    connected: boolean;
      /** Pollution per turn (4% chance per point that a tile becomes polluted). */
      pollution: number;
    prodStored: number;
    culture: number;
    cultureToNext: number | null;
    queue: BuildItem[];
    buildings: number[];
    worked: number[];
    locked: number[];
    workable: number[];
    available: BuildItem[];
    /** Units with a known technology but a missing resource (greyed out, with a hint). */
    lockedUnits: { id: number; reason: Msg }[];
    report: CityReport;
    /** Turns until growth (null = not growing). */
    turnsToGrow: number | null;
    /** Turns until the current item is finished (null = no item / no production). */
    turnsToBuild: number | null;
    /** Current item (name with the civilization's unique unit, cost with its traits), null = none. */
    /** Item being built (unit: already the civilization's unique unit). */
    producing: { item: BuildItem; cost: number } | null;
    /** Buying the current item with gold: price (null = nothing to pay), bought this turn, reason if not possible. */
    buy: { price: number | null; bought: boolean; blocker: Msg | null };
    /** Trade routes of this city (description). */
    routes: string[];
  };
}

export interface EconomyView extends Economy {
  gold: number;
  researchTotal: number;
  rate: number;
}

/** Everything the main thread may see of the game state (fog of war!). */
export interface GameView {
  /** Complete event history for this player only. */
  history: HistoryEvent[];
  turn: number;
  /** Player whose view this is. */
  human: number;
  mode: GameMode;
  humans: number[];
  /** Online: humans who have not ended the turn yet. */
  waitingFor: number[];
  /** Per tile: 0 unknown, 1 explored (fog), 2 visible. */
  fog: Uint8Array;
  units: UnitView[];
  players: PlayerView[];
  cities: CityView[];
  /** Tile owner (only on explored tiles, otherwise -1). */
  tileOwner: Int16Array;
  economy: EconomyView;
  research: ResearchView;
  layers: MapLayers;
  /** Known raider camps (tiles). */
  camps: number[];
  /** Known tribal villages (tiles). */
  villages: number[];
  barbarian: number;
  diplomacy: DiplomacyView;
  victory: VictoryView;
  doctrines: { active: number[]; upheaval: number };
  religion: ReligionView;
}

export interface CivRelationView {
  id: number;
  name: string;
  leader: string;
  war: boolean;
  openBorders: boolean;
  alliance: boolean;
  attitude: number;
  attitudeLabel: Msg;
  /** Military strength relative to one's own (1 = equal). */
  powerRatio: number;
  gold: number;
  /** Technologies one could get from them or give to them. */
  techsToGet: number[];
  techsToGive: number[];
  /** Cities (never capitals) one could ask for or hand over; foreign ones only if seen. */
  citiesToGet: { id: number; name: string; size: number }[];
  citiesToGive: { id: number; name: string; size: number }[];
  /** Running tribute between the viewer and this civilization. */
  treaties: { youPay: boolean; amount: number; turnsLeft: number }[];
}

/** A met city-state from the viewer's point of view. */
export interface CityStateView {
  id: number;
  name: string;
  kind: CityStateKind;
  /** The viewer's influence and standing. */
  influence: number;
  status: CityStateStatus;
  /** Ally: player ID, -1 = none, -2 = a civilization the viewer has not met. */
  ally: number;
  /** The ally's influence (to see how much is needed to take over), 0 without ally. */
  allyInfluence: number;
  war: boolean;
  quest: Msg | null;
  /** Influence each gift amount would bring now. */
  gifts: { gold: number; influence: number }[];
}

export interface DiplomacyView {
  civs: CivRelationView[];
  /** Met city-states. */
  cityStates: CityStateView[];
  /** The viewer's gold (for gifts). */
  gold: number;
  /**
   * Open offers to the viewer. `answer`: an AI's counter-proposal to the viewer's own offer – part of that negotiation
   * (shown in the civilization's card, not as a new offer; it ends with the turn).
   */
  pending: { id: number; from: number; kind: string; text: Msg; deal: Deal; ultimatum: boolean; counter: boolean; answer: boolean }[];
}

export interface VictoryView {
  progress: Progress;
  winner: Victory | null;
  humanAlive: boolean;
  ranking: { id: number; name: string; score: number }[];
  turnLimit: number;
}

/** Reason for a view; 'update' = another player has acted (online, only refresh). */
export type ViewReason = 'new' | 'load' | 'command' | 'turn' | 'handoff' | 'waiting' | 'update';

/** Messages main thread → simulation worker. */
export type ToWorker =
  | { type: 'newGame'; options: NewGameOptions }
  /** New game on a scenario map (file from the map editor). */
  | { type: 'newScenario'; data: string; options: NewGameOptions }
  | { type: 'command'; command: Command }
  | { type: 'endTurn' }
  | { type: 'save'; slot: string; label: string }
  | { type: 'load'; slot: string }
  | { type: 'listSaves' }
  /** Delete a local save game; answers with the new list (`saves`). */
  | { type: 'deleteSave'; slot: string }
  /** Load a save game from text (file import). */
  | { type: 'loadData'; data: string }
  /** Request the save game as text – current state or a saved slot (`slot`). */
  | { type: 'snapshot'; purpose: SnapshotPurpose; slot?: string }
  /** Development only: place a raider next to a tile. */
  | { type: 'debugRaider'; tile: number }
  /** Development only: send map layers without fog (key X). */
  | { type: 'debugReveal'; on: boolean }
  // Crash log (src/diag): the main thread's trail and heartbeat for the watchdog in the worker
  | { type: 'diagCrumb'; crumb: Crumb }
  | { type: 'diagBeat'; at: number; info: DiagInfo }
  | { type: 'diagReport'; kind: string; title: string; details: string };

/** One step of the trail (src/diag/trail.ts): begin/end bracket a piece of work, note is a single event. */
export interface Crumb {
  at: number;
  name: string;
  phase: 'begin' | 'end' | 'note';
  ms?: number;
}

/** Main thread state that the watchdog writes into a report. */
export interface DiagInfo {
  graphics: string;
  zoom: number;
  memoryMb: number | null;
  openPanels: string;
  selectedUnit: number;
  /** Tab in the background: the browser then throttles timers (heartbeat only about once a minute). */
  hidden: boolean;
  /** Frames drawn in the last second. */
  fps: number;
  /** Graphics card, canvas, pixel density. */
  gpu: string;
}

/** Messages simulation worker (or game server via src/net/backend.ts) → main thread. */
export type FromWorker =
  | { type: 'mapReady'; map: GameMap; options: NewGameOptions; genMs: number }
  | {
      type: 'view';
      view: GameView;
      moves: MoveEvent[];
      events: TurnEvent[];
      combats: CombatEvent[];
      reason: ViewReason;
      foundedCity?: number;
    }
  | { type: 'saves'; saves: SaveMeta[] }
  | { type: 'snapshot'; purpose: SnapshotPurpose; data: string; turn: number }
  | { type: 'notice'; msg: Msg; level: 'info' | 'error' }
  /** Only from the game server: seats, turn time, who is still moving. */
  | { type: 'session'; info: SessionInfo }
  // The worker's trail for reports written by the main thread (e.g. when the worker no longer responds)
  | { type: 'diagCrumb'; crumb: Crumb };

// --- Server game (server/, src/net/backend.ts) --------------------------------------------------------------------

/** Version of the server protocol; server and browser must match (otherwise reload the page). */
export const PROTOCOL_VERSION = 3;

/** Selectable turn times (seconds, 0 = none): short ones for games in one sitting, long ones for games over days. */
export const TURN_TIMES: readonly (readonly [number, string])[] = [
  [0, 'no time limit'], [60, '1 minute'], [120, '2 minutes'], [300, '5 minutes'], [600, '10 minutes'],
  [3600, '1 hour'], [12 * 3600, '12 hours'], [24 * 3600, '24 hours'], [72 * 3600, '3 days'],
];

/** A human's game action – the same for the local worker and the server. */
export type GameAction =
  | { type: 'command'; command: Command }
  | { type: 'endTurn' }
  /** Take back "End turn" while others are still moving (online only). */
  | { type: 'unendTurn' };

/** Seat in the lobby or in the running game. */
export interface SeatInfo {
  seat: number;
  name: string;
  connected: boolean;
  choice: SeatChoice;
  /** Turn ended (running game only). */
  ended?: boolean;
  /** The AI plays this seat (resigned or handed over by the creator). */
  ai?: boolean;
}

/** Lobby before the start, as a seat sees it. */
export interface LobbyView {
  gameId: string;
  /** Automatic deletion deadline if the lobby is not started (epoch ms). */
  expiresAt: number;
  /** Own seat. */
  seat: number;
  /** The creator (seat 0) may change settings and start. */
  creator: boolean;
  options: NewGameOptions;
  turnSeconds: number;
  seats: SeatInfo[];
}

/** Running server game: seats, turn time, who is still moving. */
export interface SessionInfo {
  gameId: string;
  seat: number;
  creator: boolean;
  turnSeconds: number;
  /** End of the turn time (ms since 1970), 0 = none. */
  deadline: number;
  seats: SeatInfo[];
}

/** Entry in "My games". */
export interface GameSummary {
  gameId: string;
  seat: number;
  status: 'lobby' | 'running' | 'finished';
  turn: number;
  /** The own seat still has to move. */
  yourTurn: boolean;
  /** Names of the players being waited for. */
  waitingFor: string[];
  deadline: number;
  /** Automatic deletion deadline for unstarted lobbies; 0 once started. */
  expiresAt: number;
  lastActivity: number;
  players: string[];
}

export interface ChatLine {
  seat: number;
  name: string;
  text: string;
  at: number;
}

/** Access data of a seat (stays in the browser, see src/net/identity.ts). */
export interface SeatKey {
  gameId: string;
  seat: number;
  token: string;
}

/** Messages browser → server. */
export type ClientMsg =
  | { t: 'hello'; protocol: number; version: string }
  | { t: 'games'; seats: SeatKey[] }
  | { t: 'create'; name: string; options: NewGameOptions; turnSeconds: number; choice: SeatChoice }
  | { t: 'join'; gameId: string; name: string }
  | ({ t: 'open' } & SeatKey)
  /** Leave the game (the connection stays, e.g. back to "My games"). */
  | { t: 'close' }
  /** Lobby: own name and choice; the creator also settings. */
  | { t: 'seat'; name?: string; choice: SeatChoice }
  | { t: 'settings'; options: NewGameOptions; turnSeconds: number }
  | { t: 'start' }
  | { t: 'act'; action: GameAction }
  | { t: 'chat'; text: string }
  /** Leave the seat to the AI permanently. */
  | { t: 'resign' }
  /** Creator: hand an absent seat over to the AI (the player can return). */
  | { t: 'handOver'; seat: number };

/** Difference of two views: typed arrays as changed positions, the rest complete. */
export interface ViewDelta {
  /** Path (e.g. "fog", "layers.road") → [positions, values]. */
  arrays: Record<string, [number[], number[]]>;
  rest: Omit<GameView, 'fog' | 'tileOwner' | 'layers' | 'history'>;
  /** Append-only history: only new entries travel after the initial full view. */
  history: { from: number; entries: GameView['history'] };
}

/** Messages server → browser. */
export type ServerMsg =
  | { t: 'welcome'; protocol: number; version: string }
  | { t: 'gameList'; games: GameSummary[] }
  /** Seat assigned (after create/join) – store the access data in the browser. */
  | ({ t: 'joined' } & SeatKey)
  | { t: 'lobby'; lobby: LobbyView }
  | { t: 'map'; map: GameMap; options: NewGameOptions }
  | {
      t: 'view';
      /** Complete view (first after map) or difference to the previous one. */
      full?: GameView;
      delta?: ViewDelta;
      moves: MoveEvent[];
      events: TurnEvent[];
      combats: CombatEvent[];
      reason: ViewReason;
      foundedCity?: number;
    }
  | { t: 'session'; info: SessionInfo }
  | { t: 'chat'; line: ChatLine }
  | { t: 'chatLog'; lines: ChatLine[] }
  | { t: 'notice'; msg: Msg; level: 'info' | 'error' }
  /** Game closed (end, resigned, error) – back to the overview. */
  | { t: 'closed'; reason: Msg }
  | { t: 'error'; code: 'version' | 'auth' | 'notFound' | 'full' | 'rate' | 'invalid' | 'state' | 'limit'; msg: Msg };

