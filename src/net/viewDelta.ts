import type { GameView, ViewDelta } from '../protocol';
import { MAP_FIELDS } from '../sim/map';

/**
 * Sichten zwischen Server und Browser als Unterschied: Die großen Feldarrays (Nebel, Besitz, Kartenebenen) ändern sich
 * je Befehl nur an wenigen Stellen; der Rest der Sicht ist klein und geht vollständig mit.
 */

type ArrayPath = 'fog' | 'tileOwner' | `layers.${(typeof MAP_FIELDS)[number]}`;

const PATHS: readonly ArrayPath[] = ['fog', 'tileOwner', ...MAP_FIELDS.map((f) => `layers.${f}` as const)];

function get(v: GameView, path: ArrayPath): Uint8Array | Int16Array {
  if (path === 'fog') return v.fog;
  if (path === 'tileOwner') return v.tileOwner;
  return v.layers[path.slice(7) as (typeof MAP_FIELDS)[number]];
}

/** Unterschied von `prev` zu `next` (gleiche Kartengröße). */
export function diffView(prev: GameView, next: GameView): ViewDelta {
  const arrays: ViewDelta['arrays'] = {};
  for (const path of PATHS) {
    const a = get(prev, path);
    const b = get(next, path);
    const idx: number[] = [];
    const val: number[] = [];
    for (let i = 0; i < b.length; i++) {
      if (a[i] !== b[i]) {
        idx.push(i);
        val.push(b[i]);
      }
    }
    if (idx.length) arrays[path] = [idx, val];
  }
  const { fog: _f, tileOwner: _o, layers: _l, ...rest } = next;
  return { arrays, rest };
}

/** Neue Sicht aus der vorigen und einem Unterschied (die vorige bleibt unverändert). */
export function applyViewDelta(prev: GameView, d: ViewDelta): GameView {
  const layers = {} as GameView['layers'];
  for (const f of MAP_FIELDS) layers[f] = prev.layers[f].slice();
  const next: GameView = { ...d.rest, fog: prev.fog.slice(), tileOwner: prev.tileOwner.slice(), layers };
  for (const [path, [idx, val]] of Object.entries(d.arrays)) {
    const arr = get(next, path as ArrayPath);
    if (!arr) continue;
    for (let k = 0; k < idx.length; k++) arr[idx[k]] = val[k];
  }
  return next;
}
