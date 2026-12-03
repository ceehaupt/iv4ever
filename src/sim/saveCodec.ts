import { msg } from '../i18n/msg';
import { SaveError } from './save';
// Save game ⇄ text (JSON with Base64 for typed arrays): save files of the server, export/import as a file,
// crash reports. Runs in the browser, in the worker and in Node.
import type { SaveData } from './save';

const TYPED = { Uint8Array, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array } as const;
type TypedName = keyof typeof TYPED;

/** File format identifier (first line of the JSON). */
export const SAVE_FILE_KIND = 'iv4ever-save';

export function toBase64(bytes: Uint8Array): string {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}

export function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** JSON replacer: typed arrays as {__typed, b64} (also for the messages between server and browser). */
export function typedReplacer(_key: string, value: unknown): unknown {
  if (ArrayBuffer.isView(value) && !(value instanceof DataView)) {
    const name = value.constructor.name as TypedName;
    if (!(name in TYPED)) throw new Error(`Unknown array type ${name}`);
    const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    return { __typed: name, b64: toBase64(bytes) };
  }
  return value;
}

/** Counterpart of typedReplacer. */
export function typedReviver(_key: string, value: unknown): unknown {
  if (value && typeof value === 'object' && '__typed' in value && 'b64' in value) {
    const { __typed, b64 } = value as { __typed: TypedName; b64: string };
    const Ctor = TYPED[__typed];
    if (!Ctor) throw new Error(`Unknown array type ${__typed}`);
    const bytes = fromBase64(b64);
    return new Ctor(bytes.buffer as ArrayBuffer, 0, bytes.byteLength / Ctor.BYTES_PER_ELEMENT);
  }
  return value;
}

export function encodeSave(data: SaveData): string {
  return JSON.stringify({ kind: SAVE_FILE_KIND, data }, typedReplacer);
}

export function decodeSave(text: string): SaveData {
  const parsed = JSON.parse(text, typedReviver) as { kind?: string; data?: SaveData };
  if (parsed?.kind !== SAVE_FILE_KIND || !parsed.data) throw new SaveError(msg('save.notSaveFile'));
  return parsed.data;
}
