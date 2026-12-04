import type { CityStateData } from './cityStates';
import { isMsg, type Msg, msg } from '../i18n/msg';
import type { Religion } from './religion';
import { MEMORY_FIELDS, type PlayerMemory } from './memory';
import { assignTiles, type City, type HistoryEvent, recomputeOwnership } from './city';
import type { Camp } from './barbarians';
import { createDiplomacy, type Diplomacy } from './diplomacy';
import type { Victory } from './victory';
import { DEFAULT_RATE, type GameState, newPlayer, refreshVision, type TradeRoute, type Unit } from './game';
import { DEFAULT_DOCTRINES } from './rules/doctrines';
import { TECHS } from './rules/techs';
import { type Persona, personaFor, personaOf } from './rules/leaders';
import type { GameMap } from './map';
import type { MapGenOptions } from './mapgen';
import { Rng } from './rng';
import { migrateLegacyUnit } from './veterancy';

/**
 * Save format. On incompatible changes, increase SAVE_VERSION and add an upgrade in migrate().
 * Derived data (vision, tile ownership) is not saved but recomputed on load.
 *
 * Versions:
 * 1 – M2: map, players (exploration), units
 * 2 – M3: cities, gold/research/tax rate per player
 * 3 – M4: technologies, research goal, improvements/roads, worker jobs; movement ×2 (MOVE_SCALE 12)
 * 4 – M5: hit points/experience/promotions, raiders (own player) and camps
 * 5 – M7: diplomacy (relations, memory, offers), winner
 * 6 – M8: doctrines and upheaval per player, trade routes
 * 7 – Environment: pollution per tile
 * 8 – Religion: religions, faith per player (city religion is stored in the cities)
 * 9 – Ranks and awards instead of promotions (level, open picks, awards, deeds per unit)
 * 10 – Leader choice per civilization
 * 11 – Humans' memory of tiles in the fog (if missing, it is created on loading from the explored tiles)
 * 12 – Name parts per player (user, custom civilization name, numbering, AI takeover) for names in the reader's language
 * 13 – Tribal villages (older games continue without any)
 * 14 – Recipient-specific event history (older games start recording upon loading)
 * 15 – Conversions in the build list (build item kind "process"; older games have none)
 * 16 – City-states (players with `cityState`: kind, influence, ally, quest; older games have none)
 * 17 – Negotiation: running tribute payments (`diplomacy.treaties`; older games have none), deals with cities
 */
export const SAVE_VERSION = 17;

interface SavedPlayer {
  id: number;
  name: string;
  human: boolean;
  alive: boolean;
  explored: Uint8Array;
  gold: number;
  research: number;
  rate: number;
  techs: Uint8Array;
  goal: number;
  barbarian?: boolean;
  persona?: Persona;
  doctrines: number[];
  upheaval: number;
  faith?: number;
  foundedCity?: boolean;
  slot?: number;
  ruler?: number;
  color?: number;
  leaderName?: string;
  user?: string;
  peopleName?: string;
  numbered?: boolean;
  aiTakeover?: boolean;
  memory?: PlayerMemory;
  cityState?: CityStateData;
}

export interface SaveData {
  history: HistoryEvent[];
  version: number;
  turn: number;
  options: MapGenOptions;
  starts: number[];
  map: GameMap;
  players: SavedPlayer[];
  units: Unit[];
  nextUnitId: number;
  cities: City[];
  nextCityId: number;
  jobs: Record<string, number>;
  barbarian: number;
  camps: Camp[];
  villages: number[];
  diplomacy: Diplomacy;
  winner: Victory | null;
  routes: TradeRoute[];
  religions: Religion[];
  rngState: number;
}

export interface SaveMeta {
  slot: string;
  label: string;
  turn: number;
  savedAt: number;
  mapLabel: string;
  /** Civilization of the (first) human player as slot in PERSONAS – for the emblem; missing in older save games. */
  people?: number;
  /** Their color (slot in the player palette). */
  color?: number;
  /** Their leader (index in PERSONAS[people].leaders) – for the leader portrait; missing = first. */
  ruler?: number;
}

