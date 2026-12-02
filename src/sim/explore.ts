// Automatic exploration: targets at the edge of the known area (for the "Explore" order).
import { forEachNeighbor } from './hex';
import type { GameMap } from './map';
import { MinHeap } from './path';

/** Maximum number of tiles searched per search (limits the effort on large maps). */
const SEARCH_LIMIT = 4000;

/**
 * Known passable tiles with an unexplored neighbor worth exploring, ordered by move cost from the start (Dijkstra) –
 * the first result is the unknown the unit reaches fastest (forest and hills count double).
 * The search only runs over known passable tiles; the start tile itself does not count.
 * cost(from, to): cost of a step (defaults to 1 per tile).
 * target(tile): may this unexplored tile count as a goal? (Land units ignore water, ships ignore land, nobody
 * aims at hostile territory.) Defaults to every unexplored tile.
 */
export function frontierTiles(
  map: GameMap,
  explored: Uint8Array,
  start: number,
  passable: (tile: number) => boolean,
  limit: number,
  cost: (from: number, to: number) => number = () => 1,
  target: (tile: number) => boolean = () => true,
): number[] {
  const out: number[] = [];
  const n = map.width * map.height;
  const dist = new Float64Array(n).fill(Infinity);
  const done = new Uint8Array(n);
  const heap = new MinHeap();
  dist[start] = 0;
  heap.push(0, start);
  let visited = 0;
  while (heap.size && out.length < limit && visited < SEARCH_LIMIT) {
    const t = heap.pop();
    if (done[t]) continue;
    done[t] = 1;
    visited++;
    if (t !== start && hasUnexplored(map, explored, t, target)) out.push(t);
    forEachNeighbor(map, t, (nb) => {
      if (done[nb] || !explored[nb] || !passable(nb)) return;
      const d = dist[t] + cost(t, nb);
      if (d < dist[nb]) {
        dist[nb] = d;
        heap.push(d, nb);
      }
    });
  }
  return out;
}

/** Does the tile border an unexplored tile that counts as a goal? (Then it's worth exploring.) */
export function hasUnexplored(map: GameMap, explored: Uint8Array, tile: number, target: (tile: number) => boolean = () => true): boolean {
  let edge = false;
  forEachNeighbor(map, tile, (n) => {
    if (!explored[n] && target(n)) edge = true;
  });
  return edge;
}
