/**
 * Types shared by the language files, the message constructor (`msg.ts`, used by the simulation) and the renderer.
 * Kept free of runtime code so `src/sim` can import it as types only.
 */

declare const brand: unique symbol;

/** Kinds of rule references a message can carry; the value is the ID type the simulation passes. */
export interface RefKinds {
  unit: number;
  building: number;
  tech: number;
  resource: number;
  doctrine: number;
  improvement: number;
  terrain: number;
  feature: number;
  /** Civilization (slot in PERSONAS). */
  people: number;
  award: number;
  rank: number;
  era: number;
  /** Job kind of a worker (rules/improvements.ts JobKind). */
  job: string;
  /** Unit class (rules/units.ts UnitClass). */
  cls: string;
  /** Religious tenet (TenetKey). */
  tenet: string;
  /** Leader trait (TraitKey). */
  trait: string;
  /** Leader of a player (by player ID): custom name, otherwise the leader's name in the reader's language. */
  leaderOf: number;
}

/** A localized rule name inside a message function (e.g. the unit's name in the reader's language). */
export type Ref<K extends keyof RefKinds> = string & { readonly [brand]: K };

/** A player inside a message function: name in the reader's language, and whether the reader is that player. */
export interface PlayerArg {
  readonly name: string;
  readonly you: boolean;
  /** Localized leader name, when known; use for personal diplomatic statements. */
  readonly leader?: string;
  readonly [brand]: 'player';
}

/** A nested message, already rendered in the reader's language. */
export type Text = string & { readonly [brand]: 'text' };

/** Value of a message parameter as the simulation/server sends it (JSON-safe). */
export type RawValue =
  | string
  | number
  | boolean
  | { player: number }
  | { msg: Msg }
  | { [K in keyof RefKinds]: { [P in K]: RefKinds[K] } }[keyof RefKinds];

/**
 * Language-neutral message: created by the simulation, host and server, rendered by the browser in its own language
 * (`render.ts`). `key` is a key of the language files.
 */
export interface Msg {
  key: string;
  params?: Record<string, RawValue>;
}

/** Parameter type the simulation passes for a parameter the language file receives as `T`. */
export type RawOf<T> =
  T extends PlayerArg ? { player: number }
    : T extends Text ? { msg: Msg }
      : T extends Ref<infer K> ? { [P in K]: RefKinds[K] }
        : T;

export type RawParams<P> = { [K in keyof P]: RawOf<P[K]> };

/** An entry of a language file: plain text, or a function of its parameters (plurals, grammar). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Entry = string | ((p: any) => string);

/** Translation of a dictionary: same keys; texts stay texts, functions keep their parameter types. */
export type Translation<T> = { [K in keyof T]: T[K] extends string ? string : T[K] };
