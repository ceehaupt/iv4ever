import type { ClientMsg, ServerMsg } from '../protocol';
import { typedReplacer, typedReviver } from '../sim/saveCodec';

/** Messages between server and browser: JSON, typed arrays as Base64 (like save games). */
export function encodeWire(msg: ClientMsg | ServerMsg): string {
  return JSON.stringify(msg, typedReplacer);
}

export function decodeWire<T extends ClientMsg | ServerMsg>(text: string): T {
  return JSON.parse(text, typedReviver) as T;
}
