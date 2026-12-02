import { neighborOf, tileDistance } from './hex';
import type { GameMap } from './map';
import { MOVE_SCALE } from './rules/units';
import { isWater, tileMoveCost } from './rules/terrain';

/** Cost of the step from → to (scaled), Infinity = not enterable. */
export type StepCost = (from: number, to: number) => number;

export interface PathQuery {
  map: GameMap;
  from: number;
  to: number;
  /** Full movement points per turn (scaled). */
  maxMoves: number;
  /** Remaining points this turn (scaled). */
  movesLeft: number;
  cost: StepCost;
  /** Abort after this many examined tiles (protection against unreachable goals). */
  limit?: number;
}

export interface PathResult {
  /** Tiles excluding the start tile, last = goal. */
  tiles: number[];
  /** For each tile: in which turn it is reached (0 = this turn). */
  turns: number[];
}

/** Cost of a road step: ⅓ movement, with Engineering ¼, with Railroad ⅙. */
export function roadStepCost(engineering: boolean, railroad = false): number {
  return railroad ? MOVE_SCALE / 6 : engineering ? MOVE_SCALE / 4 : MOVE_SCALE / 3;
}

/** Step cost according to the game rules (without knowledge/blocking checks). */
export function stepCost(map: GameMap, from: number, to: number, roadCost: number): number {
  if (isWater(map.terrain[to])) return Infinity;
  if (map.road[from] && map.road[to]) return roadCost;
  return tileMoveCost(map.terrain[to], map.relief[to], map.feature[to]) * MOVE_SCALE;
}

/**
 * Land cost from a player's point of view. Unknown tiles are optimistically assumed to cost 1
 * (as usual in strategy games); blocked tiles (foreign units/cities) are impassable.
 */
export function landCost(
  map: GameMap, isKnown: (i: number) => boolean, isBlocked: (i: number) => boolean, roadCost = MOVE_SCALE / 3,
): StepCost {
  return (from, to) => {
    if (isBlocked(to)) return Infinity;
    if (!isKnown(to)) return MOVE_SCALE;
    return stepCost(map, from, to, roadCost);
  };
}

/** Small binary heap on (key, value). */
export class MinHeap {
  private keys: number[] = [];
  private vals: number[] = [];

  get size(): number {
    return this.keys.length;
  }

  push(key: number, val: number): void {
    const k = this.keys;
    const v = this.vals;
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p];
      v[i] = v[p];
      i = p;
    }
    k[i] = key;
    v[i] = val;
  }

  pop(): number {
    const k = this.keys;
    const v = this.vals;
    const top = v[0];
    const lastK = k.pop()!;
    const lastV = v.pop()!;
    if (k.length) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= k.length) break;
        const r = l + 1;
        const c = r < k.length && k[r] < k[l] ? r : l;
        if (k[c] >= lastK) break;
        k[i] = k[c];
        v[i] = v[c];
        i = c;
      }
      k[i] = lastK;
      v[i] = lastV;
    }
    return top;
  }
}

/**
 * A* with turn logic: a tile may be entered as long as movement is left –
 * even if it costs more (the turn ends afterwards). The arrival time is optimized
 * (turn, then points used).
 */
export function findPath(q: PathQuery): PathResult | null {
  const { map, from, to, maxMoves, cost } = q;
  if (from === to || maxMoves <= 0) return null;
  if (!Number.isFinite(cost(to, to))) return null;
  const n = map.width * map.height;
  const limit = q.limit ?? n;

  // Time = turn * maxMoves + points used this turn.
  const time = new Float64Array(n).fill(Infinity);
  const turnOf = new Int32Array(n);
  const leftOf = new Int32Array(n);
  const prev = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const heap = new MinHeap();

  time[from] = maxMoves - q.movesLeft;
  turnOf[from] = 0;
  leftOf[from] = q.movesLeft;
  heap.push(time[from] + tileDistance(map, from, to) * MOVE_SCALE, from);

  let expanded = 0;
  while (heap.size) {
    const cur = heap.pop();
    if (closed[cur]) continue;
    if (cur === to) break;
    closed[cur] = 1;
    if (++expanded > limit) return null;

    for (let d = 0; d < 6; d++) {
      const nb = neighborOf(map, cur, d);
      if (nb < 0 || closed[nb]) continue;
      const c = cost(cur, nb);
      if (!Number.isFinite(c)) continue;
      let turn = turnOf[cur];
      let left = leftOf[cur];
      if (left <= 0) {
        turn++;
        left = maxMoves;
      }
      left = Math.max(0, left - c);
      const t = turn * maxMoves + (maxMoves - left);
      if (t < time[nb]) {
        time[nb] = t;
        turnOf[nb] = turn;
        leftOf[nb] = left;
        prev[nb] = cur;
        heap.push(t + tileDistance(map, nb, to) * MOVE_SCALE, nb);
      }
    }
  }
  if (prev[to] < 0) return null;

  const tiles: number[] = [];
  const turns: number[] = [];
  for (let t = to; t !== from; t = prev[t]) {
    tiles.push(t);
    turns.push(turnOf[t]);
  }
  tiles.reverse();
  turns.reverse();
  return { tiles, turns };
}