export function toSaveData(s: GameState): SaveData {
  return {
    version: SAVE_VERSION,
    history: structuredClone(s.history),
    turn: s.turn,
    options: { ...s.options },
    starts: s.starts.slice(),
    map: {
      width: s.map.width,
      height: s.map.height,
      wrapX: s.map.wrapX,
      seed: s.map.seed,
      terrain: s.map.terrain.slice(),
      relief: s.map.relief.slice(),
      feature: s.map.feature.slice(),
      resource: s.map.resource.slice(),
      river: s.map.river.slice(),
      improvement: s.map.improvement.slice(),
      road: s.map.road.slice(),
      pollution: s.map.pollution.slice(),
    },
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      human: p.human,
      alive: p.alive,
      explored: p.explored.slice(),
      gold: p.gold,
      research: p.research,
      rate: p.rate,
      techs: p.techs.slice(),
      goal: p.goal,
      ...(p.barbarian ? { barbarian: true } : {}),
      ...(p.persona ? { persona: { ...p.persona } } : {}),
      doctrines: p.doctrines.slice(),
      upheaval: p.upheaval,
      faith: p.faith ?? 0,
      ...(p.foundedCity ? { foundedCity: true } : {}),
      ...(p.slot !== undefined ? { slot: p.slot } : {}),
      ...(p.ruler !== undefined ? { ruler: p.ruler } : {}),
      ...(p.color !== undefined ? { color: p.color } : {}),
      ...(p.leaderName ? { leaderName: p.leaderName } : {}),
      ...(p.user ? { user: p.user } : {}),
      ...(p.peopleName ? { peopleName: p.peopleName } : {}),
      ...(p.numbered ? { numbered: true } : {}),
      ...(p.aiTakeover ? { aiTakeover: true } : {}),
      ...(p.memory ? { memory: cloneMemory(p.memory) } : {}),
      ...(p.cityState ? { cityState: structuredClone(p.cityState) } : {}),
    })),
    units: s.units.map((u) => ({ ...u, path: u.path ? u.path.slice() : null, awards: u.awards.slice(), deeds: u.deeds.slice(), exploreSeen: u.exploreSeen?.slice() })),
    nextUnitId: s.nextUnitId,
    cities: s.cities.map((c) => structuredClone(c)),
    nextCityId: s.nextCityId,
    jobs: { ...s.jobs },
    barbarian: s.barbarian,
    camps: s.camps.map((c) => ({ ...c })),
    villages: s.villages.slice(),
    diplomacy: structuredClone(s.diplomacy),
    winner: s.winner ? { ...s.winner } : null,
    routes: s.routes.map((r) => ({ ...r })),
    religions: s.religions.map((r) => ({ ...r })),
    rngState: s.rng.getState(),
  };
}

/** Save game cannot be loaded; `msg` is shown to the player in their language. */
export class SaveError extends Error {
  constructor(readonly msg: Msg) {
    super(msg.key);
  }
}

