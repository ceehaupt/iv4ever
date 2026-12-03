import { UNIT_TYPES } from '../sim/rules/units';
import { bakeFigure } from './figureBake';
import { type Figure, lowPolyMesh } from './figures3d';
import { drawUnitGlyph } from './unitIcons';
import { inkOn } from './palette';
import { appearanceFigure } from './unitAppearance';
import type { UnitStyle } from './unitLayer';
import { DEFAULT_FIGURE_STYLE, type FigureStyle } from './unitFigureStyle';

const cache = new Map<string, string>();
let selectedStyle: UnitStyle = 'lowpoly';
/** Shared setup profiles use the same appearance preference as in-game portraits. */
export function setPortraitStyle(style: UnitStyle): void { selectedStyle = style; }
export function portraitStyle(): UnitStyle { return selectedStyle; }

/**
 * Unit image for DOM surfaces (handbook …) as a data URL – in the chosen style and in a player color.
 * Low-poly: cropped to the content (96 px); badge: 64 px.
 */
export function unitPortraitUrl(type: number, style: UnitStyle, color: number, appearance: FigureStyle = DEFAULT_FIGURE_STYLE): string {
  const figure = style !== 'badge' ? appearanceFigure(UNIT_TYPES[type].key, style, appearance) : null;
  const key = `${type}|${style}|${color}|${figure?.key ?? ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const unit = UNIT_TYPES[type];
  if (style !== 'badge') {
    const url = lowPolyPortrait(figure!, color, 96);
    cache.set(key, url);
    return url;
  }
  // Like the badge on the map: disc in the player color, dark rim, symbol light or dark by contrast.
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
  ctx.fill();
  ctx.lineWidth = size * 0.07;
  ctx.strokeStyle = '#141820';
  ctx.stroke();
  drawUnitGlyph(ctx, unit.key, size / 2, size / 2, size * 0.6, inkOn(color));
  const url = canvas.toDataURL();
  cache.set(key, url);
  return url;
}

/** Low-poly figure seen diagonally from the front, cropped to the content (square, with margin). */
function lowPolyPortrait(figure: Figure, color: number, size: number): string {
  const fig = bakeFigure(lowPolyMesh(figure), { facing: 60, scale: figure.classic ? 2.4 : 4, team: color, supersample: 2, outline: !!figure.classic, shadow: 0 });
  const fctx = fig.getContext('2d')!;
  const { data, width, height } = fctx.getImageData(0, 0, fig.width, fig.height);
  let [x0, y0, x1, y1] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] < 8) continue;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  }
  const out = document.createElement('canvas');
  out.width = out.height = size;
  if (x1 < 0) return out.toDataURL();
  const side = Math.max(x1 - x0, y1 - y0) + 1;
  const pad = side * 0.06;
  const cx = (x0 + x1 + 1) / 2;
  const cy = (y0 + y1 + 1) / 2;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(fig, cx - side / 2 - pad, cy - side / 2 - pad, side + 2 * pad, side + 2 * pad, 0, 0, size, size);
  return out.toDataURL();
}
