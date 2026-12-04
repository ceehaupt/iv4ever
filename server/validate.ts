import { CITY_STATE_COUNTS } from '../src/sim/rules/cityStates';
import type { BuildItem } from '../src/sim/city';
import type { Command } from '../src/sim/game';
import { type Proposal, type TradeItem, TRIBUTE_TURNS } from '../src/sim/diplomacy';
import { type GameAction, type NewGameOptions, type SeatChoice, TURN_TIMES } from '../src/protocol';
import { ALL_JOBS } from '../src/sim/work';
import { TECHS } from '../src/sim/rules/techs';
import { UNIT_TYPES } from '../src/sim/rules/units';
import { BUILDINGS } from '../src/sim/rules/buildings';
import { PROCESSES } from '../src/sim/rules/processes';
import { AWARDS } from '../src/sim/rules/veterancy';
import { DOCTRINES } from '../src/sim/rules/doctrines';
import { TENETS, type TenetKey } from '../src/sim/religion';
import { MAX_NAME_LENGTH, PERSONAS, PLAYER_COLOR_COUNT, cleanName, type Difficulty } from '../src/sim/rules/leaders';
import { MAP_SIZES } from '../src/sim/mapSizes';
import type { Climate, Elimination, MapScript, ResourceAmount, SeaLevel } from '../src/sim/mapgen';

/**
 * Validation of all input from the network. The server is authoritative: a malformed command must never reach the
 * simulation (it checks game rules, not data types). Each function returns a freshly built object without
 * foreign fields – or null.
 */

type Obj = Record<string, unknown>;

const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const MAX_ID = 2 ** 31 - 1;

function int(x: unknown, min: number, max: number): number | null {
  return typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max ? x : null;
}

const id = (x: unknown) => int(x, 0, MAX_ID);

function oneOf<T extends string>(x: unknown, values: readonly T[]): T | null {
  return typeof x === 'string' && (values as readonly string[]).includes(x) ? (x as T) : null;
}

function str(x: unknown, max: number): string | null {
  return typeof x === 'string' && x.length <= max ? x : null;
}

function buildItem(x: unknown): BuildItem | null {
  if (!isObj(x)) return null;
  const kind = oneOf(x.kind, ['unit', 'building', 'process'] as const);
  if (!kind) return null;
  const n = kind === 'unit' ? UNIT_TYPES.length : kind === 'process' ? PROCESSES.length : BUILDINGS.length;
  const i = int(x.id, 0, n - 1);
  return i === null ? null : { kind, id: i };
}

function tradeItems(x: unknown): TradeItem[] | null {
  if (!Array.isArray(x) || x.length > 32) return null;
  const out: TradeItem[] = [];
  for (const it of x) {
    if (!isObj(it)) return null;
    if (it.kind === 'gold') {
      const amount = int(it.amount, 0, 10_000_000);
      if (amount === null) return null;
      out.push({ kind: 'gold', amount });
    } else if (it.kind === 'tech') {
      const tech = int(it.tech, 0, TECHS.length - 1);
      if (tech === null) return null;
      out.push({ kind: 'tech', tech });
    } else if (it.kind === 'goldPerTurn') {
      const amount = int(it.amount, 1, 1_000_000);
      const turns = int(it.turns, 1, 100);
      if (amount === null || turns === null || !(TRIBUTE_TURNS as readonly number[]).includes(turns)) return null;
      out.push({ kind: 'goldPerTurn', amount, turns });
    } else if (it.kind === 'city') {
      const city = id(it.city);
      if (city === null) return null;
      out.push({ kind: 'city', city });
    } else return null;
  }
  return out;
}