/** Bring older save games up to the current format. */
function migrate(d: SaveData): SaveData {
  if (d.version === 1) {
    d = {
      ...d,
      version: 2,
      cities: [],
      nextCityId: 1,
      players: d.players.map((p) => ({ ...p, gold: 0, research: 0, rate: DEFAULT_RATE })),
    };
  }
  if (d.version === 2) {
    const n = d.map.width * d.map.height;
    const road = new Uint8Array(n);
    for (const c of d.cities) road[c.tile] = 1;
    d = {
      ...d,
      version: 3,
      map: { ...d.map, improvement: new Uint8Array(n), road },
      players: d.players.map((p) => ({ ...p, techs: new Uint8Array(TECHS.length), goal: -1 })),
      // Movement points were switched from sixths to twelfths.
      units: d.units.map((u) => ({ ...u, moves: u.moves * 2 })),
      jobs: {},
    };
  }
  if (d.version === 3) {
    const n = d.map.width * d.map.height;
    const barbarian = d.players.length;
    const { visible: _v, ...barb } = newPlayer(barbarian, n, 'Raiders', false);
    d = {
      ...d,
      version: 4,
      players: [...d.players, { ...barb, barbarian: true }],
      units: d.units.map((u) => ({ ...u, hp: 100, xp: 0, promotions: [], acted: false })),
      barbarian,
      camps: [],
    };
  }
  if (d.version === 4) {
    d = { ...d, version: 5, diplomacy: createDiplomacy(), winner: null };
  }
  if (d.version === 5) {
    d = {
      ...d,
      version: 6,
      routes: [],
      players: d.players.map((p) => ({ ...p, doctrines: [DEFAULT_DOCTRINES.gov, DEFAULT_DOCTRINES.econ, DEFAULT_DOCTRINES.society], upheaval: 0 })),
    };
  }
  if (d.version === 6) {
    d = { ...d, version: 7, map: { ...d.map, pollution: new Uint8Array(d.map.width * d.map.height) } };
  }
  if (d.version === 7) {
    d = { ...d, version: 8, religions: [], players: d.players.map((p) => ({ ...p, faith: 0 })) };
  }
  if (d.version === 8) {
    const units = d.units.map((u) => ({ ...u }));
    for (const u of units) migrateLegacyUnit(u);
    d = { ...d, version: 9, units };
  }
  if (d.version === 9) {
    // Leader choice: a missing leader = the civilization's first (exactly the previous one) – nothing to convert.
    d = { ...d, version: 10 };
  }
  // 10 → 11: the memory is optional and is created on loading (refreshVision) from the explored tiles.
  if (d.version === 10) d = { ...d, version: 11 };
  if (d.version === 11) d = { ...d, version: 12, players: d.players.map(nameParts) };
  // 12 → 13: villages are only placed in new games.
  if (d.version === 12) d = { ...d, version: 13, villages: [] };
  // Also accept development saves that introduced history as version 13 before villages were merged.
  if (d.version === 13) d = { ...d, version: 14, history: d.history ?? [], villages: d.villages ?? [] };
  // 14 → 15: conversions are a new build item kind; older build lists contain none.
  if (d.version === 14) d = { ...d, version: 15 };
  // 15 → 16: city-states only exist in new games.
  if (d.version === 15) d = { ...d, version: 16 };
  // 16 → 17: no tribute running yet.
  if (d.version === 16) d = { ...d, version: 17, diplomacy: { ...d.diplomacy, treaties: d.diplomacy.treaties ?? [] } };
  return d;
}

/** 11 → 12: recover the name parts from the composed English name (humans, and humans the AI took over). */
function nameParts(p: SavedPlayer): SavedPlayer {
  if (p.barbarian) return p;
  let name = p.name;
  const aiTakeover = !p.human && / \(AI\)$/.test(name);
  if (aiTakeover) name = name.replace(/ \(AI\)$/, '');
  if (!p.human && !aiTakeover) return p;
  let people = name;
  let user: string | undefined;
  let numbered = false;
  const m = /^(.+) \(([^()]+)\)$/.exec(name);
  if (m) {
    people = m[2];
    if (/^Player \d+$/.test(m[1])) numbered = true;
    else user = m[1];
  }
  const standard = p.slot !== undefined ? personaOf(p.slot, p.ruler ?? 0).people : undefined;
  return {
    ...p,
    ...(user ? { user } : {}),
    ...(people !== standard ? { peopleName: people } : {}),
    ...(numbered ? { numbered: true } : {}),
    ...(aiTakeover ? { aiTakeover: true } : {}),
  };
}

