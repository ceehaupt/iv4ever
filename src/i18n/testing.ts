import type { GameState, Player } from '../sim/game';
import { withLang } from './index';
import { type MsgContext, type NameParts, render } from './render';
import type { Msg } from './types';

/** Name parts of a simulation player (what the view sends to that player's browser, without fog). */
export function partsOf(p: Player): NameParts {
  return {
    id: p.id, name: p.name, slot: p.slot, user: p.user, peopleName: p.peopleName, numbered: p.numbered,
    aiTakeover: p.aiTakeover, barbarian: p.barbarian, human: p.human, ruler: p.ruler, leader: p.leaderName ?? p.persona?.leader,
  };
}

/** Message context from the full game state (tests, server logs). */
export function stateContext(state: GameState, viewer: number): MsgContext {
  return { viewer, player: (id) => (state.players[id] ? partsOf(state.players[id]) : undefined) };
}

/** English text of a message or event as `viewer` reads it – for tests that check messages. */
export function textOf(m: Msg | { msg: Msg }, state: GameState, viewer: number): string {
  const message = 'key' in m ? m : m.msg;
  return withLang('en', () => render(message, stateContext(state, viewer)));
}