function proposal(x: unknown): Proposal | null {
  if (!isObj(x)) return null;
  switch (x.kind) {
    case 'peace':
    case 'openBorders':
    case 'alliance':
      return { kind: x.kind };
    case 'demand': {
      const get = tradeItems(x.get);
      return get ? { kind: 'demand', get } : null;
    }
    case 'trade': {
      const give = tradeItems(x.give);
      const get = tradeItems(x.get);
      return give && get ? { kind: 'trade', give, get } : null;
    }
    case 'deal': {
      const give = tradeItems(x.give);
      const get = tradeItems(x.get);
      if (!give || !get) return null;
      const flags = ['peace', 'openBorders', 'alliance', 'ultimatum', 'request'] as const;
      if (flags.some((f) => x[f] !== undefined && typeof x[f] !== 'boolean')) return null;
      const d: Proposal = { kind: 'deal', give, get };
      for (const f of flags) if (x[f]) d[f] = true;
      return d;
    }
    default:
      return null;
  }
}

/** Validate a command; `tiles` = tiles of the map, `players` = number of players (including raiders). */
export function validCommand(x: unknown, tiles: number, players: number): Command | null {
  if (!isObj(x) || typeof x.type !== 'string') return null;
  const unit = id(x.unit);
  const city = id(x.city);
  const tile = int(x.target, 0, tiles - 1);
  const civ = int(x.target, 0, players - 1);
  switch (x.type) {
    case 'fortify':
    case 'skip':
    case 'sentry':
    case 'wake':
    case 'explore':
    case 'automate':
    case 'disband':
    case 'found':
    case 'load':
    case 'spreadReligion':
    case 'establishRoute':
    case 'pillage':
    case 'upgrade':
      return unit === null ? null : { type: x.type, unit };
    case 'move':
    case 'attack':
    case 'airStrike':
    case 'rebase':
      return unit === null || tile === null ? null : { type: x.type, unit, target: tile };
    case 'build': {
      const item = buildItem(x.item);
      return city === null || !item || typeof x.append !== 'boolean' ? null : { type: 'build', city, item, append: x.append };
    }
    case 'unqueue': {
      const index = int(x.index, 0, 1000);
      return city === null || index === null ? null : { type: 'unqueue', city, index };
    }
    case 'toggleTile': {
      const t = int(x.tile, 0, tiles - 1);
      return city === null || t === null ? null : { type: 'toggleTile', city, tile: t };
    }
    case 'setRate': {
      const rate = int(x.rate, 0, 100);
      return rate === null ? null : { type: 'setRate', rate };
    }
    case 'work': {
      const job = oneOf(x.job, ALL_JOBS);
      return unit === null || !job ? null : { type: 'work', unit, job };
    }
    case 'research': {
      const tech = int(x.tech, 0, TECHS.length - 1);
      return tech === null ? null : { type: 'research', tech };
    }
    case 'award': {
      const award = int(x.award, 0, AWARDS.length - 1);
      return unit === null || award === null ? null : { type: 'award', unit, award };
    }
    case 'declareWar':
    case 'cancelAlliance':
      return civ === null ? null : { type: x.type, target: civ };
    case 'giftGold': {
      const amount = int(x.amount, 1, 1_000_000);
      return civ === null || amount === null ? null : { type: 'giftGold', target: civ, amount };
    }
    case 'propose': {
      const p = proposal(x.proposal);
      return civ === null || !p ? null : { type: 'propose', target: civ, proposal: p };
    }
    case 'respond': {
      const pid = id(x.proposal);
      if (pid === null || typeof x.accept !== 'boolean') return null;
      if (x.counter === undefined) return { type: 'respond', proposal: pid, accept: x.accept };
      const counter = proposal(x.counter);
      return counter && !x.accept ? { type: 'respond', proposal: pid, accept: false, counter } : null;
    }
    case 'foundReligion': {
      const tenet = oneOf<TenetKey>(x.tenet, TENETS.map((t) => t.key));
      return tenet ? { type: 'foundReligion', tenet } : null;
    }
    case 'setDoctrine': {
      const doctrine = int(x.doctrine, 0, DOCTRINES.length - 1);
      return doctrine === null ? null : { type: 'setDoctrine', doctrine };
    }
    default:
      return null;
  }
}

