import type { GameView, ViewDelta } from '../protocol';
import { MAP_FIELDS } from '../sim/map';

/**
 * Views between server and browser as differences: the large tile arrays (fog, ownership, map layers) change
 * only in a few places per command; the rest of the view is small and is sent completely.
 */

type ArrayPath = 'fog' | 'tileOwner' | `layers.${(typeof MAP_FIELDS)[number]}`;

const PATHS: readonly ArrayPath[] = ['fog', 'tileOwner', ...MAP_FIELDS.map((f) => `layers.${f}` as const)];

function get(v: GameView, path: ArrayPath): Uint8Array | Int16Array {
  if (path === 'fog') return v.fog;
  if (path === 'tileOwner') return v.tileOwner;
  return v.layers[path.slice(7) as (typeof MAP_FIELDS)[number]];
}

/** Difference from `prev` to `next` (same map size). */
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
  const { fog: _f, tileOwner: _o, layers: _l, history, ...rest } = next;
  const from = next.human === prev.human && history.length >= prev.history.length ? prev.history.length : 0;
  return { arrays, rest, history: { from, entries: history.slice(from) } };
}

/** New view from the previous one and a difference (the previous one stays unchanged). */
export function applyViewDelta(prev: GameView, d: ViewDelta): GameView {
  const layers = {} as GameView['layers'];
  for (const f of MAP_FIELDS) layers[f] = prev.layers[f].slice();
  const next: GameView = { ...d.rest, history: [...prev.history.slice(0, d.history.from), ...d.history.entries], fog: prev.fog.slice(), tileOwner: prev.tileOwner.slice(), layers };
  for (const [path, [idx, val]] of Object.entries(d.arrays)) {
    const arr = get(next, path as ArrayPath);
    if (!arr) continue;
    for (let k = 0; k < idx.length; k++) arr[idx[k]] = val[k];
  }
  return next;
}
