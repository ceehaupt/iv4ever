import type { Dict, Key } from './en';
import type { Msg, RawParams } from './types';

/**
 * Language-neutral message for the simulation, host and server: `msg('war.declared', { a: { player: 1 }, b: { player: 2 } })`.
 * Players and rule entries are passed as references; the browser renders them in its own language (render.ts).
 * Only types come from the language files, so this module carries no texts into the simulation.
 */
export type { Msg };

type ParamsOf<K extends Key> = Dict[K] extends (p: infer P) => string ? P : never;

export function msg<K extends Key>(key: K, ...params: Dict[K] extends string ? [] : [RawParams<ParamsOf<K>>]): Msg {
  return params[0] === undefined ? { key } : { key, params: params[0] as Msg['params'] };
}

/** Is it a message (and not, e.g., an old plain text from a save game)? */
export function isMsg(v: unknown): v is Msg {
  return typeof v === 'object' && v !== null && typeof (v as Msg).key === 'string';
}