export function validAction(x: unknown, tiles: number, players: number): GameAction | null {
  if (!isObj(x)) return null;
  if (x.type === 'endTurn' || x.type === 'unendTurn') return { type: x.type };
  if (x.type !== 'command') return null;
  const command = validCommand(x.command, tiles, players);
  return command ? { type: 'command', command } : null;
}

/** Name of a player (lobby, chat): sanitized, never empty. */
export function validName(x: unknown): string | null {
  return cleanName(str(x, 200) ?? undefined) ?? null;
}

export function validSeatChoice(x: unknown): SeatChoice | null {
  if (!isObj(x)) return null;
  const out: SeatChoice = {};
  if (x.leader !== undefined) {
    const v = int(x.leader, 0, PERSONAS.length - 1);
    if (v === null) return null;
    out.leader = v;
  }
  if (x.ruler !== undefined) {
    const v = int(x.ruler, 0, 15);
    if (v === null) return null;
    out.ruler = v;
  }
  if (x.color !== undefined) {
    const v = int(x.color, 0, PLAYER_COLOR_COUNT - 1);
    if (v === null) return null;
    out.color = v;
  }
  for (const k of ['leaderName', 'peopleName'] as const) {
    if (x[k] === undefined) continue;
    const v = str(x[k], MAX_NAME_LENGTH * 4);
    if (v === null) return null;
    const clean = cleanName(v);
    if (clean) out[k] = clean;
  }
  return out;
}

const SCRIPTS: readonly MapScript[] = ['continents', 'pangaea', 'archipelago'];
const SEA: readonly SeaLevel[] = ['low', 'normal', 'high'];
const CLIMATES: readonly Climate[] = ['cool', 'temperate', 'warm'];
const RESOURCE_AMOUNTS: readonly ResourceAmount[] = ['low', 'normal', 'high'];
const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard', 'expert'];
const ELIMINATION: readonly Elimination[] = ['cities', 'units'];

/** Settings of a new server game. The server sets seed, mode and seats itself. */
export function validOptions(x: unknown): NewGameOptions | null {
  if (!isObj(x)) return null;
  const size = MAP_SIZES.find((s) => s.width === x.width && s.height === x.height);
  if (!size) return null;
  const players = int(x.players, 2, size.players);
  const script = oneOf(x.script, SCRIPTS);
  const seaLevel = oneOf(x.seaLevel, SEA);
  const climate = oneOf(x.climate, CLIMATES);
  const resources = x.resources === undefined ? 'normal' : oneOf(x.resources, RESOURCE_AMOUNTS);
  const difficulty = oneOf(x.difficulty, DIFFICULTIES);
  const elimination = x.elimination === undefined ? 'cities' : oneOf(x.elimination, ELIMINATION);
  const cityStates = x.cityStates === undefined || x.cityStates === 0 ? 0 : CITY_STATE_COUNTS.includes(x.cityStates as number) ? x.cityStates as number : null;
  if (players === null || !script || !seaLevel || !climate || !resources || !difficulty || !elimination || cityStates === null) return null;
  return {
    width: size.width, height: size.height, seed: 0, players, script, seaLevel, climate, resources, difficulty, elimination, mode: 'online',
    ...(cityStates ? { cityStates } : {}),
  };
}

export function validTurnSeconds(x: unknown): number | null {
  return typeof x === 'number' && TURN_TIMES.some(([s]) => s === x) ? x : null;
}

/** Game ID (8 characters from the code alphabet). */
export function validGameId(x: unknown): string | null {
  return typeof x === 'string' && /^[A-HJ-NP-Z2-9]{8}$/.test(x) ? x : null;
}

export function validToken(x: unknown): string | null {
  return typeof x === 'string' && /^[0-9a-f]{32}$/.test(x) ? x : null;
}
