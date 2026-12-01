import { neighborOf } from '../hex';
import type { GameMap } from '../map';
import type { WrapNoise } from '../noise';
import type { Rng } from '../rng';

/**
 * Plattentektonik (nach Wegeners Kontinentaldrift, wie die heutige Geologie sie versteht) – nur für die Kartenerzeugung.
 *
 * Die Welt wird in Platten mit unregelmäßigen Rändern geteilt; jede driftet in eine Richtung. An Grenzen, an denen zwei
 * Platten aufeinander zu driften (konvergent), faltet sich ein Gebirge auf – als Kette entlang der Grenze, nach außen
 * abfallend (Hügel an den Flanken). Wo sie auseinander driften (divergent), sinkt das Land leicht ein (Grabenbruch).
 * Ergebnis ist eine Hebung je Feld (0 = keine, ~1 = Hauptkamm), die Relief und Höhe bestimmt.
 *
 * Deterministisch (nur Rng und Grundrechenarten/Math.sqrt), in x umlaufend.
 */

const ROW = Math.sqrt(3) / 2;
/** Wie weit die Hebung von der Grenze ins Land reicht (Felder) und wie stark sie je Abstand abfällt. */
const FALLOFF = [1, 0.72, 0.42, 0.18];

interface Plate {
  x: number;
  y: number;
  /** Größengewicht: größere Werte → größere Platte. */
  w: number;
  vx: number;
  vy: number;
}

export interface Tectonics {
  /** Hebung je Feld (≥ 0 Gebirgsbildung, < 0 Senke an auseinanderdriftenden Grenzen). */
  uplift: Float32Array;
  /** Platte je Feld (für Auswertung und Tests). */
  plate: Int16Array;
}

export function plateTectonics(map: GameMap, rng: Rng, warpNoise: WrapNoise, seed: number): Tectonics {
  const W = map.width;
  const H = map.height;
  const n = W * H;
  const count = Math.max(6, Math.min(16, Math.round(n / 450)));
  const plates: Plate[] = [];
  for (let k = 0; k < count; k++) {
    // Zufällige Richtung ohne Winkelfunktionen: Punkt im Einheitskreis ziehen und normieren.
    let vx = 0;
    let vy = 0;
    let len = 0;
    do {
      vx = rng.range(-1, 1);
      vy = rng.range(-1, 1);
      len = Math.sqrt(vx * vx + vy * vy);
    } while (len < 0.2 || len > 1);
    const speed = rng.range(0.5, 1);
    plates.push({ x: rng.range(0, W), y: rng.range(0.05, 0.95) * H * ROW, w: rng.range(0.75, 1.3), vx: (vx / len) * speed, vy: (vy / len) * speed });
  }

  // Felder den Platten zuordnen (gewichtetes Voronoi auf verzerrten Koordinaten → unregelmäßige Ränder).
  const plate = new Int16Array(n);
  const px = new Float32Array(n);
  const py = new Float32Array(n);
  const warp = W * 0.06;
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const i = r * W + c;
      const x = c + 0.5 * (r & 1);
      const y = r * ROW;
      px[i] = x;
      py[i] = y;
      const wx = x + (warpNoise.fbm(x, y, seed + 81, 3) - 0.5) * 2 * warp;
      const wy = y + (warpNoise.fbm(x, y, seed + 82, 3) - 0.5) * 2 * warp;
      let best = 0;
      let bestD = Infinity;
      for (let k = 0; k < count; k++) {
        const p = plates[k];
        let dx = Math.abs(wx - p.x) % W;
        if (dx > W / 2) dx = W - dx;
        const dy = wy - p.y;
        const d = Math.sqrt(dx * dx + dy * dy) / p.w;
        if (d < bestD) {
          bestD = d;
          best = k;
        }
      }
      plate[i] = best;
    }
  }

  // Grenzen: Annäherung der Platten senkrecht zur Grenze (Relativgeschwindigkeit · Richtung zum Nachbarfeld).
  const boundary = new Float32Array(n);
  const onBoundary: number[] = [];
  for (let i = 0; i < n; i++) {
    let conv = 0;
    let any = false;
    for (let d = 0; d < 6; d++) {
      const j = neighborOf(map, i, d);
      if (j < 0 || plate[j] === plate[i]) continue;
      any = true;
      let dx = px[j] - px[i];
      if (dx > W / 2) dx -= W;
      else if (dx < -W / 2) dx += W;
      const dy = py[j] - py[i];
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const a = plates[plate[i]];
      const b = plates[plate[j]];
      const c = ((a.vx - b.vx) * dx + (a.vy - b.vy) * dy) / len;
      if (Math.abs(c) > Math.abs(conv)) conv = c;
    }
    if (any) {
      boundary[i] = conv;
      onBoundary.push(i);
    }
  }

  // Hebung von den Grenzen ins Land tragen (Breitensuche bis FALLOFF.length − 1 Felder), stärkste Grenze zählt.
  const uplift = new Float32Array(n);
  const dist = new Int8Array(n).fill(-1);
  for (const src of onBoundary) {
    const conv = boundary[src];
    if (Math.abs(conv) < 0.15) continue; // Transformgrenze: kaum Hebung
    dist[src] = 0;
    const queue = [src];
    for (let head = 0; head < queue.length; head++) {
      const t = queue[head];
      const d = dist[t];
      const v = conv * FALLOFF[d];
      if (conv > 0 ? v > uplift[t] : v < uplift[t] && uplift[t] <= 0) uplift[t] = v;
      if (d + 1 >= FALLOFF.length) continue;
      for (let k = 0; k < 6; k++) {
        const nb = neighborOf(map, t, k);
        if (nb >= 0 && dist[nb] < 0) {
          dist[nb] = d + 1;
          queue.push(nb);
        }
      }
    }
    for (const t of queue) dist[t] = -1; // nur Besuchtes zurücksetzen
  }
  return { uplift, plate };
}
