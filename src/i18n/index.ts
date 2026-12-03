import { de } from './de';
import { type Dict, en, type Key } from './en';
import type { Translation } from './types';

/**
 * Translation: `t('key', params)` returns the text in the current language. English (`en/`) is the source, German
 * (`de/`) must have every key with the same parameters (type check) – see docs/I18N.md.
 */
export type { Dict, Key };
export type Lang = 'en' | 'de';

/** Selectable languages, named in their own language. */
export const LANGS: readonly { id: Lang; name: string }[] = [
  { id: 'en', name: 'English' },
  { id: 'de', name: 'Deutsch' },
];

/** Storage of the chosen language (also read by the map editor, which has no settings panel). */
export const LANG_STORAGE = 'iv4ever.lang';

const DICTS: Record<Lang, Translation<Dict>> = { en, de };

const isLang = (v: unknown): v is Lang => v === 'en' || v === 'de';

/** Browser parts used here (typed locally: the game server compiles without DOM types). */
interface BrowserLike {
  localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void };
  navigator: { language?: string; languages?: readonly string[] };
}
const browser = (): BrowserLike | undefined => (globalThis as { window?: BrowserLike }).window;

/** Chosen language, otherwise the browser's; in Node (server, tests) always English. */
export function detectLang(): Lang {
  const w = browser();
  if (!w) return 'en';
  try {
    const stored = w.localStorage.getItem(LANG_STORAGE);
    if (isLang(stored)) return stored;
  } catch {
    // storage blocked (privacy mode)
  }
  for (const l of w.navigator.languages ?? [w.navigator.language ?? '']) {
    const base = l.slice(0, 2).toLowerCase();
    if (isLang(base)) return base;
  }
  return 'en';
}

let current: Lang = detectLang();

export function lang(): Lang {
  return current;
}

/** Switch the language for the rest of this page (UI already shown keeps its texts – the game reloads, see main.ts). */
export function setLang(l: Lang, remember = true): void {
  current = l;
  const w = browser();
  if (!remember || !w) return;
  try {
    w.localStorage.setItem(LANG_STORAGE, l);
  } catch {
    // not remembered
  }
}

/** Run `fn` with a fixed language (generated docs are always English). */
export function withLang<T>(l: Lang, fn: () => T): T {
  const before = current;
  current = l;
  try {
    return fn();
  } finally {
    current = before;
  }
}

type ParamsOf<K extends Key> = Dict[K] extends (p: infer P) => string ? P : never;
type Args<K extends Key> = Dict[K] extends string ? [] : [ParamsOf<K>];

/** Text for `key` in the current language. */
export function t<K extends Key>(key: K, ...args: Args<K>): string {
  return lookup(key, args[0]);
}

/** Like `t` for keys only known at runtime (messages from the server); unknown keys come back as the key. */
export function tUnchecked(key: string, params?: unknown): string {
  return lookup(key as Key, params);
}

/** Is `key` known (in English)? */
export function hasKey(key: string): key is Key {
  return Object.hasOwn(en, key);
}

function lookup(key: Key, params: unknown): string {
  const entry = (DICTS[current] as Record<string, unknown>)[key] ?? (en as Record<string, unknown>)[key];
  if (entry === undefined) return key;
  return typeof entry === 'function' ? (entry as (p: unknown) => string)(params) : (entry as string);
}

/** Locale for Intl (dates, numbers). */
export function locale(): string {
  return current === 'de' ? 'de-DE' : 'en-GB';
}

const numberFormats = new Map<string, Intl.NumberFormat>();

/** Number in the current language (thousands separator). */
export function fmtNum(n: number, options?: Intl.NumberFormatOptions): string {
  const id = `${current}:${JSON.stringify(options ?? {})}`;
  let f = numberFormats.get(id);
  if (!f) numberFormats.set(id, (f = new Intl.NumberFormat(locale(), options)));
  return f.format(n);
}

/** Date and time in the current language. */
export function fmtDate(at: number | Date, options: Intl.DateTimeFormatOptions = { dateStyle: 'short', timeStyle: 'short' }): string {
  return new Intl.DateTimeFormat(locale(), options).format(at);
}
