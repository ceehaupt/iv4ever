import type { ClientMsg, ServerMsg } from '../protocol';
import { typedReplacer, typedReviver } from '../sim/saveCodec';

/** Nachrichten zwischen Server und Browser: JSON, typisierte Arrays als Base64 (wie Spielstände). */
export function encodeWire(msg: ClientMsg | ServerMsg): string {
  return JSON.stringify(msg, typedReplacer);
}

export function decodeWire<T extends ClientMsg | ServerMsg>(text: string): T {
  return JSON.parse(text, typedReviver) as T;
}
