import { type MsgContext, NO_PLAYERS, render } from './render';
import type { Msg } from './types';

/**
 * Messages in the UI: main.ts sets the context of the current view (reader, players); panels call `say(msg)`.
 */
let context: MsgContext = NO_PLAYERS;

export function setMsgContext(c: MsgContext | null): void {
  context = c ?? NO_PLAYERS;
}

/** Message (from the simulation, worker or server) in the current language, players as the view knows them. */
export function say(m: Msg): string {
  return render(m, context);
}
