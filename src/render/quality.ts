/**
 * Graphics quality of the detailed map view (⚙ → Display → Quality).
 *
 * - low: fewer noise octaves, no fine relief shading, render resolution 1× (big win on high-DPI screens)
 * - medium: full terrain patterns and relief shading, resolution up to 1.5×
 * - high: plus warm/cool light, sun glint on water, forests of single trees (broadleaf, conifers, tree line) with
 *   shadows, resolution up to 2×
 *
 * "auto" starts at the last level that ran smoothly on this device (default high) and steps down while the map
 * renders too slowly. It only steps down, never up, so the picture does not flicker between levels; choosing
 * "auto" again in the settings starts over at high.
 */

export type QualityLevel = 0 | 1 | 2;
export type QualitySetting = 'auto' | 'low' | 'medium' | 'high';

export const QUALITY_LEVEL: Record<Exclude<QualitySetting, 'auto'>, QualityLevel> = { low: 0, medium: 1, high: 2 };

/** Maximum render resolution (device pixel ratio cap) per level. */
export function qualityResolution(level: QualityLevel, devicePixelRatio: number): number {
  const cap = level === 0 ? 1 : level === 1 ? 1.5 : 2;
  return Math.min(devicePixelRatio || 1, cap);
}

/** Frame interval above which the map counts as too slow (ms; ≈ 30 frames per second). */
export const SLOW_FRAME_MS = 33;
/** Continuous frames that are measured before deciding. */
export const SAMPLE_FRAMES = 24;

/**
 * Watches the intervals between consecutive rendered frames (only while rendering continuously, e.g. while
 * scrolling – single redraws say nothing about the speed) and lowers the level if the median is too slow.
 */
export class QualityGovernor {
  private samples: number[] = [];

  constructor(public level: QualityLevel) {}

  /** Interval to the previous rendered frame; returns the new level when it changes. */
  sample(intervalMs: number): QualityLevel | null {
    if (this.level === 0) return null;
    // Pauses (tab hidden, debugger) are not frames.
    if (intervalMs > 250) return null;
    this.samples.push(intervalMs);
    if (this.samples.length < SAMPLE_FRAMES) return null;
    const sorted = [...this.samples].sort((a, b) => a - b);
    this.samples = [];
    const median = sorted[sorted.length >> 1];
    if (median <= SLOW_FRAME_MS) return null;
    this.level = (this.level - 1) as QualityLevel;
    return this.level;
  }
}

const STORE = 'iv4ever.autoQuality';

/** Level that "auto" last settled on for this device (default: high). */
export function storedAutoLevel(): QualityLevel {
  try {
    const v = Number(localStorage.getItem(STORE));
    return v === 0 || v === 1 ? v : 2;
  } catch {
    return 2;
  }
}

export function storeAutoLevel(level: QualityLevel | null): void {
  try {
    if (level === null || level === 2) localStorage.removeItem(STORE);
    else localStorage.setItem(STORE, String(level));
  } catch {
    // No storage (private mode) – auto then starts at high every time.
  }
}
