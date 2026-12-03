import { autoDetectRenderer, Graphics, GraphicsContext, Rectangle, type Renderer } from 'pixi.js';
import { createMap } from '../sim/map';
import { HeightField } from './heightfield';
import { drawTilePreview } from './mapView';
import { centerX, centerY } from './projection';
import type { QualityLevel } from './quality';
import { buildSurfaceRow, createSurfaceMesh, withSurfaceSettings } from './satellite';

/** Terrain, relief and feature of a preview tile. */
export type TileSpec = readonly [terrain: number, relief: number, feature: number];

/** Map look of the previews: the simple view or the detailed view at a quality level (like ⚙ → Display). */
export type TileStyle = 'simple' | QualityLevel;

/** Image width around the tile center (the hex is ≈ 55 px wide); height follows the content. */
const HALF_W = 32;
/** Below the center: lower half of the hex (≈ 20 px) plus a margin. */
const BELOW = 23;
/** At least this much above the center, so flat tiles all get the same size. */
const MIN_ABOVE = 24;
/** Preview map: n × n tiles of the same kind, only the middle one is drawn (neighbors shape heights and colors). */
const N = 5;
const MID = 2;

const cache = new Map<string, string>();
let pending: Promise<void> = Promise.resolve();

/**
 * Tiles as on the map (handbook) as data URLs – in the simple view or rendered by the detailed view's shader at
 * the given quality. Rendered once with a temporary offscreen renderer; results are cached per tile and style.
 */
export function tilePreviewUrls(specs: readonly TileSpec[], style: TileStyle): Promise<string[]> {
  const key = (s: TileSpec) => `${style}|${s.join(',')}`;
  // Serialize: a second call waits for the first and then only renders what is still missing.
  const job = pending.then(async () => {
    const missing = specs.filter((s) => !cache.has(key(s)));
    if (!missing.length) return;
    const renderer = await autoDetectRenderer({ preference: 'webgl', width: 2 * HALF_W, height: 2 * HALF_W, backgroundAlpha: 0, antialias: true });
    try {
      for (const s of missing) cache.set(key(s), style === 'simple' ? simpleTile(renderer, s) : detailedTile(renderer, s, style));
    } finally {
      renderer.destroy();
    }
  });
  pending = job.catch(() => undefined);
  return job.then(() => specs.map((s) => cache.get(key(s)) ?? ''));
}

/** Frame around (cx, cy): fixed width, from the content's top (at least MIN_ABOVE) to just below the hex. */
function frameAround(cx: number, cy: number, top: number): Rectangle {
  const y = Math.min(top, cy - MIN_ABOVE);
  return new Rectangle(cx - HALF_W, y, 2 * HALF_W, cy + BELOW - y);
}

function simpleTile(renderer: Renderer, s: TileSpec): string {
  const ctx = new GraphicsContext();
  drawTilePreview(ctx, s[0], s[1], s[2], 0, 0);
  const g = new Graphics(ctx);
  const canvas = renderer.extract.canvas({ target: g, frame: frameAround(0, 0, g.getLocalBounds().minY - 2), resolution: 2 });
  g.destroy({ context: true });
  return canvas.toDataURL!();
}

function detailedTile(renderer: Renderer, s: TileSpec, level: QualityLevel): string {
  const map = createMap(N, N, 7, false);
  map.terrain.fill(s[0]);
  map.relief.fill(s[1]);
  map.feature.fill(s[2]);
  const field = new HeightField(map);
  const mid = MID * N + MID;
  const mesh = createSurfaceMesh();
  mesh.geometry = buildSurfaceRow(map, MID, (i) => (i === mid ? 2 : 0), null, field);
  const cx = centerX(MID, MID);
  const cy = centerY(MID);
  // The shader reads quality and world width from shared uniforms: set them only while rendering (synchronously).
  const canvas = withSurfaceSettings(level, 0, () =>
    renderer.extract.canvas({ target: mesh, frame: frameAround(cx, cy, mesh.getLocalBounds().minY - 2), resolution: 2 }));
  mesh.geometry.destroy();
  mesh.destroy();
  return canvas.toDataURL!();
}