function cloneMemory(m: PlayerMemory): PlayerMemory {
  return {
    terrain: m.terrain.slice(), feature: m.feature.slice(), improvement: m.improvement.slice(), road: m.road.slice(),
    pollution: m.pollution.slice(), owner: m.owner.slice(), cities: structuredClone(m.cities), camps: m.camps.slice(),
    villages: (m.villages ?? []).slice(),
  };
}

function validMemory(m: PlayerMemory, n: number): boolean {
  return MEMORY_FIELDS.every((f) => m[f] instanceof Uint8Array && m[f].length === n) &&
    m.owner instanceof Int16Array && m.owner.length === n && typeof m.cities === 'object' && Array.isArray(m.camps);
}

function padTechs(t: Uint8Array): Uint8Array {
  if (t.length >= TECHS.length) return t;
  const out = new Uint8Array(TECHS.length);
  out.set(t);
  return out;
}

export function fromSaveData(raw: SaveData): GameState {
  if (!raw || typeof raw !== 'object') throw new SaveError(msg('save.corrupted'));
  if (typeof raw.version !== 'number' || raw.version < 1 || raw.version > SAVE_VERSION) {
    throw new SaveError(
      typeof raw.version === 'number' && raw.version > SAVE_VERSION
        ? msg('save.newer', { version: raw.version, max: SAVE_VERSION })
        : msg('save.unsupported', { version: String(raw.version), max: SAVE_VERSION }),
    );
  }
  const d = migrate(raw);
  const n = d.map.width * d.map.height;
  if (!Array.isArray(d.history) || d.history.some((e) => !e || !isMsg(e.msg) ||
    !Number.isInteger(e.turn) || !Number.isInteger(e.player) || e.player < 0 || e.player >= d.players.length ||
    !Number.isInteger(e.tile) || e.tile < -1 || e.tile >= n)) throw new SaveError(msg('save.corrupted'));
  for (const key of ['terrain', 'relief', 'feature', 'resource', 'river', 'improvement', 'road', 'pollution'] as const) {
    if (!(d.map[key] instanceof Uint8Array) || d.map[key].length !== n) throw new SaveError(msg('save.mapCorrupted'));
  }
  const state: GameState = {
    history: structuredClone(d.history ?? []),
    turn: d.turn,
    map: d.map,
    options: d.options,
    starts: d.starts,
    // New technologies are appended: older saves get longer arrays (unknown = 0).
    // foundedCity is missing in older saves: whoever currently owns a city had one.
    players: d.players.map((p) => ({
      ...p, techs: padTechs(p.techs), visible: new Uint8Array(n),
      foundedCity: p.foundedCity || d.cities.some((c) => c.owner === p.id),
      // Discard a damaged or mismatching memory – it is then created anew.
      memory: p.memory && validMemory(p.memory, n) ? p.memory : undefined,
    })),
    units: d.units,
    nextUnitId: d.nextUnitId,
    cities: d.cities,
    nextCityId: d.nextCityId,
    jobs: d.jobs,
    barbarian: d.barbarian,
    camps: d.camps,
    villages: d.villages,
    diplomacy: d.diplomacy,
    winner: d.winner,
    routes: d.routes,
    religions: d.religions,
    tileOwner: new Int16Array(n).fill(-1),
    tileCity: new Int32Array(n).fill(-1),
    rng: Rng.fromState(d.rngState),
  };
  // Retrofit older saves without an AI personality.
  for (const p of state.players) {
    if (!p.human && !p.barbarian && !p.cityState && !p.persona) p.persona = p.slot !== undefined ? personaOf(p.slot, p.ruler ?? 0) : personaFor(d.options.seed, p.id - 1);
  }
  recomputeOwnership(state);
  for (const c of state.cities) assignTiles(state, c);
  // Vision is not saved: recompute it, otherwise the AI would be blind in the first turn after loading.
  for (const p of state.players) refreshVision(state, p.id);
  return state;
}
