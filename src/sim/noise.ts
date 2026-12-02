import { hash2 } from './rng';

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Value noise in [0, 1).
 * period > 0: periodic (seamless) in x, required for wrapping around the world.
 */
export function valueNoise(x: number, y: number, seed: number, period = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = smooth(x - xi);
  const v = smooth(y - yi);
  let x0 = xi;
  let x1 = xi + 1;
  if (period > 0) {
    x0 = ((x0 % period) + period) % period;
    x1 = ((x1 % period) + period) % period;
  }
  const a = hash2(x0, yi, seed);
  const b = hash2(x1, yi, seed);
  const c = hash2(x0, yi + 1, seed);
  const d = hash2(x1, yi + 1, seed);
  const top = a + (b - a) * u;
  const bottom = c + (d - c) * u;
  return top + (bottom - top) * v;
}

/** Fractal noise (several octaves), normalized to [0, 1). The period doubles with each octave. */
export function fbm(x: number, y: number, seed: number, octaves = 5, period = 0): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(x * freq, y * freq, seed + o * 1013, period * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/** Ridge noise: high values along narrow lines – good for mountain ranges. */
export function ridged(x: number, y: number, seed: number, octaves = 4, period = 0): number {
  return 1 - Math.abs(2 * fbm(x, y, seed, octaves, period) - 1);
}

/**
 * Noise field over a wrapping map: coordinates in tiles, "scale" = feature size in tiles.
 * The period is rounded to an integer so the map is seamless at the date line.
 */
export class WrapNoise {
  private readonly period: number;
  private readonly k: number;

  constructor(width: number, scale: number) {
    this.period = Math.max(1, Math.round(width / scale));
    this.k = this.period / width;
  }

  fbm(px: number, py: number, seed: number, octaves = 5): number {
    return fbm(px * this.k, py * this.k, seed, octaves, this.period);
  }

  ridged(px: number, py: number, seed: number, octaves = 4): number {
    return ridged(px * this.k, py * this.k, seed, octaves, this.period);
  }
}
