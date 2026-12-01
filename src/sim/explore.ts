// Automatisches Erkunden: Ziele am Rand des bekannten Gebiets (für den Befehl „Erkunden“).
import { forEachNeighbor } from './hex';
import type { GameMap } from './map';
import { MinHeap } from './path';

/** Höchstzahl der durchsuchten Felder je Suche (begrenzt den Aufwand auf großen Karten). */
const SEARCH_LIMIT = 4000;

/**
 * Bekannte, begehbare Felder mit unerforschtem Nachbarn, nach Zugkosten vom Start aufsteigend (Dijkstra) –
 * das erste Ergebnis ist das Unbekannte, das die Einheit am schnellsten erreicht (Wald und Hügel zählen doppelt).
 * Die Suche läuft nur über bekannte begehbare Felder; das Startfeld selbst zählt nicht.
 * cost(from, to): Kosten eines Schritts (ohne Angabe 1 je Feld).
 */
export function frontierTiles(
  map: GameMap,
  explored: Uint8Array,
  start: number,
  passable: (tile: number) => boolean,
  limit: number,
  cost: (from: number, to: number) => number = () => 1,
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
    if (t !== start && hasUnexplored(map, explored, t)) out.push(t);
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

/** Grenzt das Feld an Unerforschtes? (Dann lohnt es sich als Erkundungsziel.) */
export function hasUnexplored(map: GameMap, explored: Uint8Array, tile: number): boolean {
  let edge = false;
  forEachNeighbor(map, tile, (n) => {
    if (!explored[n]) edge = true;
  });
  return edge;
}
