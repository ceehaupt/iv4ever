import type { TenetKey } from '../sim/religion';
import type { JobKind } from '../sim/rules/improvements';
import type { TraitKey } from '../sim/rules/traits';
import type { UnitClass } from '../sim/rules/units';
import { t, tUnchecked } from './index';
import * as R from './rules';
import type { Msg, RawValue } from './types';

/**
 * Display of players and messages in the reader's language. Players are composed from parts (civilization by slot,
 * user name, numbering, AI takeover), so "Romans" becomes "Römer" for a German reader.
 */
export interface NameParts {
  id: number;
  /** Composed name from the simulation (English; fallback for old save games without the parts). */
  name: string;
  barbarian?: boolean;
  /** Not met yet (the view hides who it is). */
  unknown?: boolean;
  slot?: number;
  /** Name of the human (online / named hotseat seats). */
  user?: string;
  /** Custom name of the civilization. */
  peopleName?: string;
  /** Hotseat without names: "Player 2 (Romans)". */
  numbered?: boolean;
  /** The AI plays this human's civilization. */
  aiTakeover?: boolean;
  human?: boolean;
  /** Leader within the civilization (for the leader's name). */
  ruler?: number;
  /** Leader name as sent: a human's custom name, otherwise the (English) persona name. */
  leader?: string;
}

/** Leader of a player in the reader's language (a human's custom name stays). */
export function leaderOfName(p: NameParts): string {
  if (p.unknown || p.barbarian) return '';
  if (p.human && p.leader) return p.leader;
  if (p.slot !== undefined) return R.leaderName(p.slot, p.ruler ?? 0);
  return p.leader ?? '';
}

export function displayName(p: NameParts): string {
  if (p.barbarian) return t('player.raiders');
  // Not met yet: a human's (public) lobby name, otherwise "Unknown civilization".
  if (p.unknown) return p.user ?? t('player.unknown');
  const people = p.peopleName ?? (p.slot !== undefined ? R.peopleName(p.slot) : undefined);
  // Old save games without the parts: the stored (English) name.
  if (people === undefined) return p.name;
  const base = p.user ? t('player.userPeople', { user: p.user, people })
    : p.numbered ? t('player.numbered', { n: p.id + 1, people })
      : people;
  return p.aiTakeover ? t('player.aiTakeover', { name: base }) : base;
}

/** Who reads a message and how players are named. */
export interface MsgContext {
  /** Reader (for "you"); -1 = nobody (spectator, server log). */
  viewer: number;
  player(id: number): NameParts | undefined;
}

/** Message in the current language. */
export function render(m: Msg, ctx: MsgContext): string {
  if (!m.params) return tUnchecked(m.key);
  const params: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(m.params)) params[k] = resolve(v, ctx);
  return tUnchecked(m.key, params);
}

/** Context without players (texts from the server outside a game). */
export const NO_PLAYERS: MsgContext = { viewer: -1, player: () => undefined };

function resolve(v: RawValue, ctx: MsgContext): unknown {
  if (typeof v !== 'object' || v === null) return v;
  if ('player' in v) {
    const p = ctx.player(v.player);
    return { name: p ? displayName(p) : '?', you: v.player === ctx.viewer && ctx.viewer >= 0, leader: p ? leaderOfName(p) : '' };
  }
  if ('msg' in v) return render(v.msg, ctx);
  if ('unit' in v) return R.unitName(v.unit);
  if ('building' in v) return R.buildingName(v.building);
  if ('tech' in v) return R.techName(v.tech);
  if ('resource' in v) return R.resourceName(v.resource);
  if ('doctrine' in v) return R.doctrineName(v.doctrine);
  if ('improvement' in v) return R.improvementName(v.improvement);
  if ('terrain' in v) return R.terrainName(v.terrain);
  if ('feature' in v) return R.featureName(v.feature);
  if ('people' in v) return R.peopleName(v.people);
  if ('award' in v) return R.awardName(v.award);
  if ('rank' in v) return R.rankName(v.rank);
  if ('era' in v) return R.eraName(v.era);
  if ('job' in v) return R.jobName(v.job as JobKind);
  if ('cls' in v) return R.className(v.cls as UnitClass);
  if ('tenet' in v) return R.tenetName(v.tenet as TenetKey);
  if ('trait' in v) return R.traitName(v.trait as TraitKey);
  if ('leaderOf' in v) {
    const p = ctx.player(v.leaderOf);
    return p ? leaderOfName(p) : '';
  }
  return '?';
}
